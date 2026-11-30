import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { writeModLog } from '../../core/mod-log.service';
import { getModDashboard } from '../dashboard/dashboard.service';
import {
  SubmitHandoverInput,
  AcknowledgeHandoverInput,
  ListHandoversQuery,
} from './handover.schemas';

export async function compileHandoverDraft(
  hospitalId: string,
  actor: { userId: string; modShiftId?: string | null; branchId?: string | null },
) {
  // 1. Fetch current shift
  const shift = await prisma.modShift.findFirst({
    where: {
      hospitalId,
      ...(actor.modShiftId
        ? { id: actor.modShiftId }
        : { status: { in: ['open', 'handed_over', 'acknowledged'] } }),
    },
    include: {
      modUser: { select: { id: true, name: true, role: true, email: true } },
    },
    orderBy: { startsAt: 'desc' },
  });

  // 2. Fetch live operational snapshot
  const dashboard = await getModDashboard(hospitalId, actor.branchId);

  // 3. Fetch special patients on watch and active codes
  const [criticalPatients, activeMlcEncounters, activeCodes] = await Promise.all([
    prisma.encounter.findMany({
      where: {
        hospitalId,
        status: { in: ['open', 'admitted'] },
        OR: [{ priority: 'emergency' }, { patient: { flags: { has: 'critical' } } }],
      },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true } },
        currentBed: { select: { name: true } },
      },
      take: 10,
    }),
    prisma.encounter.findMany({
      where: {
        hospitalId,
        status: { in: ['open', 'admitted'] },
        mlc: true,
      },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true } },
        currentBed: { select: { name: true } },
      },
      take: 10,
    }),
    prisma.modLogEntry.findMany({
      where: {
        hospitalId,
        entryType: 'code',
        status: 'active',
      },
      select: {
        id: true,
        title: true,
        startedAt: true,
      },
    }),
  ]);

  const rounds = Array.isArray(shift?.rounds) ? (shift?.rounds as any[]) : [];

  return {
    shift: shift
      ? {
          id: shift.id,
          shift_no: shift.shiftNo,
          shift_name: shift.shiftName,
          status: shift.status,
          starts_at: shift.startsAt,
          ends_at: shift.endsAt,
          mod_officer: shift.modUser,
          rounds_completed: rounds.filter((r) => r.status === 'done').length,
          active_rounds: rounds.filter((r) => r.status === 'active').length,
        }
      : null,
    operational_snapshot: {
      active_emergency_codes: activeCodes.map((c) => ({
        id: String(c.id),
        title: c.title,
        started_at: c.startedAt,
      })),
      ambulance_diversion: dashboard.hospital_modes?.ambulance_diversion || { active: false },
      mass_casualty_mode: dashboard.hospital_modes?.mass_casualty_mode || { active: false },
      bed_status: dashboard.bed_status,
      pending_approvals: dashboard.pending_approvals?.count || 0,
      unresolved_escalations: dashboard.escalations?.open_count || 0,
      open_complaints: dashboard.complaints_and_incidents?.open_complaints_count || 0,
      open_incidents: dashboard.complaints_and_incidents?.critical_incidents_count || 0,
    },
    special_patients_on_watch: {
      critical_count: criticalPatients.length,
      critical_patients: criticalPatients.map((e) => ({
        encounter_id: e.id,
        encounter_no: e.encounterNo,
        patient_name: e.patient.fullName,
        uhid: e.patient.patientNo,
        bed: e.currentBed?.name || 'Unassigned',
      })),
      mlc_count: activeMlcEncounters.length,
      mlc_patients: activeMlcEncounters.map((e) => ({
        encounter_id: e.id,
        encounter_no: e.encounterNo,
        patient_name: e.patient.fullName,
        uhid: e.patient.patientNo,
        bed: e.currentBed?.name || 'Unassigned',
      })),
    },
  };
}

