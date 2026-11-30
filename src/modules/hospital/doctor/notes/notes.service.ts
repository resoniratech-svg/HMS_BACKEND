import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import {
  CreateNoteInput,
  UpdateNoteInput,
  SignNoteInput,
  AmendNoteInput,
  CosignNoteInput,
  SaveNoteTemplateInput,
} from './notes.schemas';

export async function createDraftNote(
  hospitalId: string,
  userId: string,
  userRole: string,
  input: CreateNoteInput,
) {
  let patientId = input.patientId;

  if (!patientId) {
    const enc = await prisma.encounter.findFirst({
      where: { id: input.encounterId, hospitalId },
      select: { patientId: true },
    });
    if (!enc) {
      throw new Error('ENCOUNTER_NOT_FOUND');
    }
    patientId = enc.patientId;
  }

  const note = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId,
      encounterId: input.encounterId,
      noteType: input.noteType,
      content: input.content as any,
      freeText: input.freeText ?? null,
      authorId: userId,
      authorRole: userRole,
      appliesAt: input.appliesAt ? new Date(input.appliesAt) : new Date(),
      lateEntry: input.lateEntry ?? false,
      status: 'draft',
      cosignRequired: input.cosignRequired ?? false,
      cosignerId: input.cosignerId ?? null,
      parentNoteId: input.parentNoteId ?? null,
      surgeryId: input.surgeryId ?? null,
      restricted: input.restricted ?? false,
      attachments: (input.attachments as any) || [],
    },
    include: {
      author: { select: { id: true, name: true } },
    },
  });

  return note;
}

export async function updateDraftNote(
  hospitalId: string,
  noteId: string,
  userId: string,
  input: UpdateNoteInput,
) {
  const existing = await prisma.clinicalNote.findFirst({
    where: { id: noteId, hospitalId },
  });

  if (!existing) {
    throw new Error('NOTE_NOT_FOUND');
  }

  if (existing.status !== 'draft' && existing.status !== 'returned') {
    throw new Error('NOTE_ALREADY_SIGNED');
  }

  const updated = await prisma.clinicalNote.update({
    where: { id: noteId },
    data: {
      ...(input.content !== undefined ? { content: input.content as any } : {}),
      ...(input.freeText !== undefined ? { freeText: input.freeText } : {}),
      ...(input.appliesAt ? { appliesAt: new Date(input.appliesAt) } : {}),
      ...(input.lateEntry !== undefined ? { lateEntry: input.lateEntry } : {}),
      ...(input.cosignRequired !== undefined ? { cosignRequired: input.cosignRequired } : {}),
      ...(input.cosignerId !== undefined ? { cosignerId: input.cosignerId } : {}),
      ...(input.attachments !== undefined ? { attachments: input.attachments as any } : {}),
    },
    include: {
      author: { select: { id: true, name: true } },
    },
  });

  return updated;
}

