import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { buildExcelBuffer, parseExcelBuffer } from '../../utils/excel';
import { parsePagination, paginatedResponse } from '../../utils/pagination';
import { DATA_SCHEMAS, TYPE_FILTERS, validateMasterType } from './masters.schemas';
import { MASTER_TYPES } from '../../config/constants';
import type { MasterItemInput, UpdateMasterItemInput, MasterFilterInput } from './masters.schemas';

const MASTER_COLUMNS: Record<string, Array<{ header: string; key: string; width?: number }>> = {
  diagnosis: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 40 },
    { header: 'Category', key: 'category', width: 20 },
    { header: 'Chapter', key: 'chapter', width: 20 },
  ],
  drug: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name (Generic)', key: 'name', width: 40 },
    { header: 'Brand Names', key: 'brand_names', width: 30 },
    { header: 'Strength', key: 'strength', width: 15 },
    { header: 'Composition Text', key: 'composition_text', width: 35 },
    { header: 'Dosage Form Code', key: 'dosage_form', width: 18 },
    { header: 'Route', key: 'route', width: 15 },
    { header: 'Schedule', key: 'schedule', width: 12 },
    { header: 'Manufacturer', key: 'manufacturer', width: 25 },
    { header: 'Pack Size', key: 'pack_size', width: 15 },
    { header: 'Is Cosmetic', key: 'is_cosmetic', width: 12 },
    { header: 'Prescription Required', key: 'prescription_required', width: 20 },
    { header: 'HSN Code', key: 'hsn_code', width: 15 },
    { header: 'GST %', key: 'gst_percent', width: 10 },
  ],
  lab_test: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 40 },
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Sample Type', key: 'sample_type', width: 20 },
    { header: 'Container', key: 'container', width: 15 },
    { header: 'Unit', key: 'unit', width: 10 },
    { header: 'Normal Range', key: 'normal_range_text', width: 25 },
    { header: 'Method', key: 'method', width: 20 },
  ],
  radiology: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 40 },
    { header: 'Modality', key: 'modality', width: 15 },
    { header: 'Body Part', key: 'body_part', width: 20 },
    { header: 'Contrast Required', key: 'contrast_required', width: 18 },
    { header: 'Preparation', key: 'preparation_instructions', width: 30 },
  ],
  speciality: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 40 },
    { header: 'Description', key: 'description', width: 50 },
  ],
  department: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 40 },
    { header: 'Type', key: 'type', width: 20 },
  ],
  procedure: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 40 },
    { header: 'Speciality', key: 'speciality', width: 20 },
    { header: 'Typical Duration (Mins)', key: 'typical_duration_minutes', width: 22 },
    { header: 'Anaesthesia Type', key: 'anaesthesia_type', width: 18 },
    { header: 'Is Surgery', key: 'is_surgery', width: 12 },
  ],
  dosage_form: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 25 },
    { header: 'Print Prefix', key: 'print_prefix', width: 15 },
    { header: 'Default Unit', key: 'default_unit', width: 15 },
  ],
  frequency: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 25 },
    { header: 'Times Per Week', key: 'times_per_week', width: 15 },
  ],
  bed_type: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 30 },
    { header: 'Is Critical Care', key: 'is_critical_care', width: 16 },
    { header: 'Default Nurse Ratio', key: 'default_nurse_ratio', width: 20 },
  ],
  inspection_checklist: [
    { header: 'Code', key: 'code', width: 20 },
    { header: 'Name', key: 'name', width: 40 },
    { header: 'Authority', key: 'authority', width: 25 },
    { header: 'Area', key: 'area', width: 25 },
    // One item per line (or separated by ";"): question | expected | weight
    { header: 'Items', key: 'items', width: 60 },
    { header: 'Pass Score', key: 'pass_score', width: 15 },
  ],
  expenditure_category: [
    { header: 'Code', key: 'code', width: 20 },
    { header: 'Name', key: 'name', width: 35 },
    { header: 'Approval Needed Above', key: 'approval_needed_above', width: 25 },
  ],
  drug_schedule: [
    { header: 'Code', key: 'code', width: 15 },
    { header: 'Name', key: 'name', width: 40 },
    { header: 'Prescription Required', key: 'prescription_required', width: 22 },
    { header: 'Register Required', key: 'register_required', width: 20 },
  ],
};