export async function submitHandover(
  hospitalId: string,
  input: SubmitHandoverInput,
  actor: { userId: string; modShiftId?: string | null; branchId?: string | null },
) {
  const draft = await compileHandoverDraft(hospitalId, actor);

  if (!draft.shift) {
    throw Object.assign(new Error('No active shift found to submit handover for'), {
      status: 400,
      code: 'NO_ACTIVE_SHIFT',
    });
  }

  const shiftId = draft.shift.id;
  const now = new Date();
  const ackDueAt = new Date(now.getTime() + 30 * 60 * 1000); // 30 mins SLA

  const content = {
    shift_no: draft.shift.shift_no,
    shift_name: draft.shift.shift_name,
    starts_at: draft.shift.starts_at,
    ends_at: draft.shift.ends_at,
    briefing_notes: input.notes,
    key_issues: input.keyIssues,
    critical_followups: input.criticalFollowups,
    operational_snapshot: draft.operational_snapshot,
    special_patients_on_watch: draft.special_patients_on_watch,
    submitted_at: now.toISOString(),
  };

  return await prisma.$transaction(async (tx: any) => {
    // 1. Create Handover row
    const handover = await tx.handover.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        hospitalId,
        scope: 'mod_shift',
        fromUserId: actor.userId,
        toUserId: input.toUserId || null,
        shiftDate: new Date(draft.shift!.starts_at),
        shiftName: draft.shift!.shift_name,
        status: 'pending',
        ackDueAt,
        content,
      },
      include: {
        fromUser: { select: { id: true, name: true, role: true } },
        toUser: { select: { id: true, name: true, role: true } },
      },
    });

    // 2. Link outgoing handover to shift and mark handed_over
    await tx.modShift.update({
      where: { id: shiftId },
      data: {
        outgoingHandoverId: handover.id,
        status: 'handed_over',
      },
    });

    // 3. Log to append-only mod_log_entries
    await writeModLog(
      {
        hospitalId,
        branchId: actor.branchId,
        modShiftId: shiftId,
        entryType: 'handover',
        status: 'done',
        linkedType: 'handover',
        linkedId: handover.id,
        title: `MOD Shift Handover Submitted: #${draft.shift!.shift_no}`,
        description: `Handover submitted by ${handover.fromUser.name}. Key issues noted: ${input.keyIssues.length}. Critical followups: ${input.criticalFollowups.length}.`,
        details: {
          handoverId: handover.id,
          toUserId: input.toUserId || null,
          ackDueAt: ackDueAt.toISOString(),
          keyIssues: input.keyIssues,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.handover_submitted',
      module: 'mod',
      entityId: handover.id,
      newValues: { shiftId, handoverId: handover.id, ackDueAt },
    });

    return {
      handover_id: handover.id,
      status: handover.status,
      shift_no: draft.shift!.shift_no,
      from_user: handover.fromUser,
      to_user: handover.toUser,
      ack_due_at: ackDueAt,
      content,
    };
  });
}

export async function acknowledgeHandover(
  hospitalId: string,
  handoverId: string,
  input: AcknowledgeHandoverInput,
  actor: { userId: string; modShiftId?: string | null; branchId?: string | null },
) {
  const handover = await prisma.handover.findFirstOrThrow({
    where: { id: handoverId, hospitalId, scope: 'mod_shift' },
    include: {
      fromUser: { select: { id: true, name: true, role: true } },
    },
  });

  if (handover.status === 'acknowledged') {
    throw Object.assign(new Error('Handover is already acknowledged'), {
      status: 409,
      code: 'ALREADY_ACKNOWLEDGED',
    });
  }

  const now = new Date();

  return await prisma.$transaction(async (tx: any) => {
    // 1. Update Handover
    const updatedHandover = await tx.handover.update({
      where: { id: handoverId },
      data: {
        status: 'acknowledged',
        acknowledgedBy: actor.userId,
        acknowledgedAt: now,
      },
      include: {
        fromUser: { select: { id: true, name: true, role: true } },
        acknowledgedUser: { select: { id: true, name: true, role: true } },
      },
    });

    // 2. Mark outgoing shift as closed
    const outgoingShift = await tx.modShift.findFirst({
      where: { hospitalId, outgoingHandoverId: handoverId },
    });

    if (outgoingShift) {
      await tx.modShift.update({
        where: { id: outgoingShift.id },
        data: { status: 'closed' },
      });
    }

    // 3. Link incoming handover to active/open shift of the acknowledging officer
    const incomingShift = await tx.modShift.findFirst({
      where: {
        hospitalId,
        ...(actor.modShiftId
          ? { id: actor.modShiftId }
          : { status: { in: ['open', 'handed_over', 'acknowledged'] } }),
      },
      orderBy: { startsAt: 'desc' },
    });

    if (incomingShift && incomingShift.id !== outgoingShift?.id) {
      await tx.modShift.update({
        where: { id: incomingShift.id },
        data: {
          incomingHandoverId: handoverId,
          status: 'acknowledged',
        },
      });
    }

    // 4. Log to mod_log_entries
    await writeModLog(
      {
        hospitalId,
        branchId: actor.branchId,
        modShiftId: incomingShift?.id || outgoingShift?.id || null,
        entryType: 'handover',
        status: 'done',
        linkedType: 'handover',
        linkedId: handoverId,
        title: `MOD Shift Handover Acknowledged`,
        description: `Handover #${handoverId.slice(-8)} from ${handover.fromUser.name} acknowledged and accepted by ${updatedHandover.acknowledgedUser?.name || 'Incoming MOD'}.`,
        details: {
          handoverId,
          fromUserId: handover.fromUserId,
          acknowledgedBy: actor.userId,
          notes: input.notes || null,
        },
        createdBy: actor.userId,
      },
      tx,
    );

    // Audit
    await audit({
      userId: actor.userId,
      hospitalId,
      action: 'hospital.mod.handover_acknowledged',
      module: 'mod',
      entityId: handoverId,
      newValues: { acknowledgedBy: actor.userId, acknowledgedAt: now },
    });

    return {
      handover_id: updatedHandover.id,
      status: updatedHandover.status,
      acknowledged_at: updatedHandover.acknowledgedAt,
      acknowledged_by: updatedHandover.acknowledgedUser,
      from_user: updatedHandover.fromUser,
    };
  });
}

