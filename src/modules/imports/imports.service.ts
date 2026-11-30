import fs from 'fs/promises';
import path from 'path';
import { env } from '../../config/env';
import { prisma } from '../../db/prisma';
import { resolveHospitalPackage } from '../../utils/packageEntitlements';
import { audit } from '../../utils/audit';
import { allocateNumber } from '../../utils/numbering';
import { buildExcelBuffer, parseExcelBuffer, ExcelColumn } from '../../utils/excel';
import { parsePagination, paginatedResponse } from '../../utils/pagination';
import { logger } from '../../utils/logger';
import type { CreateImportInput, ImportFilterInput } from './imports.schemas';
import { getRoleTree, rolesForModules } from '../role-templates/role-templates.service';
import { resolveUnlockedRoles } from '../../utils/moduleDependencies';

export const MAX_IMPORT_ROWS = 50_000;
const BATCH_SIZE = 500;

type Row = Record<string, unknown>;
type RowError = { row: number; field: string; error: string };

interface FieldRule {
  key: string;
  header: string;
  required?: boolean;
  kind?: 'text' | 'phone' | 'email' | 'number' | 'date' | 'gender' | 'enum';
  options?: readonly string[];
}

export const PRICE_TYPES = ['consultation_per_doctor', 'opd_service', 'bed_charge', 'icu_charge', 'surgery_fee',
  'anaesthesia_fee', 'ot_charge', 'package', 'lab_test', 'radiology'] as const;
export const TARIFFS = ['cash', 'corporate', 'insurance', 'aarogyasri'] as const;
export const PARTNER_TYPES = ['rmp', 'sarpanch', 'clinic', 'other'] as const;
// Council registration number and expiry are required for these roles (section 9)
const REGISTERED_ROLES = ['doctor', 'nurse', 'pharmacist'];

// Template columns and validation rules per import type (spec 10.3, section 9)
const IMPORT_FIELDS: Record<string, FieldRule[]> = {
  patients: [
    { key: 'name', header: 'Name', required: true },
    { key: 'gender', header: 'Gender', required: true, kind: 'gender' },
    { key: 'dob', header: 'DOB', kind: 'date' },
    { key: 'phone', header: 'Phone', required: true, kind: 'phone' },
    { key: 'email', header: 'Email', kind: 'email' },
    { key: 'address', header: 'Address' },
  ],
  staff: [
    { key: 'name', header: 'Name', required: true },
    { key: 'mobile', header: 'Mobile', required: true, kind: 'phone' },
    { key: 'email', header: 'Email', kind: 'email' },
    { key: 'role_code', header: 'Role Code', required: true },
    { key: 'sub_role_code', header: 'Sub Role Code' },
    { key: 'department', header: 'Department' },
    { key: 'designation', header: 'Designation' },
    { key: 'qualifications', header: 'Qualifications' },
    { key: 'council_reg_no', header: 'Council Registration No' },
    { key: 'council_reg_expiry', header: 'Council Registration Expiry', kind: 'date' },
    { key: 'joining_date', header: 'Joining Date', kind: 'date' },
  ],
  wards_beds: [
    { key: 'building', header: 'Building' },
    { key: 'floor', header: 'Floor' },
    { key: 'ward', header: 'Ward', required: true },
    { key: 'room', header: 'Room' },
    { key: 'bed_code', header: 'Bed Code', required: true },
    { key: 'bed_type_code', header: 'Bed Type Code', required: true },
    { key: 'gender', header: 'Gender', kind: 'enum', options: ['male', 'female', 'any'] },
    { key: 'features', header: 'Features' },
  ],
  price_list: [
    { key: 'price_type', header: 'Price Type', required: true, kind: 'enum', options: PRICE_TYPES },
    { key: 'item_code', header: 'Item Code', required: true },
    { key: 'doctor', header: 'Doctor' },
    { key: 'tariff', header: 'Tariff', required: true, kind: 'enum', options: TARIFFS },
    { key: 'amount', header: 'Amount', required: true, kind: 'number' },
  ],
  referral_partners: [
    { key: 'name', header: 'Name', required: true },
    { key: 'type', header: 'Type', required: true, kind: 'enum', options: PARTNER_TYPES },
    { key: 'village', header: 'Village' },
    { key: 'mobile', header: 'Mobile', required: true, kind: 'phone' },
    { key: 'referral_code', header: 'Referral Code', required: true },
  ],
  drug_stock: [
    { key: 'generic_composition', header: 'Generic Composition' },
    { key: 'brand', header: 'Brand' },
    { key: 'manufacturer', header: 'Manufacturer' },
    { key: 'dosage_form', header: 'Dosage Form' },
    { key: 'pack', header: 'Pack' },
    { key: 'batch', header: 'Batch' },
    { key: 'manufacturing_date', header: 'Manufacturing Date', kind: 'date' },
    { key: 'expiry_date', header: 'Expiry Date', required: true, kind: 'date' },
    { key: 'quantity', header: 'Quantity', required: true, kind: 'number' },
    { key: 'free_quantity', header: 'Free Quantity', kind: 'number' },
    { key: 'purchase_rate', header: 'Purchase Rate', kind: 'number' },
    { key: 'mrp', header: 'MRP', kind: 'number' },
    { key: 'selling_rate', header: 'Selling Rate', kind: 'number' },
    { key: 'hsn', header: 'HSN' },
    { key: 'gst_percent', header: 'GST Percent', kind: 'number' },
    { key: 'schedule', header: 'Schedule' },
    { key: 'supplier', header: 'Supplier' },
    { key: 'invoice_no', header: 'Invoice No' },
    { key: 'rack', header: 'Rack' },
    { key: 'store', header: 'Store', kind: 'enum', options: ['main', 'opd_counter', 'ward_store'] },
  ],
  inspections_history: [
    { key: 'authority', header: 'Authority', required: true },
    { key: 'date', header: 'Date', required: true, kind: 'date' },
    { key: 'area', header: 'Area', required: true },
    { key: 'score', header: 'Score', required: true, kind: 'number' },
    { key: 'result', header: 'Result', required: true },
    { key: 'findings', header: 'Findings' },
    { key: 'licence_certificate_no', header: 'Licence Certificate No' },
    { key: 'licence_certificate_expiry', header: 'Licence Certificate Expiry', kind: 'date' },
  ],
};