// Validates type-specific fields and keeps only the known ones (spec 8.1)
function parseTypeData(type: string, input: Record<string, unknown>): Record<string, unknown> {
  const schema = DATA_SCHEMAS[type];
  if (!schema) return {};
  const result = schema.safeParse(normaliseLegacyData(type, input));
  if (!result.success) {
    throw Object.assign(new Error('Invalid data for this master type'), {
      status: 400, code: 'VALIDATION_ERROR', details: result.error.flatten().fieldErrors,
    });
  }
  return Object.fromEntries(Object.entries(result.data).filter(([, v]) => v !== undefined && v !== ''));
}

// Earlier drug rows used `composition`; section 6 names it composition_text
function normaliseLegacyData(type: string, input: Record<string, unknown>): Record<string, unknown> {
  if (type !== 'drug' || !('composition' in input)) return input;
  const { composition, ...rest } = input;
  return { composition_text: rest.composition_text ?? composition, ...rest };
}

// Section 6: a drug's dosage_form must be an active dosage_form master code
async function activeDosageFormCodes(): Promise<Set<string>> {
  const rows = await prisma.masterItem.findMany({ where: { masterType: 'dosage_form', status: 'active' }, select: { code: true } });
  return new Set(rows.map((r) => r.code.toUpperCase()));
}

// V2: a drug's schedule (optional) must be an active drug_schedule master code; "none" means unscheduled.
// Until drug_schedule rows exist the schema's fixed list is the only check.
async function activeScheduleCodes(): Promise<Set<string> | null> {
  const rows = await prisma.masterItem.findMany({ where: { masterType: 'drug_schedule', status: 'active' }, select: { code: true } });
  return rows.length ? new Set(rows.map((r) => r.code.toUpperCase())) : null;
}

function scheduleError(schedules: Set<string> | null, schedule: unknown): string | null {
  if (!schedules || schedule === undefined || String(schedule).toLowerCase() === 'none') return null;
  return schedules.has(String(schedule).toUpperCase()) ? null : `schedule "${schedule}" is not an active drug_schedule master code`;
}

async function assertDrugSchedule(type: string, data: Record<string, unknown>) {
  if (type !== 'drug') return;
  const error = scheduleError(await activeScheduleCodes(), data.schedule);
  if (error) throw Object.assign(new Error(error), { status: 400, code: 'VALIDATION_ERROR' });
}

// Inspection checklist items in one Excel cell: "question | expected | weight" per line or ";",
// or a JSON array. Exported the same way so an export can be re-imported.
function parseChecklistItems(text: string): unknown {
  if (text.startsWith('[')) {
    try { return JSON.parse(text); } catch { return text; }
  }
  return text.split(/\r?\n|;/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const [question, expected, weight] = line.split('|').map((p) => p.trim());
    return { question, ...(expected && { expected }), ...(weight && { weight: Number(weight) }) };
  });
}

function formatChecklistItems(items: unknown): string {
  if (!Array.isArray(items)) return '';
  return items.map((i: { question?: string; expected?: string; weight?: number }) =>
    [i.question ?? '', i.expected ?? '', i.weight ?? ''].join(' | ').replace(/( \| )+$/, '')).join('\n');
}

async function assertDrugDosageForm(type: string, data: Record<string, unknown>) {
  if (type !== 'drug' || data.dosage_form === undefined) return;
  if (!(await activeDosageFormCodes()).has(String(data.dosage_form).toUpperCase())) {
    throw Object.assign(new Error(`dosage_form "${data.dosage_form}" is not an active dosage_form master code`), {
      status: 400, code: 'VALIDATION_ERROR', details: { dosage_form: ['Unknown dosage form code (see GET /masters/dosage_form)'] },
    });
  }
}