export async function signNote(
  hospitalId: string,
  noteId: string,
  userId: string,
  input: SignNoteInput,
) {
  const existing = await prisma.clinicalNote.findFirst({
    where: { id: noteId, hospitalId },
  });

  if (!existing) {
    throw new Error('NOTE_NOT_FOUND');
  }

  if (existing.status !== 'draft' && existing.status !== 'returned') {
    throw new Error('NOTE_ALREADY_SIGNED');
  }

  const now = new Date();
  const cosignReq = input.cosignRequired !== undefined ? input.cosignRequired : existing.cosignRequired;
  const cosigner = input.cosignerId !== undefined ? input.cosignerId : existing.cosignerId;

  if (cosignReq && cosigner) {
    // Senior co-sign required: moves to cosign_pending
    const cosignDueAt = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24 hours

    const updated = await prisma.clinicalNote.update({
      where: { id: noteId },
      data: {
        status: 'cosign_pending',
        signedAt: now,
        cosignRequired: true,
        cosignerId: cosigner,
        cosignDueAt,
      },
      include: {
        author: { select: { id: true, name: true } },
        cosigner: { select: { id: true, name: true } },
      },
    });

    // Create alert for the senior cosigner
    await prisma.alert.create({
      data: {
        hospitalId,
        patientId: existing.patientId,
        encounterId: existing.encounterId,
        alertType: 'cosign_pending',
        level: 1,
        message: `Co-signature requested by ${updated.author.name} for ${updated.noteType.replace(/_/g, ' ')} note`,
        sourceType: 'clinical_note',
        sourceId: noteId,
        toUserId: cosigner,
        toRoleCode: 'senior_consultant',
        ackDueAt: cosignDueAt,
        status: 'open',
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'clinical_note.cosign_requested',
      module: 'clinical',
      entityId: noteId,
      newValues: { status: 'cosign_pending', cosignerId: cosigner },
    });

    return updated;
  }

  // Direct sign without co-signature requirement
  const updated = await prisma.clinicalNote.update({
    where: { id: noteId },
    data: {
      status: 'signed',
      signedAt: now,
    },
    include: {
      author: { select: { id: true, name: true } },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'clinical_note.signed',
    module: 'clinical',
    entityId: noteId,
    newValues: { status: 'signed', signedAt: now },
  });

  return updated;
}

export async function amendNote(
  hospitalId: string,
  noteId: string,
  userId: string,
  userRole: string,
  input: AmendNoteInput,
) {
  const original = await prisma.clinicalNote.findFirst({
    where: { id: noteId, hospitalId },
  });

  if (!original) {
    throw new Error('NOTE_NOT_FOUND');
  }

  if (original.status === 'draft') {
    throw new Error('CANNOT_AMEND_DRAFT');
  }

  const now = new Date();

  // Create a brand NEW note with status 'amended' referencing previous_version_id
  const amendedNote = await prisma.clinicalNote.create({
    data: {
      hospitalId,
      patientId: original.patientId,
      encounterId: original.encounterId,
      noteType: original.noteType,
      content: input.content as any,
      freeText: input.freeText ?? original.freeText,
      authorId: userId,
      authorRole: userRole,
      writtenAt: now,
      appliesAt: original.appliesAt,
      lateEntry: true,
      status: 'amended',
      signedAt: now,
      previousVersionId: original.id,
      amendReason: input.amendReason,
      parentNoteId: original.parentNoteId,
      surgeryId: original.surgeryId,
      restricted: original.restricted,
    },
    include: {
      author: { select: { id: true, name: true } },
      previousVersion: { select: { id: true, status: true, writtenAt: true } },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'clinical_note.amended',
    module: 'clinical',
    entityId: amendedNote.id,
    newValues: { previousVersionId: original.id, amendReason: input.amendReason },
  });

  return amendedNote;
}

export async function cosignNote(
  hospitalId: string,
  noteId: string,
  userId: string,
  input: CosignNoteInput,
) {
  const note = await prisma.clinicalNote.findFirst({
    where: { id: noteId, hospitalId },
    include: { author: { select: { id: true, name: true } } },
  });

  if (!note) {
    throw new Error('NOTE_NOT_FOUND');
  }

  if (note.status !== 'cosign_pending') {
    throw new Error('NOTE_NOT_PENDING_COSIGN');
  }

  const now = new Date();

  if (input.action === 'cosign') {
    const updated = await prisma.clinicalNote.update({
      where: { id: noteId },
      data: {
        status: 'cosigned',
        cosignedAt: now,
        cosignComment: input.comment ?? null,
      },
      include: {
        author: { select: { id: true, name: true } },
        cosigner: { select: { id: true, name: true } },
      },
    });

    // Close corresponding open alert if any
    await prisma.alert.updateMany({
      where: { hospitalId, sourceType: 'clinical_note', sourceId: noteId, status: 'open' },
      data: { status: 'acknowledged', acknowledgedBy: userId, acknowledgedAt: now },
    });

    await audit({
      userId,
      hospitalId,
      action: 'clinical_note.cosigned',
      module: 'clinical',
      entityId: noteId,
      newValues: { status: 'cosigned', cosignedAt: now, comment: input.comment },
    });

    return updated;
  }

  // Action: 'return' (returns note back to author for corrections)
  const updated = await prisma.clinicalNote.update({
    where: { id: noteId },
    data: {
      status: 'returned',
      cosignComment: input.comment ?? null,
    },
    include: {
      author: { select: { id: true, name: true } },
    },
  });

  // Notify author of returned note
  await prisma.notification.create({
    data: {
      hospitalId,
      userId: note.authorId,
      type: 'note_returned',
      title: 'Clinical Note Returned for Corrections',
      body: `Your ${note.noteType.replace(/_/g, ' ')} note was returned with comment: "${input.comment || 'Please revise'}"`,
      data: { noteId },
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'clinical_note.returned',
    module: 'clinical',
    entityId: noteId,
    newValues: { status: 'returned', comment: input.comment },
  });

  return updated;
}

export async function getNote(hospitalId: string, noteId: string) {
  const note = await prisma.clinicalNote.findFirst({
    where: { id: noteId, hospitalId },
    include: {
      author: { select: { id: true, name: true, profile: true } },
      cosigner: { select: { id: true, name: true, profile: true } },
      previousVersion: true,
      amendedVersions: { orderBy: { createdAt: 'desc' } },
      parentNote: { select: { id: true, noteType: true, writtenAt: true } },
      childNotes: { select: { id: true, noteType: true, writtenAt: true, status: true } },
    },
  });

  if (!note) {
    throw new Error('NOTE_NOT_FOUND');
  }

  return note;
}

export async function listEncounterNotes(
  hospitalId: string,
  encounterId: string,
  filters: { noteType?: string; status?: string; authorId?: string },
) {
  const where: any = { hospitalId, encounterId };
  if (filters.noteType) where.noteType = filters.noteType;
  if (filters.status) where.status = filters.status;
  if (filters.authorId) where.authorId = filters.authorId;

  return prisma.clinicalNote.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      author: { select: { id: true, name: true } },
      cosigner: { select: { id: true, name: true } },
    },
  });
}

export async function listPendingCosigns(hospitalId: string, userId: string) {
  return prisma.clinicalNote.findMany({
    where: {
      hospitalId,
      cosignerId: userId,
      status: 'cosign_pending',
    },
    orderBy: { cosignDueAt: 'asc' },
    include: {
      author: { select: { id: true, name: true } },
      patient: { select: { id: true, patientNo: true, fullName: true } },
      encounter: { select: { id: true, encounterNo: true, encounterType: true } },
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// NOTE TEMPLATES (FAVOURITES)
// ─────────────────────────────────────────────────────────────────────────────

export async function saveNoteTemplate(
  hospitalId: string,
  userId: string,
  input: SaveNoteTemplateInput,
) {
  const template = await prisma.favourite.create({
    data: {
      hospitalId,
      ownerUserId: userId,
      kind: 'note_template',
      name: input.name,
      content: {
        noteType: input.noteType,
        sections: input.content,
      } as any,
      shared: input.shared ?? false,
    },
  });

  return template;
}

export async function listNoteTemplates(
  hospitalId: string,
  userId: string,
  noteType?: string,
) {
  const favourites = await prisma.favourite.findMany({
    where: {
      hospitalId,
      kind: 'note_template',
      OR: [{ ownerUserId: userId }, { shared: true }],
    },
    orderBy: { name: 'asc' },
  });

  if (!noteType) return favourites;

  return favourites.filter((f) => (f.content as any)?.noteType === noteType);
}

export async function deleteNoteTemplate(hospitalId: string, templateId: string, userId: string) {
  const existing = await prisma.favourite.findFirst({
    where: { id: templateId, hospitalId, kind: 'note_template', ownerUserId: userId },
  });

  if (!existing) {
    throw new Error('TEMPLATE_NOT_FOUND');
  }

  await prisma.favourite.delete({ where: { id: templateId } });
  return { success: true, message: 'Template deleted' };
}