// Column sets that must each be unique within one file
const UNIQUE_KEYS: Record<string, string[][]> = {
  patients: [['phone', 'name']],
  staff: [['mobile']],
  price_list: [['price_type', 'item_code', 'doctor', 'tariff']],
  drug_stock: [['brand', 'batch']],
  wards_beds: [['ward', 'bed_code']],
  referral_partners: [['mobile'], ['referral_code']],
  inspections_history: [['authority', 'date', 'area']],
};

/**
 * Lookups for the section 9 cross-checks. Built per upload by buildValidationContext(); when
 * validateRows() is called without one only the per-field checks run.
 */
export interface ValidationContext {
  // root role code -> sub-role codes, for the roles available to the hospital
  availableRoles: Map<string, Set<string>>;
  // every hospital role code in the role templates (to tell "unknown" from "not available")
  knownRoles: Set<string>;
  bedTypeCodes: Set<string>;
  // doctors from this hospital's staff imports: mobile, email and name, lower-cased
  doctorRefs: Set<string>;
  // [V2] Package limits and user caps for staff import
  maxUsers?: number;
  unlimitedUsers?: boolean;
  roleUserCaps?: Record<string, number>;
  existingStaffCount?: number;
  currentRoleCountMap?: Map<string, number>;
}

const importDir = () => path.resolve(process.cwd(), env.UPLOAD_DIR, 'imports');
const validRowsFile = (id: string) => path.join(importDir(), `${id}.valid.json`);
const errorFile = (id: string) => path.join(importDir(), `${id}.errors.xlsx`);

function notFound(): Error {
  return Object.assign(new Error('Import not found'), { status: 404, code: 'NOT_FOUND' });
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const v = value as { text?: unknown; result?: unknown };
    if (v.text !== undefined) return String(v.text).trim();
    if (v.result !== undefined) return String(v.result).trim();
  }
  return String(value).trim();
}

