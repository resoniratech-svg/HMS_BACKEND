import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import {
  CreateDaycarePlanInput,
  CreateProcedureNoteInput,
  DaycareDischargeAssessmentInput,
} from './daycare.schemas';

/**
 * Creates and signs a Day-care Pre-Procedure Plan and Readiness Checklist note.
 */
export async function recordDaycarePlan(
  hospitalId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreateDaycarePlanInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType: 'daycare_plan',
      content: {
        plannedProcedure: input.plannedProcedure,
        procedureCode: input.procedureCode ?? null,
        scheduledDate: input.scheduledDate,
        estimatedDurationMinutes: input.estimatedDurationMinutes,
        preopChecklist: input.preopChecklist,
        dischargeTargetHours: input.dischargeTargetHours,
        clinicalNotes: input.clinicalNotes ?? null,
      },
      freeText: input.clinicalNotes ?? null,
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
    action: 'daycare.plan_signed',
    module: 'daycare',
    entityId: encounter.id,
    newValues: { procedure: input.plannedProcedure, noteId: note.id },
  });

  return note;
}

/**
 * Creates and signs a minor / day-care Procedure Note.
 */
export async function recordProcedureNote(
  hospitalId: string,
  doctorUserId: string,
  doctorRole: string,
  input: CreateProcedureNoteInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType: 'procedure',
      content: {
        procedureName: input.procedureName,
        procedureCode: input.procedureCode ?? null,
        indication: input.indication,
        anaesthesiaUsed: input.anaesthesiaUsed,
        technique: input.technique,
        findings: input.findings ?? null,
        specimens: input.specimens ?? [],
        complications: input.complications ?? 'None',
        postProcedureInstructions: input.postProcedureInstructions,
      },
      freeText: input.technique,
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
    action: 'daycare.procedure_note_signed',
    module: 'daycare',
    entityId: encounter.id,
    newValues: { procedureName: input.procedureName, noteId: note.id },
  });

  return note;
}

/**
 * Evaluates Post-Anaesthesia Discharge Scoring System (PADSS) criteria for safe same-day discharge.
 * PADSS Score >= 9 / 10 with adult escort confirms same-day discharge readiness.
 */
export function calculatePadss(input: {
  vitalSignsScore: number;
  activityScore: number;
  nauseaVomitingScore: number;
  painScore: number;
  surgicalBleedingScore: number;
  escortPresent?: boolean;
  voided?: boolean;
  toleratedOralFluids?: boolean;
}) {
  const padssTotal =
    input.vitalSignsScore +
    input.activityScore +
    input.nauseaVomitingScore +
    input.painScore +
    input.surgicalBleedingScore;

  const clearedForDischarge =
    padssTotal >= 9 &&
    input.escortPresent &&
    Boolean(input.voided) &&
    Boolean(input.toleratedOralFluids);

  return { padssTotal, clearedForDischarge };
}

export async function recordDaycareDischargeAssessment(
  hospitalId: string,
  doctorUserId: string,
  doctorRole: string,
  input: DaycareDischargeAssessmentInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
  });

  if (!encounter) {
    throw new Error('Encounter not found');
  }

  const now = new Date();
  const { padssTotal, clearedForDischarge } = calculatePadss(input);

  return prisma.$transaction(async (tx) => {
    // 1. Create daycare_session clinical note
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'daycare_session',
        content: {
          assessmentType: 'padss_discharge_evaluation',
          scores: {
            vitalSigns: input.vitalSignsScore,
            activity: input.activityScore,
            nauseaVomiting: input.nauseaVomitingScore,
            pain: input.painScore,
            surgicalBleeding: input.surgicalBleedingScore,
            total: padssTotal,
          },
          criteria: {
            voided: input.voided,
            toleratedOralFluids: input.toleratedOralFluids,
            escortPresent: input.escortPresent,
          },
          clearedForDischarge,
          clinicalSummary: input.clinicalSummary ?? null,
        },
        freeText: `PADSS Discharge Score: ${padssTotal}/10. ${
          clearedForDischarge
            ? 'Patient meets all criteria for safe same-day discharge in stable condition.'
            : 'Patient does not meet minimum PADSS criteria for discharge; extended observation required.'
        }`,
        authorId: doctorUserId,
        authorRole: doctorRole,
        writtenAt: now,
        appliesAt: now,
        status: 'signed',
        signedAt: now,
      },
    });

    // 2. If cleared, update encounter status to discharge_advised
    if (clearedForDischarge) {
      await tx.encounter.update({
        where: { id: encounter.id },
        data: { status: 'discharge_advised' },
      });
    }

    await audit({
      userId: doctorUserId,
      hospitalId,
      action: 'daycare.discharge_assessment_completed',
      module: 'daycare',
      entityId: encounter.id,
      newValues: { padssTotal, clearedForDischarge, noteId: note.id },
    });

    return {
      padssTotal,
      clearedForDischarge,
      note,
    };
  });
}
