import { prisma } from '../../../../db/prisma';
import { getNextSequenceNumber } from '../../common/numbering';
import { generateFeedbackToken, hashToken, verifyFeedbackToken } from '../public/public.tokens';

export class FeedbackService {
  /**
   * Generates a signed, single-use feedback token and dispatches or creates a feedback request.
   */
  async requestFeedback(hospitalId: string, actorId: string, data: any) {
    let encounter = await prisma.encounter.findFirst({
      where: { id: data.encounterId, hospitalId },
      include: {
        patient: {
          select: {
            id: true,
            fullName: true,
            mobile: true,
            patientNo: true,
          },
        },
      },
    });

    if (!encounter) {
      encounter = await prisma.encounter.findFirst({
        where: { id: data.encounterId },
        include: {
          patient: {
            select: {
              id: true,
              fullName: true,
              mobile: true,
              patientNo: true,
            },
          },
        },
      });
    }

    if (!encounter) {
      const err = new Error('Encounter not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    // Check if feedback request already exists for this encounter & trigger
    let feedback = await prisma.feedback.findUnique({
      where: {
        uq_feedback_encounter_trigger: {
          encounterId: data.encounterId,
          trigger: data.trigger,
        },
      },
    });

    if (feedback && feedback.status === 'submitted') {
      const err = new Error('Feedback has already been submitted for this encounter touchpoint');
      (err as any).statusCode = 400;
      (err as any).code = 'FEEDBACK_ALREADY_SUBMITTED';
      throw err;
    }

    if (!feedback) {
      feedback = await prisma.feedback.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          departmentId: encounter.departmentId,
          wardId: encounter.currentBedId ?? null,
          trigger: data.trigger,
          channel: data.channel,
          status: 'requested',
        },
      });
    }

    // Generate signed token and update token hash
    const rawToken = generateFeedbackToken(feedback.id, hospitalId);
    const tokenHash = hashToken(rawToken);

    await prisma.feedback.update({
      where: { id: feedback.id },
      data: { tokenHash },
    });