// Excel cells arrive as strings or numbers; turn them into the types the data schemas expect
function coerceImportValue(key: string, value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  const text = (typeof value === 'object' && value !== null && 'text' in value ? String((value as { text: unknown }).text) : String(value)).trim();
  if (text === '') return undefined;
  switch (key) {
    case 'brand_names': return text.split(/[,;]/).map((b) => b.trim()).filter(Boolean);
    case 'gst_percent':
    case 'pass_score':
    case 'approval_needed_above': return Number.isFinite(Number(text)) ? Number(text) : text;
    case 'schedule': return text.toLowerCase() === 'none' ? 'none' : text.toUpperCase();
    case 'items': return parseChecklistItems(text);
    case 'authority':
    case 'contrast_required':
    case 'type': return text.toLowerCase();
    case 'is_cosmetic':
    case 'prescription_required':
    case 'register_required':
    case 'is_surgery':
    case 'is_critical_care': {
      const t = text.toLowerCase();
      return ['yes', 'y', 'true', '1'].includes(t);
    }
    case 'modality': {
      const match = ['X-ray', 'CT', 'MRI', 'USG', 'Mammography'].find((m) => m.toLowerCase() === text.toLowerCase().replace(/^xray$/, 'x-ray'));
      return match ?? text;
    }
    default: return text;
  }
}

export async function listMasterItems(type: string, query: MasterFilterInput) {
  validateMasterType(type);
  const { skip, take, page, limit } = parsePagination(query);
  const where: Record<string, unknown> = { masterType: type };

  if (query.search) {
    where.OR = [
      { code: { contains: query.search, mode: 'insensitive' } },
      { name: { contains: query.search, mode: 'insensitive' } },
    ];
  }
  if (query.status) where.status = query.status;
  const raw = query as unknown as Record<string, unknown>;
  const dataFilters = (TYPE_FILTERS[type] ?? [])
    .filter((key) => typeof raw[key] === 'string' && raw[key] !== '')
    .map((key) => ({ data: { path: [key], equals: raw[key] as string } }));
  if (dataFilters.length) where.AND = dataFilters;

  const sortField = ['code', 'name', 'status', 'updatedAt', 'createdAt'].includes(query.sort ?? '') ? query.sort : 'name';
  const orderBy = { [sortField as string]: query.order ?? 'asc' };

  const [items, total] = await Promise.all([
    prisma.masterItem.findMany({ where, skip, take, orderBy }),
    prisma.masterItem.count({ where }),
  ]);

  return paginatedResponse(items, total, page, limit);
}

export async function getMasterItem(type: string, id: string) {
  validateMasterType(type);
  const item = await prisma.masterItem.findFirst({ where: { id, masterType: type } });
  if (!item) throw Object.assign(new Error('Item not found'), { status: 404, code: 'NOT_FOUND' });
  return item;
}

export async function createMasterItem(type: string, data: MasterItemInput, actorId: string) {
  validateMasterType(type);

  // Validate type-specific data
  const cleanData = parseTypeData(type, data.data ?? {});
  await assertDrugDosageForm(type, cleanData);
  await assertDrugSchedule(type, cleanData);

  const existing = await prisma.masterItem.findFirst({ where: { masterType: type, code: { equals: data.code, mode: 'insensitive' } } });
  if (existing) throw Object.assign(new Error('Code already exists for this type'), { status: 409, code: 'CONFLICT' });

  const item = await prisma.masterItem.create({
    data: {
      masterType: type,
      code: data.code,
      name: data.name,
      data: cleanData as object,
      status: data.status,
      createdBy: actorId,
      updatedBy: actorId,
    },
  });

  await audit({ userId: actorId, action: `master.${type}.create`, module: 'masters', entityId: item.id, newValues: { code: data.code, name: data.name } });
  return item;
}

