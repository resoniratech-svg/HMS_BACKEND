import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { env } from '../config/env';
import { Request } from 'express';

function diskStorage(subdir: string) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, path.join(env.UPLOAD_DIR, subdir));
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname);
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });
}

// Spec 15.4: a file must have an allowed MIME type AND a matching extension
function fileFilter(allowed: Record<string, string[]>) {
  return (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const exts = allowed[file.mimetype];
    if (exts && exts.includes(ext)) {
      cb(null, true);
    } else {
      cb(Object.assign(new Error(`File type not allowed: ${ext || 'no extension'} (${file.mimetype})`), { status: 400, code: 'INVALID_FILE_TYPE' }));
    }
  };
}

const IMAGES: Record<string, string[]> = { 'image/png': ['.png'], 'image/jpeg': ['.jpg', '.jpeg'] };
const XLSX: Record<string, string[]> = {
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  // Some browsers send xlsx as a generic binary
  'application/octet-stream': ['.xlsx'],
};
const ATTACHMENTS: Record<string, string[]> = {
  ...IMAGES,
  ...XLSX,
  'application/pdf': ['.pdf'],
  'text/plain': ['.txt'],
};

export const logoUpload = multer({
  storage: diskStorage('logos'),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
  fileFilter: fileFilter(IMAGES),
});

export const excelUpload = multer({
  storage: diskStorage('imports'),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: fileFilter(XLSX),
});

export const ticketAttachmentUpload = multer({
  storage: diskStorage('tickets'),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 }, // 5 MB each, max 5 files
  fileFilter: fileFilter(ATTACHMENTS),
});

// Nurse wound / pressure-sore photos: clinical images, kept out of the public static routes
export const nursePhotoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = path.resolve(process.cwd(), env.UPLOAD_DIR, 'nurse-photos');
      fs.mkdir(dir, { recursive: true }, (err) => cb(err ?? null, dir));
    },
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }, // 5 MB
  fileFilter: fileFilter(IMAGES),
});

// Masters import: validated in memory, never written to disk
export const excelMemoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: fileFilter(XLSX),
});

// Marketing visit & camp photos
export const marketingPhotoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = path.resolve(process.cwd(), env.UPLOAD_DIR, 'marketing');
      fs.mkdir(dir, { recursive: true }, (err) => cb(err ?? null, dir));
    },
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 }, // 5 MB per file, max 5 files
  fileFilter: fileFilter(IMAGES),
});
