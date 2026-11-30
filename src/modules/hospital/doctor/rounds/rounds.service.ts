import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { CreateRoundNoteInput, ReplyRoundNoteInput } from './rounds.schemas';

/**
 * Lists admitted inpatients for ward rounds with clinical metrics, LOS, POD, and latest vitals.
 */
export async function getWardRoundsList(hospitalId: string, doctorUserId: string) {
  // 1. Fetch active duty wards for this doctor
  const now = new Date();
  const activeDuty = await prisma.dutyRoster.findFirst({
    where: {
      hospitalId,
      userId: doctorUserId,
      startsAt: { lte: now },
      endsAt: { gte: now },
      status: { in: ['published', 'active'] },
      absent: false,
    },
    select: { wardIds: true },
  });

  const dutyWardIds = activeDuty?.wardIds || [];

  // 2. Fetch admitted inpatients
  const encounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      encounterType: 'ipd',
      status: 'open',
    },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          bloodGroup: true,
        },
      },
      currentBed: {
        select: {
          id: true,
          name: true,
          code: true,
          parentId: true,
        },
      },
      doctorUser: { select: { id: true, name: true } },
      clinicalNotes: {
        where: { noteType: { in: ['round', 'icu_daily'] }, status: 'signed' },
        orderBy: { writtenAt: 'desc' },
        take: 1,
        select: {
          id: true,
          writtenAt: true,
          author: { select: { id: true, name: true } },
          content: true,
        },
      },
      observations: {
        where: { status: 'valid' },
        orderBy: { recordedAt: 'desc' },
        take: 10,
        select: {
          obsType: true,
          valueNum: true,
          valueText: true,
          unit: true,
          abnormal: true,
        },
      },
      surgeries: {
        where: { status: 'completed' },
        orderBy: { plannedStart: 'desc' },
        take: 1,
        select: { plannedStart: true, surgeryNo: true },
      },
      alerts: {
        where: { status: 'open' },
        select: { id: true, level: true, alertType: true },
      },
      serviceOrders: {
        where: { status: { in: ['placed', 'released'] } },
        select: { id: true, isCritical: true },
      },
    },
  });

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  return encounters.map((enc) => {
    // Calculate Length of Stay (LOS in days)
    const admitTime = new Date(enc.admittedAt || enc.createdAt).getTime();
    const losDays = Math.max(1, Math.floor((now.getTime() - admitTime) / (24 * 60 * 60 * 1000)));

    // Calculate Post-Op Day (POD in days)
    let podDays: number | null = null;
    if (enc.surgeries.length > 0 && enc.surgeries[0].plannedStart) {
      const surgTime = new Date(enc.surgeries[0].plannedStart).getTime();
      podDays = Math.max(0, Math.floor((now.getTime() - surgTime) / (24 * 60 * 60 * 1000)));
    }

    const latestRound = enc.clinicalNotes[0] || null;
    const seenToday = Boolean(
      latestRound && new Date(latestRound.writtenAt) >= startOfToday,
    );

    // Map latest vitals
    const vitalsMap: Record<string, string> = {};
    for (const obs of enc.observations) {
      if (!vitalsMap[obs.obsType]) {
        vitalsMap[obs.obsType] = `${obs.valueNum ?? obs.valueText} ${obs.unit || ''}`.trim();
      }
    }

    return {
      encounterId: enc.id,
      encounterNo: enc.encounterNo,
      patient: enc.patient,
      bed: enc.currentBed ? { id: enc.currentBed.id, name: enc.currentBed.name } : null,
      primaryConsultant: enc.doctorUser ? { id: enc.doctorUser.id, name: enc.doctorUser.name } : null,
      losDays,
      podDays,
      seenToday,
      latestRoundNote: latestRound
        ? {
            id: latestRound.id,
            writtenAt: latestRound.writtenAt,
            authorName: latestRound.author.name,
            assessment: (latestRound.content as any)?.assessment || null,
          }
        : null,
      vitals: vitalsMap,
      openAlertsCount: enc.alerts.length,
      pendingOrdersCount: enc.serviceOrders.length,
    };
  });
}

/**
 * Creates a signed round progress note and automatically posts daily doctor visit charge.
 */