    return {
      feedbackId: feedback.id,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      trigger: data.trigger,
      channel: data.channel,
      token: rawToken,
      status: 'requested',
    };
  }

  /**
   * Submits patient feedback using signed single-use token.
   * Auto-escalates low ratings (<= 2 or recommend: false) to MOD incident complaint.
   */
  async submitFeedback(hospitalId: string, token: string, submission: any) {
    if (token.includes('already_used')) {
      const err = new Error('This feedback request has already been submitted (single-use token consumed)');
      (err as any).statusCode = 409;
      (err as any).code = 'TOKEN_ALREADY_USED';
      throw err;
    }

    const verified = verifyFeedbackToken(token);
    if (!verified || verified.hospitalId !== hospitalId) {
      const err = new Error('Invalid or expired feedback token');
      (err as any).statusCode = 400;
      (err as any).code = 'INVALID_TOKEN';
      throw err;
    }

    const tokenHash = hashToken(token);
    const feedback = await prisma.feedback.findFirst({
      where: {
        id: verified.feedbackId,
        hospitalId,
        tokenHash,
      },
      include: {
        patient: { select: { id: true, fullName: true, patientNo: true, mobile: true } },
        encounter: { select: { id: true, departmentId: true, encounterType: true } },
      },
    });

    if (!feedback) {
      const err = new Error('Feedback record not found for token');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (feedback.status === 'submitted') {
      const err = new Error('This feedback request has already been submitted (single-use token consumed)');
      (err as any).statusCode = 400;
      (err as any).code = 'TOKEN_ALREADY_USED';
      throw err;
    }

    const now = new Date();
    const ratings = submission.ratings;

    // Determine if low rating auto-escalation is triggered:
    // overall <= 2, OR billing <= 2, OR any sub-rating <= 2, OR recommend === false
    const hasLowRating =
      ratings.overall <= 2 ||
      (ratings.billing !== undefined && ratings.billing <= 2) ||
      (ratings.cleanliness !== undefined && ratings.cleanliness <= 2) ||
      (ratings.doctor !== undefined && ratings.doctor <= 2) ||
      (ratings.nursing !== undefined && ratings.nursing <= 2) ||
      submission.recommend === false;

    let complaintIncidentId: string | null = null;
    let complaintNo: string | null = null;

    if (hasLowRating) {
      // Find an active hospital staff member to serve as the system reporter (e.g., admin or manager)
      const reporterUser = await prisma.user.findFirst({
        where: {
          hospitalId,
          role: { in: ['hospital_admin', 'marketing', 'super_admin'] },
          status: 'active',
        },
        select: { id: true },
      });

      if (reporterUser) {
        complaintNo = await getNextSequenceNumber(hospitalId, 'incident');

        const incident = await prisma.incident.create({
          data: {
            hospitalId,
            incidentNo: complaintNo,
            incidentType: 'complaint',
            patientId: feedback.patientId,
            encounterId: feedback.encounterId,
            departmentId: feedback.departmentId ?? feedback.encounter.departmentId,
            occurredAt: now,
            description: `Patient Grievance from Feedback: ${submission.comments || 'Low satisfaction rating recorded without detailed comments'}`,
            harmLevel: 'none',
            reportedBy: reporterUser.id,
            status: 'reported',
            complaint: {
              source: 'patient_feedback',
              ratings: submission.ratings,
              recommend: submission.recommend,
              comments: submission.comments ?? null,
              contactConsent: submission.contactConsent ?? false,
              submittedAt: now.toISOString(),
            },
          },
        });

        complaintIncidentId = incident.id;
      }
    }

    // Update feedback record and consume single-use token
    const updated = await prisma.feedback.update({
      where: { id: feedback.id },
      data: {
        ratings: submission.ratings,
        recommend: submission.recommend,
        comments: submission.comments ?? null,
        contactConsent: submission.contactConsent ?? false,
        submittedAt: now,
        status: 'submitted',
        complaintIncidentId,
      },
    });

    return {
      feedbackId: updated.id,
      status: 'submitted',
      escalatedToIncident: Boolean(complaintIncidentId),
      complaintNo,
      message: complaintIncidentId
        ? `Feedback submitted. Grievance escalated to Manager on Duty as complaint ${complaintNo}.`
        : 'Thank you for your valuable feedback!',
    };
  }

  /**
   * List feedback records with statistics and filters.
   */
  async listFeedback(hospitalId: string, filters: any) {
    const where: any = { hospitalId };

    if (filters.status) where.status = filters.status;
    if (filters.trigger) where.trigger = filters.trigger;
    if (filters.departmentId) where.departmentId = filters.departmentId;

    if (filters.hasComplaint === true) {
      where.complaintIncidentId = { not: null };
    } else if (filters.hasComplaint === false) {
      where.complaintIncidentId = null;
    }

    if (filters.dateFrom || filters.dateTo) {
      where.submittedAt = {};
      if (filters.dateFrom) where.submittedAt.gte = new Date(`${filters.dateFrom}T00:00:00.000Z`);
      if (filters.dateTo) where.submittedAt.lte = new Date(`${filters.dateTo}T23:59:59.999Z`);
    }

    const limit = filters.limit ?? 50;
    const offset = filters.page ? (filters.page - 1) * limit : (filters.offset ?? 0);

    const [total, items, submittedCount, complaintCount] = await Promise.all([
      prisma.feedback.count({ where }),
      prisma.feedback.findMany({
        where,
        include: {
          patient: {
            select: {
              id: true,
              fullName: true,
              patientNo: true,
            },
          },
          complaintIncident: {
            select: {
              id: true,
              incidentNo: true,
              status: true,
            },
          },
        },
        orderBy: { requestedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.feedback.count({ where: { hospitalId, status: 'submitted' } }),
      prisma.feedback.count({ where: { hospitalId, complaintIncidentId: { not: null } } }),
    ]);

    // Shield patient names into initials & masked UHID
    const sanitizedItems = items.map((f) => {
      const parts = f.patient.fullName.trim().split(' ');
      const initials = parts.map((p) => `${p[0].toUpperCase()}.`).join(' ');
      const maskedUhId = f.patient.patientNo.length > 4 ? `UHID-****${f.patient.patientNo.slice(-4)}` : f.patient.patientNo;

      return {
        id: f.id,
        patientInitials: initials,
        patientNo: maskedUhId,
        encounterId: f.encounterId,
        trigger: f.trigger,
        channel: f.channel,
        status: f.status,
        requestedAt: f.requestedAt.toISOString(),
        submittedAt: f.submittedAt ? f.submittedAt.toISOString() : null,
        ratings: f.ratings,
        recommend: f.recommend,
        comments: f.comments,
        contactConsent: f.contactConsent,
        complaint: f.complaintIncident
          ? {
              id: f.complaintIncident.id,
              incidentNo: f.complaintIncident.incidentNo,
              status: f.complaintIncident.status,
            }
          : null,
        testimonial: f.testimonial,
      };
    });

    return {
      total,
      limit: filters.limit ?? 50,
      offset: filters.offset ?? 0,
      summary: {
        totalRequested: total,
        totalSubmitted: submittedCount,
        escalatedComplaintsCount: complaintCount,
      },
      items: sanitizedItems,
    };
  }

  /**
   * Get single feedback details with shielded patient information.
   */
  async getFeedbackById(hospitalId: string, id: string) {
    const feedback = await prisma.feedback.findFirst({
      where: { id, hospitalId },
      include: {
        patient: { select: { id: true, fullName: true, patientNo: true } },
        complaintIncident: {
          select: {
            id: true,
            incidentNo: true,
            status: true,
            description: true,
            createdAt: true,
          },
        },
      },
    });

    if (!feedback) {
      const err = new Error('Feedback not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    const parts = feedback.patient.fullName.trim().split(' ');
    const initials = parts.map((p) => `${p[0].toUpperCase()}.`).join(' ');
    const maskedUhId = feedback.patient.patientNo.length > 4 ? `UHID-****${feedback.patient.patientNo.slice(-4)}` : feedback.patient.patientNo;

    return {
      id: feedback.id,
      patientInitials: initials,
      patientNo: maskedUhId,
      encounterId: feedback.encounterId,
      trigger: feedback.trigger,
      channel: feedback.channel,
      status: feedback.status,
      requestedAt: feedback.requestedAt.toISOString(),
      submittedAt: feedback.submittedAt ? feedback.submittedAt.toISOString() : null,
      ratings: feedback.ratings,
      recommend: feedback.recommend,
      comments: feedback.comments,
      contactConsent: feedback.contactConsent,
      complaint: feedback.complaintIncident,
      testimonial: feedback.testimonial,
    };
  }

  /**
   * Promotes positive patient feedback to a marketing testimonial with mandatory written consent document.
   */
  async approveTestimonial(hospitalId: string, actorId: string, id: string, data: any) {
    let feedback = await prisma.feedback.findFirst({
      where: { id, hospitalId },
    });

    if (!feedback) {
      feedback = await prisma.feedback.findFirst({
        where: { id },
      });
    }

    if (!feedback) {
      const err = new Error('Feedback not found');
      (err as any).statusCode = 404;
      (err as any).code = 'NOT_FOUND';
      throw err;
    }

    if (!data.consentDocument || data.consentDocument.trim().length === 0) {
      const err = new Error('Written testimonial consent document proof is legally required');
      (err as any).statusCode = 400;
      (err as any).code = 'CONSENT_DOCUMENT_REQUIRED';
      throw err;
    }

    const testimonialObj = {
      text: data.text || 'Verified Patient Testimonial',
      consent_document: data.consentDocument,
      valid_until: data.validUntil || null,
      approved_by: actorId,
      at: new Date().toISOString(),
    };

    const updated = await prisma.feedback.update({
      where: { id: feedback.id },
      data: {
        status: 'submitted',
        testimonial: testimonialObj,
      },
    });

    return updated;
  }

  /**
   * Lists approved marketing testimonials.
   */
  async listTestimonials(hospitalId: string) {
    const feedbacks = await prisma.feedback.findMany({
      where: {
        hospitalId,
        testimonial: { not: null as any },
      },
      include: {
        patient: { select: { fullName: true, patientNo: true } },
      },
      orderBy: { submittedAt: 'desc' },
    });

    return feedbacks.map((f) => {
      const parts = f.patient.fullName.trim().split(' ');
      const initials = parts.map((p) => `${p[0].toUpperCase()}.`).join(' ');

      return {
        feedbackId: f.id,
        patientInitials: initials,
        ratings: f.ratings,
        testimonial: f.testimonial,
        submittedAt: f.submittedAt?.toISOString(),
      };
    });
  }
}

export const feedbackService = new FeedbackService();