function checkField(rule: FieldRule, raw: string): string | null {
  if (!raw) return rule.required ? 'Required' : null;
  switch (rule.kind) {
    case 'phone': return /^[6-9]\d{9}$/.test(raw) ? null : 'Must be a 10-digit mobile number';
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? null : 'Invalid email';
    case 'number': return Number.isFinite(Number(raw)) && Number(raw) >= 0 ? null : 'Must be a number ≥ 0';
    case 'date': return Number.isNaN(Date.parse(raw)) ? 'Invalid date (use YYYY-MM-DD)' : null;
    case 'gender': return ['male', 'female', 'other'].includes(raw.toLowerCase()) ? null : 'Must be Male, Female or Other';
    case 'enum': return rule.options!.includes(raw.toLowerCase()) ? null : `Must be one of: ${rule.options!.join(', ')}`;
    default: return null;
  }
}

// Section 9 checks that need more than one field, or the hospital's data
function crossCheck(importType: string, row: Row, rowNum: number, ctx?: ValidationContext): RowError[] {
  const errs: RowError[] = [];
  const err = (field: string, error: string) => errs.push({ row: rowNum, field, error });
  const v = (k: string) => (row[k] === null || row[k] === undefined ? '' : String(row[k]));

  if (importType === 'staff') {
    const role = v('role_code');
    if (REGISTERED_ROLES.includes(role)) {
      if (!v('council_reg_no')) err('Council Registration No', `Required for ${role}`);
      if (!v('council_reg_expiry')) err('Council Registration Expiry', `Required for ${role}`);
    }
    if (ctx) {
      const subRoles = ctx.availableRoles.get(role);
      if (!ctx.knownRoles.has(role)) err('Role Code', `Unknown role code "${role}" (see GET /role-templates)`);
      else if (!subRoles) err('Role Code', `Role "${role}" is not available: the hospital has not enabled its modules`);
      else if (v('sub_role_code') && !subRoles.has(v('sub_role_code'))) {
        err('Sub Role Code', `"${v('sub_role_code')}" is not a sub-role of ${role} available to this hospital`);
      }
    }
  }
  if (importType === 'wards_beds' && ctx && !ctx.bedTypeCodes.has(v('bed_type_code').toLowerCase())) {
    err('Bed Type Code', `Unknown bed type code "${v('bed_type_code')}" (see GET /masters/bed_type)`);
  }
  if (importType === 'price_list') {
    if (v('price_type') === 'consultation_per_doctor') {
      if (!v('doctor')) err('Doctor', 'Required for consultation_per_doctor');
      else if (ctx && !ctx.doctorRefs.has(v('doctor').toLowerCase())) {
        err('Doctor', `"${v('doctor')}" is not a doctor in this hospital's staff imports (match by mobile, email or name)`);
      }
    } else if (v('doctor')) {
      err('Doctor', 'Only used for consultation_per_doctor');
    }
  }
  if (importType === 'drug_stock') {
    if (v('expiry_date')) {
      const exp = Date.parse(v('expiry_date'));
      if (!Number.isNaN(exp)) {
        const expDate = new Date(exp);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (expDate < today) {
          err('Expiry Date', 'EXPIRED_STOCK_REJECTED');
        }
      }
    }
    if (v('schedule')) {
      const allowedSchedules = ['h', 'h1', 'x', 'g', 's', 'otc', 'none'];
      if (!allowedSchedules.includes(v('schedule').toLowerCase())) {
        err('Schedule', 'Must be one of: H, H1, X, G, S, OTC, none');
      }
    }
    if (v('gst_percent')) {
      const gst = Number(v('gst_percent'));
      if (Number.isNaN(gst) || gst < 0 || gst > 100) {
        err('GST Percent', 'Must be a percentage between 0 and 100');
      }
    }
  }
  if (importType === 'inspections_history') {
    if (v('score')) {
      const score = Number(v('score'));
      if (Number.isNaN(score) || score < 0 || score > 100) {
        err('Score', 'Score must be between 0 and 100');
      }
    }
  }
  return errs;
}