export async function getHandoverById(hospitalId: string, handoverId: string) {
  const handover = await prisma.handover.findFirstOrThrow({
    where: { id: handoverId, hospitalId, scope: 'mod_shift' },
    include: {
      fromUser: { select: { id: true, name: true, role: true, email: true } },
      toUser: { select: { id: true, name: true, role: true, email: true } },
      acknowledgedUser: { select: { id: true, name: true, role: true } },
    },
  });

  return {
    id: handover.id,
    scope: handover.scope,
    status: handover.status,
    shift_date: handover.shiftDate,
    shift_name: handover.shiftName,
    ack_due_at: handover.ackDueAt,
    acknowledged_at: handover.acknowledgedAt,
    from_user: handover.fromUser,
    to_user: handover.toUser,
    acknowledged_by: handover.acknowledgedUser,
    content: handover.content,
    created_at: handover.createdAt,
  };
}

export async function listHandovers(hospitalId: string, query: ListHandoversQuery) {
  const where: any = {
    hospitalId,
    scope: 'mod_shift',
  };

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }

  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const [total, items] = await Promise.all([
    prisma.handover.count({ where }),
    prisma.handover.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        fromUser: { select: { id: true, name: true, role: true } },
        toUser: { select: { id: true, name: true, role: true } },
        acknowledgedUser: { select: { id: true, name: true, role: true } },
      },
    }),
  ]);

  return {
    items: items.map((h) => ({
      id: h.id,
      status: h.status,
      shift_date: h.shiftDate,
      shift_name: h.shiftName,
      ack_due_at: h.ackDueAt,
      acknowledged_at: h.acknowledgedAt,
      from_user: h.fromUser,
      to_user: h.toUser,
      acknowledged_by: h.acknowledgedUser,
      created_at: h.createdAt,
    })),
    total,
    page,
    limit,
    total_pages: Math.ceil(total / limit) || 1,
  };
}