export async function updateMasterItem(type: string, id: string, data: UpdateMasterItemInput, actorId: string) {
  validateMasterType(type);
  const item = await prisma.masterItem.findFirst({ where: { id, masterType: type } });
  if (!item) throw Object.assign(new Error('Item not found'), { status: 404, code: 'NOT_FOUND' });

  // Merge with the stored fields so a partial edit keeps the others
  const cleanData = data.data ? parseTypeData(type, { ...(item.data as Record<string, unknown>), ...data.data }) : undefined;
  if (cleanData && data.data && 'dosage_form' in data.data) await assertDrugDosageForm(type, cleanData);
  if (cleanData && data.data && 'schedule' in data.data) await assertDrugSchedule(type, cleanData);
  if (data.code && data.code !== item.code) {
    const taken = await prisma.masterItem.findFirst({ where: { masterType: type, code: { equals: data.code, mode: 'insensitive' }, id: { not: id } } });
    if (taken) throw Object.assign(new Error('Code already exists for this type'), { status: 409, code: 'CONFLICT' });
  }

  const updated = await prisma.masterItem.update({
    where: { id },
    data: {
      ...(data.code && { code: data.code }),
      ...(data.name && { name: data.name }),
      ...(cleanData && { data: cleanData as object }),
      ...(data.status && { status: data.status }),
      updatedBy: actorId,
    },
  });

  await audit({
    userId: actorId, action: `master.${type}.update`, module: 'masters', entityId: id,
    oldValues: { code: item.code, name: item.name, data: item.data as Record<string, unknown>, status: item.status },
    newValues: data as Record<string, unknown>,
  });
  return updated;
}

export async function updateMasterItemStatus(type: string, id: string, status: 'active' | 'inactive', actorId: string) {
  validateMasterType(type);
  const item = await prisma.masterItem.findFirst({ where: { id, masterType: type } });
  if (!item) throw Object.assign(new Error('Item not found'), { status: 404, code: 'NOT_FOUND' });

  await prisma.masterItem.update({ where: { id }, data: { status, updatedBy: actorId } });
  await audit({ userId: actorId, action: `master.${type}.${status}`, module: 'masters', entityId: id, oldValues: { status: item.status }, newValues: { status } });
}

export async function getImportTemplate(type: string): Promise<Buffer> {
  validateMasterType(type);
  const columns = MASTER_COLUMNS[type] ?? [{ header: 'Code', key: 'code' }, { header: 'Name', key: 'name' }];
  return buildExcelBuffer(`${type}_template`, columns, []);
}