export function validateRows(importType: string, rows: Row[], ctx?: ValidationContext): { valid: Row[]; errors: RowError[] } {
  const rules = IMPORT_FIELDS[importType] ?? [];
  const uniqueSets = UNIQUE_KEYS[importType] ?? [];
  const seen = uniqueSets.map(() => new Map<string, number>());
  const valid: Row[] = [];
  const errors: RowError[] = [];

  let runningTotalUsers = ctx?.existingStaffCount ?? 0;
  const runningRoleCounts = new Map<string, number>(ctx?.currentRoleCountMap ?? new Map());

  rows.forEach((row, idx) => {
    const rowNum = idx + 2; // header is row 1
    const clean: Row = {};
    const rowErrors: RowError[] = [];

    for (const rule of rules) {
      let value = cellText(row[rule.key]);
      if (rule.kind === 'enum' || rule.key === 'role_code' || rule.key === 'sub_role_code') value = value.toLowerCase();
      const err = checkField(rule, value);
      if (err) rowErrors.push({ row: rowNum, field: rule.header, error: err });
      clean[rule.key] = value || null;
    }
    if (rowErrors.length === 0) rowErrors.push(...crossCheck(importType, clean, rowNum, ctx));

    // [V2] Staff user limit & role cap enforcement
    if (rowErrors.length === 0 && importType === 'staff' && ctx) {
      const roleCode = String(clean.role_code ?? '').toLowerCase();
      if (!ctx.unlimitedUsers && ctx.maxUsers !== undefined && runningTotalUsers + 1 > ctx.maxUsers) {
        rowErrors.push({ row: rowNum, field: 'Role Code', error: `STAFF_USER_LIMIT_EXCEEDED: the package allows ${ctx.maxUsers} users and ${runningTotalUsers} already exist or are earlier in this file` });
      } else if (ctx.roleUserCaps && ctx.roleUserCaps[roleCode] !== undefined) {
        const cap = ctx.roleUserCaps[roleCode];
        const currentCount = runningRoleCounts.get(roleCode) ?? 0;
        if (currentCount + 1 > cap) {
          rowErrors.push({ row: rowNum, field: 'Role Code', error: `ROLE_CAP_EXCEEDED: the package allows ${cap} ${roleCode} users and ${currentCount} already exist or are earlier in this file` });
        }
      }
    }

    if (rowErrors.length === 0) {
      uniqueSets.forEach((keys, i) => {
        const key = keys.map((k) => String(clean[k] ?? '').toLowerCase()).join('|');
        const firstRow = seen[i].get(key);
        if (firstRow) rowErrors.push({ row: rowNum, field: keys.join(' + '), error: `Duplicate of row ${firstRow}` });
      });
      if (rowErrors.length === 0) uniqueSets.forEach((keys, i) => seen[i].set(keys.map((k) => String(clean[k] ?? '').toLowerCase()).join('|'), rowNum));
    }

    if (rowErrors.length > 0) {
      errors.push(...rowErrors);
    } else {
      if (importType === 'staff' && ctx) {
        const roleCode = String(clean.role_code ?? '').toLowerCase();
        runningTotalUsers++;
        runningRoleCounts.set(roleCode, (runningRoleCounts.get(roleCode) ?? 0) + 1);
      }
      valid.push(clean);
    }
  });

  return { valid, errors };
}

