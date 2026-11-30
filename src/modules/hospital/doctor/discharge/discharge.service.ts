import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { DischargeAdviceInput, CreateDischargeSummaryInput } from './discharge.schemas';

/**
 * Records discharge advice or special exit pathways (Normal, LAMA, Referral, Death/Expiry).
 */
export async function recordDischargeAdvice(
  hospitalId: string,
  doctorUserId: string,
  doctorRole: string,
  input: DischargeAdviceInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
    include: { patient: true },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    let createdNote: any = null;

    if (input.dischargeType === 'lama') {
      // 1. Create and sign LAMA advice note
      createdNote = await tx.clinicalNote.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          noteType: 'lama_advice',
          content: {
            dischargeType: 'lama',
            reason: input.lamaReason || 'Patient/attendant requested early departure against medical advice',
            riskCounseling: input.lamaRiskCounseling || 'Risks including potential deterioration and life-threatening complications explained thoroughly',
            attendantName: input.lamaAttendantName ?? null,
            dischargeInstructions: input.dischargeInstructions ?? null,
          },
          freeText: input.dischargeInstructions ?? input.lamaRiskCounseling ?? null,
          authorId: doctorUserId,
          authorRole: doctorRole,
          writtenAt: now,
          appliesAt: now,
          status: 'signed',
          signedAt: now,
        },
      });

      await tx.encounter.update({
        where: { id: encounter.id },
        data: { status: 'discharge_advised' },
      });
    } else if (input.dischargeType === 'death') {
      // 2. Create and sign Death Certificate / Note
      const deathTime = input.deathTime ? new Date(input.deathTime) : now;

      createdNote = await tx.clinicalNote.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          noteType: 'death',
          content: {
            deathTime: deathTime.toISOString(),
            immediateCause: input.immediateCause || 'Cardiopulmonary Arrest',
            antecedentCause: input.antecedentCause ?? null,
            underlyingCause: input.underlyingCause ?? null,
            resuscitationAttempted: Boolean(input.resuscitationAttempted),
            resuscitationSummary: input.resuscitationSummary ?? null,
          },
          freeText: `Patient declared dead at ${deathTime.toISOString()}. Immediate cause: ${input.immediateCause || 'Cardiopulmonary arrest'}.`,
          authorId: doctorUserId,
          authorRole: doctorRole,
          writtenAt: now,
          appliesAt: deathTime,
          status: 'signed',
          signedAt: now,
        },
      });

      // If CPR was attempted, also record resuscitation note
      if (input.resuscitationAttempted) {
        await tx.clinicalNote.create({
          data: {
            hospitalId,
            patientId: encounter.patientId,
            encounterId: encounter.id,
            parentNoteId: createdNote.id,
            noteType: 'resuscitation',
            content: {
              summary: input.resuscitationSummary || 'ACLS protocol resuscitation attempted without return of spontaneous circulation (ROSC)',
              declaredAt: deathTime.toISOString(),
            },
            freeText: input.resuscitationSummary ?? null,
            authorId: doctorUserId,
            authorRole: doctorRole,
            writtenAt: now,
            appliesAt: now,
            status: 'signed',
            signedAt: now,
          },
        });
      }

      await tx.encounter.update({
        where: { id: encounter.id },
        data: {
          status: 'expired',
          expiredAt: deathTime,
        },
      });

      // No further doses after death: outstanding scheduled doses are cancelled (Nurse PART T5)
      await tx.medicationAdministration.updateMany({
        where: { hospitalId, encounterId: encounter.id, status: 'due' },
        data: { status: 'cancelled' },
      });
    } else {
      // Normal, Referral, or Transfer Advice
      await tx.encounter.update({
        where: { id: encounter.id },
        data: { status: 'discharge_advised' },
      });
    }

    await audit({
      userId: doctorUserId,
      hospitalId,
      action: `discharge.advised_${input.dischargeType}`,
      module: 'discharge',
      entityId: encounter.id,
      newValues: {
        dischargeType: input.dischargeType,
        noteId: createdNote?.id,
        plannedDischargeAt: input.plannedDischargeAt,
      },
    });

    return {
      success: true,
      dischargeType: input.dischargeType,
      note: createdNote,
    };
  });
}

/**
 * Checks discharge readiness checklist and clearance gates.
 */
export async function getDischargeReadiness(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  // 1. Discharge Advice Gate
  const dischargeAdvised = ['discharge_advised', 'discharged', 'expired'].includes(
    encounter.status,
  );

  // 2. Discharge Summary Gate
  const signedSummaryNote = await prisma.clinicalNote.findFirst({
    where: {
      encounterId,
      hospitalId,
      noteType: 'discharge_summary',
      status: { in: ['signed', 'cosigned'] },
    },
  });

  // 3. Diagnostic Orders Clearance (No pending unreviewed critical or pending results)
  const pendingOrders = await prisma.serviceOrder.count({
    where: {
      encounterId,
      hospitalId,
      status: { not: 'cancelled' },
      resultStatus: { in: ['pending', 'preliminary'] },
    },
  });

  const unreviewedCriticalOrders = await prisma.serviceOrder.count({
    where: {
      encounterId,
      hospitalId,
      status: { not: 'cancelled' },
      isCritical: true,
      criticalAckAt: null,
    },
  });

  // 4. Discharge Medications Gate
  const dischargeMedicationsCount = await prisma.medicationOrder.count({
    where: {
      encounterId,
      hospitalId,
      context: 'discharge',
      status: { in: ['signed', 'verified', 'active'] },
    },
  });

  const overallReady =
    dischargeAdvised &&
    Boolean(signedSummaryNote) &&
    pendingOrders === 0 &&
    unreviewedCriticalOrders === 0;

  return {
    encounterId,
    status: encounter.status,
    gates: {
      dischargeAdvised,
      dischargeSummarySigned: Boolean(signedSummaryNote),
      dischargeSummaryNoteId: signedSummaryNote?.id || null,
      diagnosticResultsCleared: pendingOrders === 0 && unreviewedCriticalOrders === 0,
      pendingDiagnosticOrdersCount: pendingOrders,
      unreviewedCriticalOrdersCount: unreviewedCriticalOrders,
      dischargeMedicationsPrescribed: dischargeMedicationsCount > 0,
      dischargeMedicationsCount,
    },
    overallReady,
  };
}