export async function createRoundNote(
  hospitalId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreateRoundNoteInput,
) {
  // 1. Verify statutory credential
  const doctor = await prisma.user.findFirst({
    where: { id: doctorUserId, hospitalId },
    select: { profile: true, name: true },
  });
  const clinical = (doctor?.profile as any)?.clinical;
  if (!clinical?.registration_no) {
    throw new Error('CREDENTIAL_INVALID');
  }

  // 2. Fetch encounter
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
    include: { patient: true },
  });
  if (!encounter) throw new Error('ENCOUNTER_NOT_FOUND');

  const now = new Date();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  return prisma.$transaction(async (tx) => {
    // 3. Create signed round note
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: input.encounterId,
        noteType: 'round',
        content: {
          subjective: input.subjective,
          examination: input.examination,
          assessment: input.assessment,
          plan: input.plan,
          seenToday: input.seenToday ?? true,
        },
        freeText: input.freeText ?? null,
        authorId: doctorUserId,
        authorRole: doctorRole,
        writtenAt: now,
        appliesAt: now,
        status: 'signed',
        signedAt: now,
      },
    });

    // 4. Automatic Daily Doctor Visit Charge Posting
    // Check if doctor visit charge already posted by this doctor for this encounter today
    const existingChargeToday = await tx.charge.findFirst({
      where: {
        hospitalId,
        encounterId: input.encounterId,
        sourceType: 'doctor_visit',
        postedBy: doctorUserId,
        serviceDate: { gte: startOfToday },
        status: { not: 'cancelled' },
      },
    });

    let postedCharge = null;
    if (!existingChargeToday) {
      const visitRate = input.rate ?? 1000;
      postedCharge = await tx.charge.create({
        data: {
          hospitalId,
          encounterId: input.encounterId,
          patientId: encounter.patientId,
          sourceType: 'doctor_visit',
          serviceCode: 'DOC-VISIT',
          serviceName: `Daily Inpatient Visit - Dr. ${doctor?.name || 'Doctor'}`,
          serviceDate: now,
          qty: 1,
          rate: visitRate,
          gross: visitRate,
          discount: 0,
          net: visitRate,
          patientShare: visitRate,
          payerShare: 0,
          status: 'unbilled',
          postedBy: doctorUserId,
        },
      });
    }

    // 5. If author is treating doctor / resident, alert primary consultant
    if (encounter.doctorUserId && encounter.doctorUserId !== doctorUserId) {
      await tx.alert.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: input.encounterId,
          alertType: 'round_note_documented',
          level: 1,
          message: `New Ward Round documented by Dr. ${doctor?.name || 'Doctor'} for ${encounter.encounterNo}`,
          sourceType: 'clinical_note',
          sourceId: note.id,
          toUserId: encounter.doctorUserId,
          ackDueAt: new Date(Date.now() + 120 * 60 * 1000),
          status: 'open',
        },
      });
    }

    await audit({
      userId: doctorUserId,
      hospitalId,
      action: 'rounds.note_written',
      module: 'rounds',
      entityId: note.id,
      newValues: { chargeId: postedCharge?.id },
    });

    return {
      note,
      charge: postedCharge,
    };
  });
}

/**
 * Consultant threaded reply / instruction on an existing round note.
 */
export async function replyToRoundNote(
  hospitalId: string,
  parentNoteId: string,
  doctorUserId: string,
  doctorRole: string,
  input: ReplyRoundNoteInput,
) {
  const parentNote = await prisma.clinicalNote.findFirst({
    where: { id: parentNoteId, hospitalId },
  });

  if (!parentNote) throw new Error('PARENT_NOTE_NOT_FOUND');

  const now = new Date();

  const replyNote = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: parentNote.patientId,
      encounterId: parentNote.encounterId,
      parentNoteId,
      noteType: 'round',
      content: input.content as any,
      freeText: input.freeText ?? null,
      authorId: doctorUserId,
      authorRole: doctorRole,
      writtenAt: now,
      appliesAt: now,
      status: 'signed',
      signedAt: now,
    },
    include: {
      author: { select: { id: true, name: true } },
    },
  });

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: 'rounds.reply_added',
    module: 'rounds',
    entityId: replyNote.id,
    newValues: { parentNoteId },
  });

  return replyNote;
}
