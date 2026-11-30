import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { RecordAssessmentInput, RecordNursingNoteInput } from './assessments.schemas';

/**
 * Record a clinical nursing assessment (Morse fall risk, Braden pressure sore, pain, nutrition, etc.)
 */
export async function recordAssessment(
  hospitalId: string,
  nurseUserId: string,
  encounterId: string,
  input: RecordAssessmentInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
  });

  const noteType =
    input.assessmentType === 'admission'
      ? 'nursing_admission_assessment'
      : 'risk_assessment';

  const content = {
    assessmentType: input.assessmentType,
    scores: input.scores,
    riskLevel: input.riskLevel,
    findings: input.findings,
    plan: input.plan,
  };

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType,
      freeText: `${input.assessmentType.toUpperCase()} ASSESSMENT: ${input.findings}`,
      content,
      authorId: nurseUserId,
      authorRole: 'nurse',
      status: 'signed',
    },
  });

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.assessment_recorded',
    entityId: note.id,
    newValues: { assessmentType: input.assessmentType, riskLevel: input.riskLevel },
  });

  return {
    success: true,
    assessment: {
      id: note.id,
      assessmentType: input.assessmentType,
      riskLevel: input.riskLevel,
      scores: input.scores,
      findings: input.findings,
      createdAt: note.createdAt,
    },
  };
}

/**
 * Retrieve all clinical assessments for an encounter
 */
export async function getAssessments(hospitalId: string, encounterId: string) {
  const notes = await prisma.clinicalNote.findMany({
    where: {
      hospitalId,
      encounterId,
      noteType: { in: ['risk_assessment', 'nursing_admission_assessment'] },
    },
    include: {
      author: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return notes.map((n) => ({
    id: n.id,
    noteType: n.noteType,
    content: n.content,
    freeText: n.freeText,
    recordedBy: n.author.name,
    createdAt: n.createdAt,
  }));
}

/**
 * Record a routine or shift nursing progress note
 */
export async function recordNursingNote(
  hospitalId: string,
  nurseUserId: string,
  encounterId: string,
  input: RecordNursingNoteInput,
) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
  });

  const content = {
    shiftName: input.shiftName,
    keyEvents: input.keyEvents || [],
  };

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: encounter.patientId,
      encounterId: encounter.id,
      noteType: 'nursing_note',
      freeText: input.note,
      content,
      authorId: nurseUserId,
      authorRole: 'nurse',
      status: 'signed',
    },
  });

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.note_recorded',
    entityId: note.id,
    newValues: { shiftName: input.shiftName },
  });

  return {
    success: true,
    note: {
      id: note.id,
      freeText: note.freeText,
      authorId: note.authorId,
      createdAt: note.createdAt,
    },
  };
}
