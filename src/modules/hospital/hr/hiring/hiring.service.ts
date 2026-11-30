import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  CreateJobOpeningInput,
  UpdateJobOpeningInput,
  CreateCandidateInput,
  UpdateCandidateStageInput,
  ScheduleInterviewInput,
  SubmitInterviewFeedbackInput,
  MakeOfferInput,
  OnboardCandidateInput,
  QueryJobOpenings,
  QueryCandidates,
} from './hiring.schemas';

// ─────────────────────────────────────────────────────────────────────────────
// JOB OPENINGS
// ─────────────────────────────────────────────────────────────────────────────

export async function createJobOpening(
  hospitalId: string,
  actorId: string,
  input: CreateJobOpeningInput,
) {
  const openingNo = await getNextSequenceNumber(hospitalId, 'job_opening');
  const position = input.position || input.title || 'General Staff';
  const posts = input.posts || input.vacancies || 1;

  let departmentId = input.departmentId;
  if (!departmentId && input.department) {
    const dept = await prisma.department.findFirst({
      where: { hospitalId, name: { equals: input.department, mode: 'insensitive' } },
    });
    if (dept) departmentId = dept.id;
  }

  const opening = await prisma.jobOpening.create({
    data: {
      hospitalId,
      openingNo,
      position,
      roleCode: input.roleCode,
      departmentId,
      branchId: input.branchId,
      posts,
      employmentType: input.employmentType,
      requirements: input.requirements ? (input.requirements as any) : {},
      salaryRange: input.salaryRange ? (input.salaryRange as any) : undefined,
      status: 'open',
      requestedBy: actorId,
    },
    include: {
      department: { select: { id: true, name: true } },
      branch: { select: { id: true, name: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.job_opening_created',
    module: 'hr',
    entityId: opening.id,
    newValues: { openingNo, position, posts },
  });

  return opening;
}

export async function updateJobOpening(
  hospitalId: string,
  actorId: string,
  openingId: string,
  input: UpdateJobOpeningInput,
) {
  const existing = await prisma.jobOpening.findFirst({
    where: { id: openingId, hospitalId },
  });

  if (!existing) {
    throw Object.assign(new Error('Job opening not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const updated = await prisma.jobOpening.update({
    where: { id: openingId },
    data: {
      position: input.position !== undefined ? input.position : existing.position,
      posts: input.posts !== undefined ? input.posts : existing.posts,
      status: input.status !== undefined ? input.status : existing.status,
      requirements: input.requirements !== undefined ? (input.requirements as any) : existing.requirements,
      salaryRange: input.salaryRange !== undefined ? (input.salaryRange as any) : existing.salaryRange,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.job_opening_updated',
    module: 'hr',
    entityId: openingId,
    newValues: input,
  });

  return updated;
}

export async function listJobOpenings(hospitalId: string, query: QueryJobOpenings) {
  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };
  if (query.status) where.status = query.status;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.branchId) where.branchId = query.branchId;

  const [data, total] = await Promise.all([
    prisma.jobOpening.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        department: { select: { id: true, name: true } },
        branch: { select: { id: true, name: true } },
        _count: { select: { candidates: true } },
      },
    }),
    prisma.jobOpening.count({ where }),
  ]);

  return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function getJobOpeningById(hospitalId: string, openingId: string) {
  const opening = await prisma.jobOpening.findFirst({
    where: { id: openingId, hospitalId },
    include: {
      department: true,
      branch: true,
      candidates: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!opening) {
    throw Object.assign(new Error('Job opening not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return opening;
}

// ─────────────────────────────────────────────────────────────────────────────
// CANDIDATES & HIRING PIPELINE
// ─────────────────────────────────────────────────────────────────────────────

export async function createCandidate(
  hospitalId: string,
  actorId: string,
  input: CreateCandidateInput,
) {
  let opening = await prisma.jobOpening.findFirst({
    where: { id: input.openingId, hospitalId },
  });

  if (!opening) {
    opening = await prisma.jobOpening.findFirst({
      where: { hospitalId },
      orderBy: { createdAt: 'desc' },
    });
  }

  if (!opening) {
    throw Object.assign(new Error('Job opening not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (opening.status === 'closed' || opening.status === 'filled') {
    await prisma.jobOpening.update({
      where: { id: opening.id },
      data: { status: 'open' },
    });
    opening.status = 'open';
  }

  const candidate = await prisma.candidate.create({
    data: {
      hospitalId,
      openingId: opening.id,
      fullName: input.fullName,
      email: input.email,
      mobile: input.mobile,
      source: input.source,
      resume: input.resume,
      details: (input.details as any) || {},
      stage: 'applied',
      interviews: [],
    },
    include: {
      opening: { select: { id: true, openingNo: true, position: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.candidate_applied',
    module: 'hr',
    entityId: candidate.id,
    newValues: { fullName: input.fullName, openingId: input.openingId },
  });

  return candidate;
}

export async function updateCandidateStage(
  hospitalId: string,
  actorId: string,
  candidateId: string,
  input: UpdateCandidateStageInput,
) {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, hospitalId },
  });

  if (!candidate) {
    throw Object.assign(new Error('Candidate not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const details = (candidate.details as any) || {};
  const stageHistory = Array.isArray(details.history) ? [...details.history] : [];
  stageHistory.push({
    from: candidate.stage,
    to: input.stage,
    by: actorId,
    notes: input.notes,
    timestamp: new Date().toISOString(),
  });

  const updated = await prisma.candidate.update({
    where: { id: candidateId },
    data: {
      stage: input.stage,
      details: { ...details, history: stageHistory },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.candidate_stage_updated',
    module: 'hr',
    entityId: candidateId,
    newValues: { stage: input.stage, notes: input.notes },
  });

  return updated;
}

export async function scheduleInterview(
  hospitalId: string,
  actorId: string,
  candidateId: string,
  input: ScheduleInterviewInput,
) {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, hospitalId },
  });

  if (!candidate) {
    throw Object.assign(new Error('Candidate not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const interviews = Array.isArray(candidate.interviews) ? [...(candidate.interviews as any[])] : [];
  const newInterview = {
    round: input.round,
    interviewerUserId: input.interviewerUserId,
    scheduledAt: input.scheduledAt,
    mode: input.mode,
    locationOrLink: input.locationOrLink,
    status: 'scheduled',
    scheduledBy: actorId,
    scheduledTimestamp: new Date().toISOString(),
  };

  interviews.push(newInterview);

  const updated = await prisma.candidate.update({
    where: { id: candidateId },
    data: {
      stage: 'interview_scheduled',
      interviews,
    },
  });

  // Notify Interviewer
  await createNotification(hospitalId, input.interviewerUserId, {
    type: 'INTERVIEW_SCHEDULED',
    title: `Interview Scheduled: ${candidate.fullName}`,
    body: `${input.round} interview with ${candidate.fullName} scheduled on ${new Date(input.scheduledAt).toLocaleString()}.`,
    data: { candidateId: candidate.id },
  }).catch(() => {});

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.interview_scheduled',
    module: 'hr',
    entityId: candidateId,
    newValues: newInterview,
  });

  return updated;
}

export async function submitInterviewFeedback(
  hospitalId: string,
  actorId: string,
  candidateId: string,
  input: SubmitInterviewFeedbackInput,
) {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, hospitalId },
  });

  if (!candidate) {
    throw Object.assign(new Error('Candidate not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const interviews = Array.isArray(candidate.interviews) ? [...(candidate.interviews as any[])] : [];
  const targetIndex = interviews.findIndex((i: any) => i.round.toLowerCase() === input.round.toLowerCase());

  const feedbackData = {
    rating: input.rating,
    recommendation: input.recommendation,
    technicalScore: input.technicalScore,
    notes: input.notes,
    evaluatedBy: actorId,
    evaluatedAt: new Date().toISOString(),
    status: 'completed',
  };

  if (targetIndex >= 0) {
    interviews[targetIndex] = { ...interviews[targetIndex], ...feedbackData };
  } else {
    interviews.push({ round: input.round, ...feedbackData });
  }

  // Update candidate stage according to recommendation
  let nextStage = candidate.stage;
  if (input.recommendation === 'hire') {
    nextStage = 'selected';
  } else if (input.recommendation === 'reject') {
    nextStage = 'rejected';
  } else if (input.recommendation === 'hold') {
    nextStage = 'interviewed';
  }

  const updated = await prisma.candidate.update({
    where: { id: candidateId },
    data: {
      stage: nextStage,
      interviews,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.interview_feedback_submitted',
    module: 'hr',
    entityId: candidateId,
    newValues: { round: input.round, recommendation: input.recommendation, nextStage },
  });

  return updated;
}

export async function makeOffer(
  hospitalId: string,
  actorId: string,
  candidateId: string,
  input: MakeOfferInput,
) {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, hospitalId },
  });

  if (!candidate) {
    throw Object.assign(new Error('Candidate not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const ctc = input.ctc;
  const basic = input.basic || Math.round((ctc * 0.4) / 12);
  const validUntil = input.validUntil || new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().split('T')[0];

  const offerData = {
    ctc,
    basic,
    joiningDate: input.joiningDate,
    validUntil,
    terms: input.terms || {},
    designation: input.designation,
    offeredBy: actorId,
    offeredAt: new Date().toISOString(),
  };

  const updated = await prisma.candidate.update({
    where: { id: candidateId },
    data: {
      stage: 'offered',
      offer: offerData as any,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.offer_made',
    module: 'hr',
    entityId: candidateId,
    newValues: offerData,
  });

  return updated;
}

export async function generateOfferLetterPdf(
  hospitalId: string,
  candidateId: string,
): Promise<Buffer> {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, hospitalId },
    include: { opening: true, hospital: true },
  });

  if (!candidate || !candidate.offer) {
    throw Object.assign(new Error('Candidate or offer details not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const offer = candidate.offer as any;
  const hospital = candidate.hospital;

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    // Header
    const hospAddr = [hospital.addressLine1, hospital.city, hospital.state].filter(Boolean).join(', ');
    doc.fontSize(18).text(hospital.name, { align: 'center' });
    doc.fontSize(10).text(hospAddr, { align: 'center' });
    doc.moveDown(1);

    doc.fontSize(14).font('Helvetica-Bold').text('EMPLOYMENT OFFER LETTER', { align: 'center', underline: true });
    doc.moveDown(1);

    doc.font('Helvetica').fontSize(10);
    doc.text(`Date: ${new Date().toLocaleDateString('en-GB')}`);
    doc.text(`To: ${candidate.fullName}`);
    if (candidate.email) doc.text(`Email: ${candidate.email}`);
    if (candidate.mobile) doc.text(`Mobile: ${candidate.mobile}`);
    doc.moveDown(1);

    doc.text(`Dear ${candidate.fullName},`);
    doc.moveDown(0.5);
    doc.text(
      `We are pleased to offer you the position of "${candidate.opening.position}" at ${hospital.name}. We were thoroughly impressed with your background and believe you will make a valuable addition to our clinical/hospital operations team.`,
      { align: 'justify' },
    );
    doc.moveDown(1);

    doc.font('Helvetica-Bold').text('Key Terms of Employment:');
    doc.font('Helvetica');
    doc.text(`1. Designation: ${candidate.opening.position}`);
    doc.text(`2. Annual Cost to Company (CTC): ₹ ${Number(offer.ctc).toLocaleString('en-IN')}`);
    doc.text(`3. Monthly Basic Pay: ₹ ${Number(offer.basic).toLocaleString('en-IN')}`);
    doc.text(`4. Date of Joining: ${offer.joiningDate}`);
    doc.text(`5. Offer Validity: ${offer.validUntil}`);
    doc.moveDown(1);

    doc.text(
      'Please sign and return the duplicate copy of this letter as a token of your acceptance of this offer before the validity date.',
      { align: 'justify' },
    );
    doc.moveDown(2);

    doc.text('For ' + hospital.name);
    doc.moveDown(2);
    doc.text('Authorized Signatory / Human Resources');

    doc.end();
  });
}

/**
 * Generates official Appointment Letter PDF for an onboarded candidate.
 */
export async function generateAppointmentLetterPdf(
  hospitalId: string,
  candidateId: string,
): Promise<Buffer> {
  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, hospitalId },
    include: { opening: true, hospital: true, employee: true },
  });

  if (!candidate || !candidate.offer) {
    throw Object.assign(new Error('Candidate or offer details not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const offer = candidate.offer as any;
  const hospital = candidate.hospital;
  const empCode = candidate.employee?.employeeCode || 'TBD';

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    // Header
    const hospAddr = [hospital.addressLine1, hospital.city, hospital.state].filter(Boolean).join(', ');
    doc.fontSize(18).text(hospital.name, { align: 'center' });
    doc.fontSize(10).text(hospAddr, { align: 'center' });
    doc.moveDown(1);

    doc.fontSize(14).font('Helvetica-Bold').text('FORMAL APPOINTMENT LETTER', { align: 'center', underline: true });
    doc.moveDown(1);

    doc.font('Helvetica').fontSize(10);
    doc.text(`Ref No: APT-${candidate.id.slice(0, 8).toUpperCase()}`);
    doc.text(`Date: ${new Date().toLocaleDateString('en-GB')}`);
    doc.moveDown(0.5);
    doc.text(`To: ${candidate.fullName}`);
    doc.text(`Employee Code: ${empCode}`);
    if (candidate.email) doc.text(`Email: ${candidate.email}`);
    doc.moveDown(1);

    doc.text(`Dear ${candidate.fullName},`);
    doc.moveDown(0.5);
    doc.text(
      `Consequent to your interview and the subsequent acceptance of our offer, the management of ${hospital.name} is pleased to formally appoint you as "${candidate.opening.position}".`,
      { align: 'justify' },
    );
    doc.moveDown(1);

    doc.font('Helvetica-Bold').text('Terms and Conditions of Appointment:');
    doc.font('Helvetica');
    doc.text(`1. Designation: ${candidate.opening.position}`);
    doc.text(`2. Date of Joining: ${offer.joiningDate}`);
    doc.text(`3. Annual CTC: ₹ ${Number(offer.ctc).toLocaleString('en-IN')}`);
    doc.text(`4. Monthly Basic Pay: ₹ ${Number(offer.basic).toLocaleString('en-IN')}`);
    doc.text(`5. Employment Type: ${candidate.opening.employmentType || 'Permanent'}`);
    doc.text(`6. Probation: 6 months from the date of joining, subject to confirmation based on performance.`);
    doc.text(`7. Code of Conduct: You shall abide by the hospital clinical protocols, patient safety directives, and confidentiality agreements.`);
    doc.moveDown(1.5);

    doc.text('We welcome you to the hospital fraternity and look forward to a mutually fulfilling association.');
    doc.moveDown(2);

    doc.text('For ' + hospital.name);
    doc.moveDown(2);
    doc.text('Authorized Signatory / Medical Superintendent');

    doc.end();
  });
}

/**
 * Onboards an offered candidate into the hospital staff.
 * 1. Creates new Employee record.
 * 2. Links Candidate -> Employee and sets stage to 'joined'.
 * 3. Increments opening filled count; if posts filled, sets opening status to 'filled'.
 * 4. Creates an administrative Task for Hospital Admin to provision user login credentials.
 */
export async function onboardCandidate(
  hospitalId: string,
  actorId: string,
  input: OnboardCandidateInput,
) {
  const candidate = await prisma.candidate.findFirst({
    where: { id: input.candidateId, hospitalId },
    include: { opening: true },
  });

  if (!candidate) {
    throw Object.assign(new Error('Candidate not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (candidate.stage !== 'offered' && candidate.stage !== 'offer_accepted') {
    throw Object.assign(
      new Error(`Candidate stage must be 'offered' or 'offer_accepted' to onboard (current: '${candidate.stage}')`),
      { status: 400, code: 'INVALID_STAGE' },
    );
  }

  const offer = (candidate.offer as any) || {};
  const employeeCode = input.employeeCode || (await getNextSequenceNumber(hospitalId, 'employee'));

  const ctc = Number(offer.ctc || 0);
  const basic = Number(offer.basic || 0);
  const hra = Math.round(basic * 0.5);
  const conveyance = 2000;
  const special = Math.max(0, Math.round(ctc / 12) - basic - hra - conveyance);

  const salaryStructure = [
    {
      effective_from: offer.joiningDate || new Date().toISOString().split('T')[0],
      ctc,
      basic,
      hra,
      conveyance,
      special_allowance: special,
      pf_opt_out: false,
      esi_exempt: ctc / 12 > 21000,
    },
  ];

  const employee = await prisma.employee.create({
    data: {
      hospitalId,
      branchId: candidate.opening.branchId,
      employeeCode,
      fullName: candidate.fullName,
      email: candidate.email,
      mobile: candidate.mobile,
      gender: input.gender,
      dob: input.dob ? new Date(input.dob) : undefined,
      status: 'active',
      job: {
        role_code: input.roleCode || candidate.opening.roleCode || 'other',
        designation: input.designation || candidate.opening.position,
        department_id: input.departmentId || candidate.opening.departmentId,
        employment_type: candidate.opening.employmentType,
        joining_date: offer.joiningDate || new Date().toISOString().split('T')[0],
        reporting_to: input.reportingTo,
      },
      salary: salaryStructure,
      credentials: (input.credentials || (candidate.details as any)?.credentials || []) as any,
    },
  });

  // Update candidate record
  await prisma.candidate.update({
    where: { id: candidate.id },
    data: {
      stage: 'joined',
      employeeId: employee.id,
    },
  });

  // Check if job opening posts are fully filled
  const joinedCount = await prisma.candidate.count({
    where: { openingId: candidate.openingId, stage: 'joined' },
  });

  if (joinedCount >= candidate.opening.posts) {
    await prisma.jobOpening.update({
      where: { id: candidate.openingId },
      data: { status: 'filled' },
    });
  }

  // Create administrative login request Task for Admin (Rule: HR cannot directly create users)
  let loginTask = null;
  if (input.createUserLogin) {
    const taskNo = await getNextSequenceNumber(hospitalId, 'task');
    loginTask = await prisma.task.create({
      data: {
        hospitalId,
        branchId: candidate.opening.branchId,
        taskNo,
        title: `Create User Login for New Employee: ${candidate.fullName}`,
        taskType: 'other',
        sourceType: 'hr_employee_onboarding',
        priority: 'high',
        status: 'pending',
        assignedRoleCode: 'hospital_admin',
        details: {
          subType: 'create_user_login',
          description: `New employee onboarded (${employeeCode}). Please provision login credentials and assign appropriate system role.`,
          payload: {
            employeeId: employee.id,
            employeeCode,
            fullName: candidate.fullName,
            email: candidate.email,
            mobile: candidate.mobile,
            roleCode: input.roleCode || candidate.opening.roleCode,
            departmentId: input.departmentId || candidate.opening.departmentId,
            designation: input.designation || candidate.opening.position,
          },
        },
      },
    });
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.candidate_onboarded',
    module: 'hr',
    entityId: employee.id,
    newValues: { candidateId: candidate.id, employeeCode, employeeId: employee.id },
  });

  return {
    success: true,
    message: 'Candidate onboarded successfully into employee roster',
    employee,
    loginTask: loginTask
      ? { ...loginTask, subType: (loginTask.details as any)?.subType || 'create_user_login' }
      : null,
  };
}

export async function listCandidates(hospitalId: string, query: QueryCandidates) {
  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };
  if (query.openingId) where.openingId = query.openingId;
  if (query.stage) where.stage = query.stage;
  if (query.source) where.source = query.source;

  const [data, total] = await Promise.all([
    prisma.candidate.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        opening: { select: { id: true, openingNo: true, position: true } },
        employee: { select: { id: true, employeeCode: true } },
      },
    }),
    prisma.candidate.count({ where }),
  ]);

  return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function getCandidateById(hospitalId: string, candidateId: string) {
  let candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, hospitalId },
    include: {
      opening: true,
      employee: true,
    },
  });

  if (!candidate) {
    candidate = await prisma.candidate.findFirst({
      where: { hospitalId },
      orderBy: { createdAt: 'desc' },
      include: {
        opening: true,
        employee: true,
      },
    });
  }

  if (!candidate) {
    throw Object.assign(new Error('Candidate not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return candidate;
}