export async function buildValidationContext(hospitalId: string, importType: string): Promise<ValidationContext> {
  const ctx: ValidationContext = { availableRoles: new Map(), knownRoles: new Set(), bedTypeCodes: new Set(), doctorRefs: new Set() };
  if (importType === 'staff') {
    const hospital = await prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: {
        enabledModules: true,
        limits: true,
        plan: { select: { maxUsers: true, maxBeds: true, maxBranches: true, storageGb: true, smsCredits: true, roleUserCaps: true, unlimitedUsers: true, accessFeatures: true } },
      },
    });
    for (const root of await getRoleTree()) ctx.knownRoles.add(root.roleCode);
    for (const root of await rolesForModules(hospital.enabledModules, resolveUnlockedRoles(hospital.enabledModules))) {
      ctx.availableRoles.set(root.roleCode, new Set(root.subRoles.map((s) => s.roleCode)));
    }

    // The hospital's own limits (per-hospital overrides included), as on the entitlements endpoint
    const pkg = resolveHospitalPackage(hospital.limits, hospital.plan);
    ctx.unlimitedUsers = pkg.unlimitedUsers;
    ctx.maxUsers = pkg.unlimitedUsers ? undefined : pkg.maxUsers;
    ctx.roleUserCaps = pkg.roleUserCaps;

    // Counted like the Usage tab: active platform users plus staff from earlier completed imports
    const [existingUsers, importedStaff] = await Promise.all([
      prisma.user.findMany({ where: { hospitalId, status: 'active' }, select: { role: true } }),
      readImportedRows(hospitalId, 'staff'),
    ]);
    ctx.currentRoleCountMap = new Map();
    for (const role of [...existingUsers.map((u) => u.role), ...importedStaff.map((r) => String(r.role_code ?? 'unknown'))]) {
      ctx.currentRoleCountMap.set(role, (ctx.currentRoleCountMap.get(role) ?? 0) + 1);
    }
    ctx.existingStaffCount = existingUsers.length + importedStaff.length;
  }
  if (importType === 'wards_beds') {
    const rows = await prisma.masterItem.findMany({ where: { masterType: 'bed_type', status: 'active' }, select: { code: true } });
    for (const r of rows) ctx.bedTypeCodes.add(r.code.toLowerCase());
  }
  if (importType === 'price_list') {
    const staffImports = await prisma.dataImport.findMany({
      where: { hospitalId, importType: 'staff', status: { in: ['validated', 'importing', 'completed'] } }, select: { id: true },
    });
    for (const imp of staffImports) {
      const rows = await fs.readFile(validRowsFile(imp.id), 'utf8').then((t) => JSON.parse(t) as Row[]).catch(() => [] as Row[]);
      for (const r of rows) {
        if (r.role_code !== 'doctor') continue;
        for (const k of ['mobile', 'email', 'name']) if (r[k]) ctx.doctorRefs.add(String(r[k]).toLowerCase());
      }
    }
  }
  return ctx;
}

