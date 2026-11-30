import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { env } from '../../../../config/env';
import { PacsService } from './pacs.service';
import { PacsStudyReceivedSchema, PacsWorklistQuerySchema } from './pacs.schemas';

// Configure Multer for radiology uploads
const radiologyStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const uploadPath = path.join(env.UPLOAD_DIR, 'radiology');
    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }
    cb(null, uploadPath);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

export const radiologyUpload = multer({
  storage: radiologyStorage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB per file
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExts = ['.dcm', '.dicom', '.jpg', '.jpeg', '.png', '.pdf'];
    if (allowedExts.includes(ext) || file.mimetype.includes('image') || file.mimetype.includes('dicom') || file.mimetype.includes('pdf')) {
      cb(null, true);
    } else {
      cb(Object.assign(new Error(`File type ${ext} is not allowed for radiology uploads`), { status: 400, code: 'INVALID_FILE_TYPE' }));
    }
  },
});

/**
 * Middleware for PACS endpoints.
 * Authenticates the external PACS key without user login session.
 */
export async function requirePacsKey(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers['authorization'];
    const bearerKey = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const headerKey = (req.headers['x-pacs-key'] as string) || bearerKey || (req.query.key as string);
    const hospitalIdHint = (req.headers['x-hospital-id'] as string) || (req.query.hospital_id as string);
    const clientIp = req.ip || (req.headers['x-forwarded-for'] as string);

    if (!headerKey) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Missing PACS key in x-pacs-key header or Bearer authorization' },
      });
    }

    const verifiedHospitalId = await PacsService.authenticatePacs(headerKey, hospitalIdHint, clientIp);
    (req as any).hospitalId = verifiedHospitalId;
    next();
  } catch (err) {
    next(err);
  }
}

export class PacsController {
  /**
   * Modality worklist feed for PACS broker.
   */
  static async getWorklist(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const query = PacsWorklistQuerySchema.parse(req.query);

      const worklist = await PacsService.getModalityWorklist(hospitalId, query);
      res.json({ success: true, data: worklist });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PACS study arrival notification webhook.
   */
  static async handleStudyReceived(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const input = PacsStudyReceivedSchema.parse(req.body);

      const study = await PacsService.receiveStudyFromPacs(hospitalId, input);
      res.json({ success: true, data: study });
    } catch (err) {
      next(err);
    }
  }

  /**
   * Viewer link generator for clinical / doctor / radiologist portals.
   */
  static async getViewerLink(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);

      const linkInfo = await PacsService.generateViewerLink(hospitalId, studyId, userId);
      res.json({ success: true, data: linkInfo });
    } catch (err) {
      next(err);
    }
  }

  /**
   * Direct file upload for facilities without PACS.
   */
  static async uploadFiles(req: Request, res: Response, next: NextFunction) {
    try {
      const hospitalId = (req as any).hospitalId;
      const userId = (req as any).hospitalUser?.sub ?? (req as any).user?.sub ?? (req as any).user?.id ?? 'system';
      const studyId = String(req.params.id);
      const files = (req.files as Express.Multer.File[]) || (req.file ? [req.file] : []);

      if (files.length === 0) {
        return res.status(400).json({
          success: false,
          error: { code: 'NO_FILES', message: 'No files provided for upload' },
        });
      }

      const result = await PacsService.uploadStudyFiles(hospitalId, studyId, userId, files);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
}
