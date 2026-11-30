import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { CosignActionInput } from './cosign.schemas';

/**
 * Lists clinical notes awaiting co-signature by the logged-in consultant.
 */
export async function listCosignPendingNotes(
  hospitalId: string,
  consultantUserId: string,
) {
  return prisma.clinicalNote.findMany({
    where: {
      hospitalId,
      cosignerId: consultantUserId,
      status: 'cosign_pending',
    },
    orderBy: { cosignDueAt: 'asc' },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
        },
      },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          encounterType: true,
        },
      },
      author: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });
}

/**
 * Approves (co-signs) or returns a clinical note for correction.
 */
export async function actionCosignNote(
  hospitalId: string,
  noteId: string,
  consultantUserId: string,
  input: CosignActionInput,
) {
  const note = await prisma.clinicalNote.findFirst({
    where: {
      id: noteId,
      hospitalId,
      cosignerId: consultantUserId,
    },
  });

  if (!note) {
    throw new Error('Note not found or you are not the assigned co-signer');
  }

  if (note.status !== 'cosign_pending') {
    throw new Error(`Note cannot be co-signed; current status is ${note.status}`);
  }

  const now = new Date();
  const newStatus = input.action === 'cosign' ? 'cosigned' : 'returned';

  const updatedNote = await prisma.clinicalNote.update({
    where: { id: noteId },
    data: {
      status: newStatus,
      cosignedAt: input.action === 'cosign' ? now : null,
      cosignComment: input.comment ?? null,
    },
  });

  // Create in-app notification for the author
  await prisma.notification.create({
    data: {
      hospitalId,
      userId: note.authorId,
      type: input.action === 'cosign' ? 'note_cosigned' : 'note_returned',
      title: input.action === 'cosign' ? 'Clinical Note Co-Signed' : 'Clinical Note Returned',
      body:
        input.action === 'cosign'
          ? `Your ${note.noteType} note has been approved and co-signed.`
          : `Your ${note.noteType} note was returned for corrections: "${input.comment}".`,
      data: { noteId: note.id, status: newStatus },
    },
  });

  await audit({
    userId: consultantUserId,
    hospitalId,
    action: `notes.cosign_${input.action}`,
    module: 'notes',
    entityId: note.id,
    oldValues: { status: note.status },
    newValues: { status: newStatus, comment: input.comment },
  });

  return updatedNote;
}