export async function generateHandoverPdf(hospitalId: string, handoverId: string): Promise<Buffer> {
  const [hospital, handover] = await Promise.all([
    prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { name: true, code: true },
    }),
    prisma.handover.findFirstOrThrow({
      where: { id: handoverId, hospitalId, scope: 'mod_shift' },
      include: {
        fromUser: { select: { id: true, name: true, role: true } },
        toUser: { select: { id: true, name: true, role: true } },
        acknowledgedUser: { select: { id: true, name: true, role: true } },
      },
    }),
  ]);

  const content = (handover.content as any) || {};

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const buffers: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => buffers.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(buffers)));
    doc.on('error', reject);

    const margin = 36;
    const pageWidth = 523;

    // Header bar
    doc.rect(margin, 24, pageWidth, 4).fillColor('#0284C7').fill();
    doc
      .font('Helvetica-Bold')
      .fontSize(15)
      .fillColor('#0F172A')
      .text((hospital?.name || 'HOSPITAL MANAGEMENT SYSTEM').toUpperCase(), margin, 34, {
        width: pageWidth,
        align: 'center',
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#0369A1')
      .text('MANAGER ON DUTY (MOD) - OFFICIAL SHIFT HANDOVER DOSSIER', margin, 54, {
        width: pageWidth,
        align: 'center',
      });

    doc.strokeColor('#CBD5E1').lineWidth(0.5).moveTo(margin, 72).lineTo(margin + pageWidth, 72).stroke();

    // Shift Meta Grid
    const metaTop = 82;
    doc.rect(margin, metaTop, pageWidth, 50).fillColor('#F8FAFC').fill();
    doc.strokeColor('#E2E8F0').lineWidth(0.5).rect(margin, metaTop, pageWidth, 50).stroke();

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#475569');
    doc.text('SHIFT NUMBER:', margin + 10, metaTop + 8);
    doc.text('SHIFT TYPE:', margin + 180, metaTop + 8);
    doc.text('HANDOVER STATUS:', margin + 350, metaTop + 8);

    doc.font('Helvetica').fontSize(9).fillColor('#0F172A');
    doc.text(content.shift_no || 'N/A', margin + 10, metaTop + 20);
    doc.text(content.shift_name || handover.shiftName || 'Standard MOD Shift', margin + 180, metaTop + 20);
    doc
      .font('Helvetica-Bold')
      .fillColor(handover.status === 'acknowledged' ? '#16A34A' : '#D97706')
      .text(handover.status.toUpperCase(), margin + 350, metaTop + 20);

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#475569');
    doc.text('OUTGOING MOD:', margin + 10, metaTop + 33);
    doc.text('INCOMING MOD:', margin + 180, metaTop + 33);
    doc.text('ACK TIME:', margin + 350, metaTop + 33);

    doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A');
    doc.text(handover.fromUser.name, margin + 95, metaTop + 33);
    doc.text(handover.acknowledgedUser?.name || handover.toUser?.name || 'Pending Handover', margin + 265, metaTop + 33);
    doc.text(
      handover.acknowledgedAt
        ? new Date(handover.acknowledgedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })
        : 'Awaiting',
      margin + 415,
      metaTop + 33,
    );

    // Section 1: Briefing Notes
    let y = 145;
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0369A1').text('1. EXECUTIVE BRIEFING NOTES', margin, y);
    y += 15;
    doc.font('Helvetica').fontSize(9).fillColor('#334155').text(content.briefing_notes || 'No notes provided.', margin, y, {
      width: pageWidth,
      lineGap: 3,
    });
    y += doc.heightOfString(content.briefing_notes || '', { width: pageWidth }) + 15;

    // Section 2: Key Issues & Critical Followups
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0369A1').text('2. CRITICAL FOLLOW-UPS & PENDING TASKS', margin, y);
    y += 15;

    const followups = Array.isArray(content.critical_followups) ? content.critical_followups : [];
    if (followups.length === 0) {
      doc.font('Helvetica').fontSize(8.5).fillColor('#64748B').text('• No critical operational followups flagged.', margin + 10, y);
      y += 15;
    } else {
      for (const f of followups) {
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#DC2626').text(`[${(f.priority || 'NORMAL').toUpperCase()}] `, margin + 10, y, { continued: true });
        doc.font('Helvetica').fillColor('#1E293B').text(`${f.item} ${f.area ? `(Location: ${f.area})` : ''} ${f.deadline ? `(Due: ${f.deadline})` : ''}`);
        y += 14;
      }
    }
    y += 10;

    // Section 3: Operational Status Snapshot
    const ops = content.operational_snapshot || {};
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0369A1').text('3. OPERATIONAL READINESS & FACILITY SNAPSHOT', margin, y);
    y += 15;

    doc.rect(margin, y, pageWidth, 42).fillColor('#F1F5F9').fill();
    doc.strokeColor('#CBD5E1').lineWidth(0.5).rect(margin, y, pageWidth, 42).stroke();

    doc.font('Helvetica').fontSize(8).fillColor('#1E293B');
    doc.text(`Active Emergency Codes: ${ops.active_emergency_codes?.length || 0}`, margin + 12, y + 8);
    doc.text(`Ambulance Diversion: ${ops.ambulance_diversion?.active ? 'ACTIVE' : 'Normal'}`, margin + 180, y + 8);
    doc.text(`Mass Casualty Mode: ${ops.mass_casualty_mode?.active ? 'DECLARED' : 'Inactive'}`, margin + 350, y + 8);

    doc.text(`Pending Approvals: ${ops.pending_approvals || 0}`, margin + 12, y + 24);
    doc.text(`Escalated Alerts: ${ops.unresolved_escalations || 0}`, margin + 180, y + 24);
    doc.text(`Bed Crisis Wards: ${ops.bed_crisis_wards?.length || 0}`, margin + 350, y + 24);

    y += 55;

    // Section 4: Sign-off signatures
    if (y > 680) {
      doc.addPage();
      y = 50;
    }

    doc.strokeColor('#CBD5E1').lineWidth(0.5).moveTo(margin, y).lineTo(margin + pageWidth, y).stroke();
    y += 20;

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#334155');
    doc.text('OUTGOING MANAGER SIGNATURE', margin + 30, y);
    doc.text('INCOMING MANAGER SIGNATURE', margin + 310, y);

    y += 40;
    doc.font('Helvetica').fontSize(8).fillColor('#64748B');
    doc.text(`Signed: ${handover.fromUser.name}`, margin + 30, y);
    doc.text(
      handover.acknowledgedUser ? `Accepted: ${handover.acknowledgedUser.name}` : '(Awaiting incoming officer)',
      margin + 310,
      y,
    );

    doc.end();
  });
}