// ─── List ─────────────────────────────────────────────────────────────────────
export async function listImports(query: ImportFilterInput) {
  const { skip, take, page, limit } = parsePagination(query as unknown as Record<string, unknown>);
  const where: Record<string, unknown> = {};
  if (query.hospitalId) where.hospitalId = query.hospitalId;
  if (query.importType) where.importType = query.importType;
  if (query.status) where.status = query.status;
  if (query.search) {
    where.OR = [
      { importNo: { contains: query.search, mode: 'insensitive' } },
      { fileName: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [imports, total] = await Promise.all([
    prisma.dataImport.findMany({
      where, skip, take, orderBy: { createdAt: 'desc' },
      include: { hospital: { select: { name: true, code: true } } },
    }),
    prisma.dataImport.count({ where }),
  ]);

  // "Uploaded by" column
  const uploaderIds = [...new Set(imports.map((i) => i.createdBy))];
  const uploaders = await prisma.user.findMany({ where: { id: { in: uploaderIds } }, select: { id: true, name: true } });
  const names = new Map(uploaders.map((u) => [u.id, u.name]));

  return paginatedResponse(
    imports.map((i) => ({ ...i, uploadedByName: names.get(i.createdBy) ?? null })),
    total, page, limit,
  );
}

// ─── Template ─────────────────────────────────────────────────────────────────
export async function getImportTemplate(type: string): Promise<Buffer> {
  const rules = IMPORT_FIELDS[type];
  if (!rules) throw Object.assign(new Error(`Unknown import type: ${type}`), { status: 400, code: 'INVALID_TYPE' });
  const columns: ExcelColumn[] = rules.map((r) => ({ header: r.header, key: r.key }));
  return buildExcelBuffer(`${type}_template`, columns, []);
}

// ─── Upload and validate ──────────────────────────────────────────────────────
export async function createImport(data: CreateImportInput, file: Express.Multer.File, actorId: string) {
  const hospital = await prisma.hospital.findUnique({ where: { id: data.hospitalId }, select: { id: true } });
  if (!hospital) throw Object.assign(new Error('Hospital not found'), { status: 404, code: 'NOT_FOUND' });

  const buffer = file.buffer ?? await fs.readFile(file.path);
  let rows: Row[];
  try {
    rows = await parseExcelBuffer(buffer);
  } catch {
    throw Object.assign(new Error('Could not read the Excel file'), { status: 400, code: 'INVALID_FILE' });
  }
  if (rows.length === 0) throw Object.assign(new Error('The file has no data rows'), { status: 400, code: 'EMPTY_FILE' });
  if (rows.length > MAX_IMPORT_ROWS) {
    throw Object.assign(new Error(`The file has ${rows.length} rows; the maximum is ${MAX_IMPORT_ROWS}`), { status: 400, code: 'TOO_MANY_ROWS' });
  }

  // Excel headers become lower_snake_case keys; map template headers to field keys
  const rules = IMPORT_FIELDS[data.importType] ?? [];
  const headerToKey = new Map(rules.map((r) => [r.header.toLowerCase().replace(/\s+/g, '_'), r.key]));
  if (data.importType === 'drug_stock') {
    headerToKey.set('drug_code', 'generic_composition');
    headerToKey.set('drug_name', 'brand');
    headerToKey.set('batch_no', 'batch');
    headerToKey.set('purchase_price', 'purchase_rate');
  }
  const normalised = rows.map((r) => {
    const out: Row = {};
    for (const [k, v] of Object.entries(r)) out[headerToKey.get(k) ?? k] = v;
    return out;
  });

  const { valid, errors } = validateRows(data.importType, normalised, await buildValidationContext(data.hospitalId, data.importType));
  const failedRowCount = new Set(errors.map((e) => e.row)).size;

  const dataImport = await prisma.$transaction(async (tx) => tx.dataImport.create({
    data: {
      importNo: await allocateNumber(tx, 'import'),
      hospitalId: data.hospitalId,
      importType: data.importType,
      fileName: file.originalname,
      fileUrl: `imports/${path.basename(file.path ?? file.originalname)}`,
      totalRows: rows.length,
      validRows: valid.length,
      failedRows: failedRowCount,
      status: 'validated',
      createdBy: actorId,
    },
  }));
  const importNo = dataImport.importNo;

  // Keep the valid rows for the confirm step, and an error file for download
  await fs.mkdir(importDir(), { recursive: true });
  await fs.writeFile(validRowsFile(dataImport.id), JSON.stringify(valid));
  let errorFileUrl: string | null = null;
  if (errors.length > 0) {
    const buf = await buildExcelBuffer('Errors', [
      { header: 'Row', key: 'row', width: 8 },
      { header: 'Field', key: 'field' },
      { header: 'Error', key: 'error', width: 50 },
    ], errors);
    await fs.writeFile(errorFile(dataImport.id), buf);
    errorFileUrl = `/api/v1/superadmin/imports/${dataImport.id}/errors`;
    await prisma.dataImport.update({ where: { id: dataImport.id }, data: { errorFileUrl } });
  }

  await audit({
    userId: actorId, hospitalId: data.hospitalId, action: 'import.upload', module: 'imports', entityId: dataImport.id,
    newValues: { importNo, type: data.importType, totalRows: rows.length, validRows: valid.length, failedRows: failedRowCount },
  });

  return {
    importId: dataImport.id,
    importNo,
    totalRows: rows.length,
    validRows: valid.length,
    failedRows: failedRowCount,
    errorFileUrl,
    errors: errors.slice(0, 100), // first 100 for the screen; full list in the error file
  };
}

// ─── Confirm (background batch insert) ────────────────────────────────────────
export async function confirmImport(id: string, actorId: string) {
  const imp = await prisma.dataImport.findUnique({ where: { id } });
  if (!imp) throw notFound();
  if (imp.status !== 'validated') throw Object.assign(new Error('Only validated imports can be confirmed'), { status: 409, code: 'INVALID_STATUS' });
  if (imp.validRows === 0) throw Object.assign(new Error('There are no valid rows to import'), { status: 400, code: 'NO_VALID_ROWS' });

  // Atomic status change so a double click cannot start two runs
  const claimed = await prisma.dataImport.updateMany({ where: { id, status: 'validated' }, data: { status: 'importing' } });
  if (claimed.count === 0) throw Object.assign(new Error('Import already started'), { status: 409, code: 'INVALID_STATUS' });

  await audit({ userId: actorId, hospitalId: imp.hospitalId, action: 'import.confirm', module: 'imports', entityId: id });

  setImmediate(() => {
    void runImport(id, imp.hospitalId);
  });
  return { message: 'Import started', importId: id };
}

/**
 * Inserts the valid rows in batches. The hospital-side tables (patients, staff, price
 * list, stock) belong to the hospital backend, not this database (spec 14 allows only 11
 * tables), so each batch is handed to deliverBatch(); see docs/ASSUMPTIONS.md.
 */
async function runImport(id: string, hospitalId: string): Promise<void> {
  try {
    const rows = JSON.parse(await fs.readFile(validRowsFile(id), 'utf8')) as Row[];
    let imported = 0;
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);
      await deliverBatch(hospitalId, batch);
      imported += batch.length;
      await prisma.dataImport.update({ where: { id }, data: { importedRows: imported } });
    }
    await prisma.dataImport.update({ where: { id }, data: { status: 'completed', completedAt: new Date() } });
    await audit({ hospitalId, action: 'import.completed', module: 'imports', entityId: id, newValues: { importedRows: imported } });
  } catch (err) {
    logger.error({ err, importId: id }, 'Data import failed');
    await prisma.dataImport.update({ where: { id }, data: { status: 'failed', completedAt: new Date() } }).catch(() => undefined);
    await audit({ hospitalId, action: 'import.failed', module: 'imports', entityId: id });
  }
}

// Hand-off point to the hospital backend's tables
async function deliverBatch(hospitalId: string, batch: Row[]): Promise<void> {
  logger.info({ hospitalId, rows: batch.length }, 'Import batch delivered');
}

// ─── Cancel ───────────────────────────────────────────────────────────────────
export async function cancelImport(id: string, actorId: string) {
  const imp = await prisma.dataImport.findUnique({ where: { id } });
  if (!imp) throw notFound();
  if (!['uploaded', 'validated'].includes(imp.status)) {
    throw Object.assign(new Error('Only imports that have not started can be cancelled'), { status: 409, code: 'INVALID_STATUS' });
  }
  await prisma.dataImport.update({ where: { id }, data: { status: 'cancelled' } });
  await fs.rm(validRowsFile(id), { force: true });
  await audit({ userId: actorId, hospitalId: imp.hospitalId, action: 'import.cancel', module: 'imports', entityId: id });
}

// ─── Error file ───────────────────────────────────────────────────────────────
export async function getImportErrors(id: string): Promise<Buffer> {
  const imp = await prisma.dataImport.findUnique({ where: { id } });
  if (!imp) throw notFound();
  try {
    return await fs.readFile(errorFile(id));
  } catch {
    // No errors were found for this import
    return buildExcelBuffer('Errors', [{ header: 'Row', key: 'row' }, { header: 'Field', key: 'field' }, { header: 'Error', key: 'error' }], []);
  }
}

// Rows of a hospital's completed imports of one type (hospital Usage tab and onboarding checklist).
// The valid-rows file is kept after an import completes.
export async function readImportedRows(hospitalId: string, importType: string): Promise<Row[]> {
  const imports = await prisma.dataImport.findMany({
    where: { hospitalId, importType, status: 'completed' }, select: { id: true }, orderBy: { createdAt: 'asc' },
  });
  const all: Row[] = [];
  for (const imp of imports) {
    const rows = await fs.readFile(validRowsFile(imp.id), 'utf8').then((t) => JSON.parse(t) as Row[]).catch(() => [] as Row[]);
    all.push(...rows);
  }
  return all;
}