export async function validateImport(
  type: string,
  fileBuffer: Buffer,
  _actorId: string,
): Promise<{ validRows: number; failedRows: number; errors: Array<{ row: number; error: string }>; tempData: Record<string, unknown>[] }> {
  validateMasterType(type);
  const rows = await parseExcelBuffer(fileBuffer);
  const dataSchema = DATA_SCHEMAS[type];
  const errors: Array<{ row: number; error: string }> = [];
  const valid: Record<string, unknown>[] = [];
  const seenCodes = new Map<string, number>();
  const dosageForms = type === 'drug' ? await activeDosageFormCodes() : null;
  const schedules = type === 'drug' ? await activeScheduleCodes() : null;

  // Template headers ("Name (Generic)", "GST %", …) → field keys, the same way parseExcelBuffer names them
  const columns = MASTER_COLUMNS[type] ?? [];
  const headerToKey = new Map(columns.map((c) => [c.header.toLowerCase().replace(/\s+/g, '_'), c.key]));

  rows.forEach((rawRow, idx) => {
    const rowNum = idx + 2; // +2 because row 1 is header
    const row: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) row[headerToKey.get(k) ?? k] = v;

    const code = coerceImportValue('code', row.code) as string | undefined;
    const name = coerceImportValue('name', row.name) as string | undefined;
    if (!code || !name) {
      errors.push({ row: rowNum, error: 'Code and Name are required' });
      return;
    }
    if (code.length > 30 || name.length > 250) {
      errors.push({ row: rowNum, error: 'Code max 30 characters, Name max 250' });
      return;
    }

    const dataObj: Record<string, unknown> = {};
    if (dataSchema) {
      for (const key of Object.keys(dataSchema.shape)) {
        const v = coerceImportValue(key, row[key]);
        if (v !== undefined) dataObj[key] = v;
      }
      const result = dataSchema.safeParse(dataObj);
      if (!result.success) {
        errors.push({ row: rowNum, error: result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
        return;
      }
      // Store the parsed values (yes/no as booleans, codes upper-cased …)
      for (const k of Object.keys(dataObj)) delete dataObj[k];
      Object.assign(dataObj, Object.fromEntries(Object.entries(result.data).filter(([, v]) => v !== undefined)));
      if (dosageForms && dataObj.dosage_form !== undefined && !dosageForms.has(String(dataObj.dosage_form))) {
        errors.push({ row: rowNum, error: `dosage_form: "${dataObj.dosage_form}" is not an active dosage_form master code` });
        return;
      }
      const schedErr = scheduleError(schedules, dataObj.schedule);
      if (schedErr) {
        errors.push({ row: rowNum, error: schedErr });
        return;
      }
    }

    if (seenCodes.has(code.toLowerCase())) {
      errors.push({ row: rowNum, error: `Duplicate code ${code} (also on row ${seenCodes.get(code.toLowerCase())})` });
      return;
    }
    seenCodes.set(code.toLowerCase(), rowNum);
    valid.push({ code, name, data: dataObj });
  });

  return { validRows: valid.length, failedRows: errors.length, errors, tempData: valid };
}

export async function confirmImport(
  type: string,
  validatedRows: Record<string, unknown>[],
  actorId: string,
): Promise<{ imported: number }> {
  validateMasterType(type);
  let imported = 0;

  for (const row of validatedRows) {
    const existing = await prisma.masterItem.findFirst({
      where: { masterType: type, code: String(row.code), hospitalId: null },
    });
    if (existing) {
      await prisma.masterItem.update({
        where: { id: existing.id },
        data: {
          name: String(row.name),
          data: (row.data ?? {}) as object,
          updatedBy: actorId,
        },
      });
    } else {
      await prisma.masterItem.create({
        data: {
          masterType: type,
          code: String(row.code),
          name: String(row.name),
          data: (row.data ?? {}) as object,
          status: 'active',
          createdBy: actorId,
          updatedBy: actorId,
        },
      });
    }
    imported++;
  }

  await audit({ userId: actorId, action: `master.${type}.import`, module: 'masters', newValues: { count: imported } });
  return { imported };
}

export async function exportMasterItems(type: string): Promise<Buffer> {
  validateMasterType(type);
  const items = await prisma.masterItem.findMany({ where: { masterType: type }, orderBy: { name: 'asc' } });
  const columns = MASTER_COLUMNS[type] ?? [{ header: 'Code', key: 'code' }, { header: 'Name', key: 'name' }];

  const rows = items.map((item) => {
    const data = (item.data ?? {}) as Record<string, unknown>;
    const flat = Object.fromEntries(Object.entries(data).map(([k, v]) => [k,
      k === 'items' ? formatChecklistItems(v) : Array.isArray(v) ? v.join(', ') : v]));
    return { code: item.code, name: item.name, ...flat, status: item.status };
  });

  // Same columns as the import template (plus status), so an export can be edited and re-imported
  return buildExcelBuffer(type, [...columns, { header: 'Status', key: 'status', width: 10 }], rows);
}

// ─── Dropdown Lookups ────────────────────────────────────────────────────────
export async function getLookups(typesParam?: string) {
  let types: string[];
  if (typesParam && typesParam.trim()) {
    types = typesParam.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  } else {
    types = [...MASTER_TYPES];
  }

  // Filter only valid master types
  types = types.filter((t) => (MASTER_TYPES as readonly string[]).includes(t));

  const items = await prisma.masterItem.findMany({
    where: {
      masterType: { in: types },
      status: 'active',
    },
    select: {
      id: true,
      masterType: true,
      code: true,
      name: true,
      data: true,
    },
    orderBy: [{ masterType: 'asc' }, { name: 'asc' }],
  });

  return items.map((item) => ({
    id: item.id,
    type: item.masterType,
    code: item.code,
    name: item.name,
    data: item.data,
  }));
}