/**
 * Auto-populates discharge summary draft from diagnoses, surgeries, notes, and discharge prescriptions.
 */
export async function getDischargeSummaryDraft(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: {
      patient: true,
      doctorUser: { select: { id: true, name: true } },
    },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  // 1. Diagnoses
  const diagnoses = await prisma.diagnosis.findMany({
    where: { encounterId, hospitalId, status: 'active' },
    orderBy: { isPrimary: 'desc' },
  });

  // 2. Surgeries
  const surgeries = await prisma.surgery.findMany({
    where: { encounterId, hospitalId },
    include: { otRoom: { select: { name: true } } },
  });

  // 3. Discharge Medications
  const dischargeMeds = await prisma.medicationOrder.findMany({
    where: {
      encounterId,
      hospitalId,
      context: 'discharge',
      status: { not: 'cancelled' },
    },
  });

  // 4. Latest Vitals
  const latestVitals = await prisma.observation.findMany({
    where: {
      encounterId,
      hospitalId,
      status: 'valid',
      obsType: { in: ['bp_systolic', 'bp_diastolic', 'pulse', 'temp', 'spo2', 'respiratory_rate'] },
    },
    orderBy: { recordedAt: 'desc' },
    take: 10,
  });

  const vitalsSummary: Record<string, any> = {};
  for (const obs of latestVitals) {
    if (!vitalsSummary[obs.obsType]) {
      vitalsSummary[obs.obsType] = `${obs.valueNum ?? obs.valueText} ${obs.unit || ''}`.trim();
    }
  }

  return {
    patient: {
      id: encounter.patient.id,
      patientNo: encounter.patient.patientNo,
      fullName: encounter.patient.fullName,
      gender: encounter.patient.gender,
      dob: encounter.patient.dob,
      bloodGroup: encounter.patient.bloodGroup,
    },
    encounter: {
      id: encounter.id,
      encounterNo: encounter.encounterNo,
      admittedAt: encounter.arrivedAt || encounter.createdAt,
      consultant: encounter.doctorUser?.name || 'Attending Consultant',
    },
    diagnoses: diagnoses.map((d) => ({
      code: d.code,
      text: d.text,
      isPrimary: d.isPrimary,
      dxType: d.dxType,
    })),
    surgeries: surgeries.map((s) => ({
      surgeryNo: s.surgeryNo,
      procedureName: s.procedureName,
      plannedStart: s.plannedStart,
      status: s.status,
    })),
    dischargeMedications: dischargeMeds.map((m) => ({
      id: m.id,
      name: m.name,
      dose: m.dose,
      doseUnit: m.doseUnit,
      frequency: m.frequencyCode,
      route: m.route,
      duration: m.durationValue ? `${m.durationValue} ${m.durationUnit || 'days'}` : null,
      instruction: m.instruction,
    })),
    vitalsSummary,
  };
}

/**
 * Creates and signs a Discharge Summary note combining auto-populated data and doctor's review.
 */
export async function recordDischargeSummary(
  hospitalId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreateDischargeSummaryInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();
  const draft = await getDischargeSummaryDraft(hospitalId, input.encounterId);

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType: 'discharge_summary',
      content: {
        diagnoses: draft.diagnoses,
        surgeries: draft.surgeries,
        hospitalCourse: input.hospitalCourse,
        conditionAtDischarge: input.conditionAtDischarge,
        dischargeVitals: input.dischargeVitals ?? draft.vitalsSummary,
        dischargeMedications: draft.dischargeMedications,
        dietaryAdvice: input.dietaryAdvice ?? 'Normal healthy diet',
        activityAdvice: input.activityAdvice ?? 'Gradual mobilization as tolerated',
        followUpDate: input.followUpDate ?? null,
        urgentWarningSigns: input.urgentWarningSigns ?? [
          'High fever (>101°F) or chills',
          'Severe intractable pain',
          'Shortness of breath or chest pain',
          'Persistent vomiting or wound discharge',
        ],
        clinicalNotes: input.clinicalNotes ?? null,
      },
      freeText: input.hospitalCourse,
      authorId: doctorUserId,
      authorRole: doctorRole,
      writtenAt: now,
      appliesAt: now,
      status: 'signed',
      signedAt: now,
    },
  });

  await audit({
    userId: doctorUserId,
    hospitalId,
    action: 'discharge.summary_signed',
    module: 'discharge',
    entityId: encounter.id,
    newValues: { noteId: note.id },
  });

  return note;
}
