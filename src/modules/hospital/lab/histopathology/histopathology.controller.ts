import { Request, Response, NextFunction } from 'express';
import * as histoService from './histopathology.service';

export async function getHistoCases(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const status = req.query.status as string | undefined;
    const cases = await histoService.listHistoCases(hospitalId, status);
    res.json({ success: true, data: cases });
  } catch (error) {
    next(error);
  }
}

export async function getHistoCaseDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const details = await histoService.getHistoCaseDetails(hospitalId, id);
    res.json({ success: true, data: details });
  } catch (error) {
    next(error);
  }
}

export async function postHistoGross(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const grossDescription = req.body.grossDescription || req.body.description || req.body.gross;
    const numberOfBlocks = req.body.numberOfBlocks ?? req.body.blocksCount ?? req.body.blockCount;
    const { specimenDimensions, weightGrams } = req.body;

    if (!grossDescription || numberOfBlocks == null) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'grossDescription and numberOfBlocks are required',
      });
      return;
    }

    const report = await histoService.recordHistoGross(hospitalId, userId, orderId, {
      grossDescription,
      numberOfBlocks: Number(numberOfBlocks),
      specimenDimensions,
      weightGrams: weightGrams != null ? Number(weightGrams) : undefined,
    });
    res.json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
}

export async function postHistoBlocks(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    let blocks = req.body.blocks;

    if (!Array.isArray(blocks) && Array.isArray(req.body.blockLabels)) {
      blocks = req.body.blockLabels.map((lbl: string) => ({
        label: lbl,
        cassetteDetails: req.body.cassetteDetails,
      }));
    }

    if (!Array.isArray(blocks)) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'blocks or blockLabels array is required' });
      return;
    }

    const updated = await histoService.recordHistoBlocks(hospitalId, userId, orderId, blocks);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postHistoSlides(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    let slides = req.body.slides;

    if (!Array.isArray(slides) && req.body.blockId) {
      const count = Number(req.body.slideCount) || 1;
      slides = Array.from({ length: count }, (_, i) => ({
        blockId: req.body.blockId,
        slideLabel: `${req.body.blockId}-S${i + 1}`,
        stain: req.body.stainingMethod || req.body.stain || 'H&E',
      }));
    }

    if (!Array.isArray(slides)) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'slides array or blockId is required' });
      return;
    }

    const updated = await histoService.recordHistoSlides(hospitalId, userId, orderId, slides);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postHistoMicroscopy(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const microscopy = req.body.microscopy || req.body.findings || req.body.microscopicFindings || req.body.description || req.body.notes;

    if (!microscopy) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'microscopy text is required' });
      return;
    }

    const updated = await histoService.recordHistoMicroscopy(hospitalId, userId, orderId, microscopy);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postHistoDiagnosis(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const orderId = req.params.id as string;
    const diagnosis = req.body.diagnosis || req.body.impression || req.body.findings;
    const { icdO, synopticReport } = req.body;

    if (!diagnosis) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'diagnosis is required' });
      return;
    }

    const signed = await histoService.recordHistoDiagnosis(hospitalId, userId, orderId, {
      diagnosis,
      icdO,
      synopticReport,
    });
    res.json({ success: true, data: signed });
  } catch (error) {
    next(error);
  }
}

export async function getHistoBlocks(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const search = (req.query.search as string) || '';
    const blocks = await histoService.searchHistoBlocks(hospitalId, search);
    res.json({ success: true, data: blocks });
  } catch (error) {
    next(error);
  }
}

export async function postBlockRetrieval(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const reportId = req.params.id as string;
    const blockNo = req.body.blockNo || req.body.blockNumber;
    const requestedBy = req.body.requestedBy || req.body.doctorName || req.body.hospital;
    const reason = req.body.reason || req.body.purpose || req.body.notes;
    const { expectedReturnDate } = req.body;

    if (!blockNo || !requestedBy || !reason) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'blockNo, requestedBy, and reason are required',
      });
      return;
    }

    const updated = await histoService.recordBlockRetrieval(hospitalId, userId, reportId, {
      blockNo,
      requestedBy,
      reason,
      expectedReturnDate: expectedReturnDate ? new Date(expectedReturnDate) : undefined,
    });
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function postBlockReturn(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const reportId = req.params.id as string;
    const { blockNo, notes } = req.body;

    if (!blockNo) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'blockNo is required' });
      return;
    }

    const updated = await histoService.recordBlockReturn(hospitalId, userId, reportId, blockNo, notes);
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}

export async function patchBlockLocation(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.hospitalId!;
    const userId = (req.hospitalUser?.sub ?? req.user?.sub)!;
    const reportId = req.params.id as string;
    const { blockNo, cabinet, drawer, rack, slot } = req.body;

    if (!blockNo || !cabinet) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'blockNo and cabinet are required' });
      return;
    }

    const updated = await histoService.updateBlockArchivalLocation(hospitalId, userId, reportId, blockNo, {
      cabinet,
      drawer,
      rack,
      slot,
    });
    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
}
