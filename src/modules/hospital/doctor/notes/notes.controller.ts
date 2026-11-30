import { Request, Response, NextFunction } from 'express';
import * as service from './notes.service';
import { generateClinicalNotePdf } from './notes.pdf';

export async function postCreateNote(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const userRole = (req.hospitalUser as any)?.roleCode || (req.user as any)?.role || 'doctor';

    const note = await service.createDraftNote(hospitalId, userId, userRole, req.body);
    if (req.body.status === 'signed') {
      const signed = await service.signNote(hospitalId, note.id, userId, {
        cosignRequired: req.body.cosignRequired ?? false,
        cosignerId: req.body.cosignerId,
      });
      res.status(201).json({ success: true, data: signed });
      return;
    }
    res.status(201).json({ success: true, data: note });
  } catch (err) {
    next(err);
  }
}

export async function putUpdateNote(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const noteId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const updated = await service.updateDraftNote(hospitalId, noteId, userId, req.body);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    if (err.message === 'NOTE_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Note not found' });
      return;
    }
    if (err.message === 'NOTE_ALREADY_SIGNED') {
      res.status(400).json({ success: false, code: 'NOTE_ALREADY_SIGNED', message: 'Signed clinical notes are immutable and cannot be updated. Use amendment instead.' });
      return;
    }
    next(err);
  }
}

export async function postSignNote(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const noteId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const signed = await service.signNote(hospitalId, noteId, userId, req.body);
    res.json({ success: true, data: signed });
  } catch (err: any) {
    if (err.message === 'NOTE_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Note not found' });
      return;
    }
    if (err.message === 'NOTE_ALREADY_SIGNED') {
      res.status(400).json({ success: false, code: 'NOTE_ALREADY_SIGNED', message: 'Note is already signed' });
      return;
    }
    next(err);
  }
}

export async function postAmendNote(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const userRole = (req.hospitalUser as any)?.roleCode || (req.user as any)?.role || 'doctor';
    const noteId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const amended = await service.amendNote(hospitalId, noteId, userId, userRole, req.body);
    res.status(201).json({ success: true, data: amended });
  } catch (err: any) {
    if (err.message === 'NOTE_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Original note not found' });
      return;
    }
    if (err.message === 'CANNOT_AMEND_DRAFT') {
      res.status(400).json({ success: false, code: 'INVALID_STATUS', message: 'Draft notes cannot be amended; edit the draft directly' });
      return;
    }
    next(err);
  }
}

export async function postCosignNote(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const noteId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const result = await service.cosignNote(hospitalId, noteId, userId, req.body);
    res.json({ success: true, data: result });
  } catch (err: any) {
    if (err.message === 'NOTE_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Note not found' });
      return;
    }
    if (err.message === 'NOTE_NOT_PENDING_COSIGN') {
      res.status(400).json({ success: false, code: 'INVALID_STATUS', message: 'Note is not pending co-signature' });
      return;
    }
    next(err);
  }
}

export async function getNoteById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const noteId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const note = await service.getNote(hospitalId, noteId);
    res.json({ success: true, data: note });
  } catch (err: any) {
    if (err.message === 'NOTE_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Note not found' });
      return;
    }
    next(err);
  }
}

export async function getEncounterNotes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { noteType, status, authorId } = req.query;

    const notes = await service.listEncounterNotes(hospitalId, encounterId, {
      noteType: typeof noteType === 'string' ? noteType : undefined,
      status: typeof status === 'string' ? status : undefined,
      authorId: typeof authorId === 'string' ? authorId : undefined,
    });
    res.json({ success: true, data: notes });
  } catch (err) {
    next(err);
  }
}

export async function getPendingCosigns(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;

    const notes = await service.listPendingCosigns(hospitalId, userId);
    res.json({ success: true, data: notes });
  } catch (err) {
    next(err);
  }
}

export async function getNotePdf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const noteId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const pdfBuffer = await generateClinicalNotePdf(hospitalId, noteId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="ClinicalNote-${noteId.slice(0, 8)}.pdf"`);
    res.send(pdfBuffer);
  } catch (err: any) {
    if (err.message === 'NOTE_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Note not found' });
      return;
    }
    next(err);
  }
}

export async function postSaveTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;

    const template = await service.saveNoteTemplate(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: template });
  } catch (err) {
    next(err);
  }
}

export async function getTemplates(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const noteType = req.query.noteType as string | undefined;

    const templates = await service.listNoteTemplates(hospitalId, userId, noteType);
    res.json({ success: true, data: templates });
  } catch (err) {
    next(err);
  }
}

export async function deleteTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const userId = req.hospitalUser?.sub ?? req.user?.sub!;
    const templateId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const result = await service.deleteNoteTemplate(hospitalId, templateId, userId);
    res.json({ success: true, data: result });
  } catch (err: any) {
    if (err.message === 'TEMPLATE_NOT_FOUND') {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'Template not found' });
      return;
    }
    next(err);
  }
}
