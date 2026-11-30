import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { LabTestMasterDataSchema, LabTestMasterData } from './testMaster.schemas';

/**
 * Normalizes input test master data handling both flat and nested payloads,
 * as well as camelCase / snake_case variations.
 */
export function normalizeTestMasterData(raw: any): LabTestMasterData {
  if (!raw || typeof raw !== 'object') {
    return LabTestMasterDataSchema.parse(raw);
  }
  const data = raw.data && typeof raw.data === 'object' ? { ...raw.data } : { ...raw };

  const normalized = {
    section: data.section,
    sample_type: data.sample_type ?? data.sampleType,
    container: data.container,
    volume_ml: data.volume_ml ?? data.volumeMl ?? 3.0,
    loinc_code: data.loinc_code ?? data.loincCode,
    parameters: Array.isArray(data.parameters)
      ? data.parameters.map((p: any) => ({
          code: p.code,
          name: p.name,
          loinc_code: p.loinc_code ?? p.loincCode,
          unit: p.unit,
          decimals: p.decimals ?? 2,
          result_type: p.result_type ?? p.resultType ?? 'number',
          choices: p.choices ?? [],
          critical_low: p.critical_low ?? p.criticalLow,
          critical_high: p.critical_high ?? p.criticalHigh,
          delta_percent: p.delta_percent ?? p.deltaPercent,
          calculated_formula: p.calculated_formula ?? p.calculatedFormula,
          ranges: Array.isArray(p.ranges)
            ? p.ranges.map((r: any) => ({
                gender: r.gender ?? 'all',
                age_from_days: r.age_from_days ?? r.ageFromDays ?? 0,
                age_to_days: r.age_to_days ?? r.ageToDays ?? 43800,
                pregnant: Boolean(r.pregnant),
                low: r.low,
                high: r.high,
                text: r.text,
              }))
            : [],
        }))
      : [],
    reflex_rules: Array.isArray(data.reflex_rules ?? data.reflexRules)
      ? (data.reflex_rules ?? data.reflexRules).map((rr: any) => ({
          parameter_code: rr.parameter_code ?? rr.parameterCode,
          condition: rr.condition,
          threshold: rr.threshold,
          reflex_test_code: rr.reflex_test_code ?? rr.reflexTestCode,
          reason: rr.reason,
        }))
      : [],
    panel_members: data.panel_members ?? data.panelMembers ?? [],
    method: data.method,
    analyser_codes: data.analyser_codes ?? data.analyserCodes ?? [],
    tat_minutes: data.tat_minutes ?? data.tatMinutes ?? { routine: 240, urgent: 60, stat: 30 },
    outsourced: Boolean(data.outsourced),
    partner_party_id: data.partner_party_id ?? data.partnerPartyId,
    restricted: Boolean(data.restricted),
    auto_release: Boolean(data.auto_release ?? data.autoRelease),
    standard_comments: data.standard_comments ?? data.standardComments ?? [],
    report_order: data.report_order ?? data.reportOrder ?? 10,
    fasting_required: Boolean(data.fasting_required ?? data.fastingRequired),
    version: data.version ?? 1,
  };

  return LabTestMasterDataSchema.parse(normalized);
}

/**
 * Lists test master definitions available to the hospital.
 * Prefers the hospital's customized copy (hospitalId set) over the global template (hospitalId = null).
 * Supports filtering by section and search query term.
 */
export async function listTestMaster(hospitalId: string, section?: string, query?: string) {
  const where: any = {
    masterType: 'lab_test',
    status: 'active',
    OR: [{ hospitalId }, { hospitalId: null }],
  };

  const items = await prisma.masterItem.findMany({
    where,
    orderBy: [{ code: 'asc' }],
  });

  // Ensure hospital-specific copies always take precedence over global template (hospitalId === null)
  items.sort((a, b) => {
    if (a.code !== b.code) return a.code.localeCompare(b.code);
    return (b.hospitalId ? 1 : 0) - (a.hospitalId ? 1 : 0);
  });

  // Deduplicate by code taking hospital-specific copy over global
  const seen = new Set<string>();
  const tests: any[] = [];
  const q = query ? query.toLowerCase().trim() : undefined;

  for (const item of items) {
    if (seen.has(item.code)) continue;
    seen.add(item.code);

    const data = item.data as any;
    if (section && data?.section !== section) continue;

    if (q) {
      const codeMatch = item.code.toLowerCase().includes(q);
      const nameMatch = item.name.toLowerCase().includes(q);
      if (!codeMatch && !nameMatch) continue;
    }

    tests.push({
      id: item.id,
      code: item.code,
      name: item.name,
      isHospitalCopy: Boolean(item.hospitalId),
      data,
      version: data?.version ?? 1,
    });
  }

  return tests;
}

/**
 * Gets a specific test definition by test code.
 */
export async function getTestByCode(hospitalId: string, code: string) {
  const normalizedCode = code.toUpperCase().trim();

  // Check hospital local copy first
  let item = await prisma.masterItem.findFirst({
    where: { masterType: 'lab_test', code: normalizedCode, hospitalId, status: 'active' },
  });

  // Fallback to global template
  if (!item) {
    item = await prisma.masterItem.findFirst({
      where: { masterType: 'lab_test', code: normalizedCode, hospitalId: null, status: 'active' },
    });
  }

  if (!item) {
    const error: any = new Error(`Lab test with code "${code}" not found`);
    error.status = 404;
    error.code = 'TEST_NOT_FOUND';
    throw error;
  }

  return {
    id: item.id,
    code: item.code,
    name: item.name,
    isHospitalCopy: Boolean(item.hospitalId),
    data: item.data as any,
    version: (item.data as any)?.version ?? 1,
  };
}

/**
 * Creates a brand new local laboratory test for the hospital.
 */
export async function createLocalTest(
  hospitalId: string,
  userId: string,
  input: { code: string; name?: string; data?: LabTestMasterData; [key: string]: any },
) {
  const validatedData = normalizeTestMasterData(input);
  const normalizedCode = input.code.toUpperCase().trim();
  const testName = (input.name || (input as any).testName || normalizedCode).trim();

  // Check uniqueness within hospital
  const existing = await prisma.masterItem.findFirst({
    where: { masterType: 'lab_test', code: normalizedCode, hospitalId },
  });

  if (existing) {
    const error: any = new Error(`Lab test with code "${input.code}" already exists in this hospital`);
    error.status = 409;
    error.code = 'TEST_ALREADY_EXISTS';
    throw error;
  }

  const created = await prisma.masterItem.create({
    data: {
      hospitalId,
      masterType: 'lab_test',
      code: normalizedCode,
      name: testName,
      data: validatedData as any,
      status: 'active',
      createdBy: userId,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.test_master.created',
    module: 'lab',
    entityId: created.id,
    newValues: { code: created.code, name: created.name },
  });

  return created;
}

/**
 * Updates or forks the hospital copy of a test, incrementing the version counter.
 */
export async function updateHospitalTest(
  hospitalId: string,
  userId: string,
  code: string,
  input: { name?: string; data?: LabTestMasterData; [key: string]: any },
) {
  const normalizedCode = code.toUpperCase().trim();
  const validatedData = normalizeTestMasterData(input);

  // Check if hospital already has a local copy
  const existingHospitalCopy = await prisma.masterItem.findFirst({
    where: { masterType: 'lab_test', code: normalizedCode, hospitalId },
  });

  if (existingHospitalCopy) {
    const currentVersion = ((existingHospitalCopy.data as any)?.version as number) ?? 1;
    validatedData.version = currentVersion + 1;

    const updated = await prisma.masterItem.update({
      where: { id: existingHospitalCopy.id },
      data: {
        name: input.name ? input.name.trim() : existingHospitalCopy.name,
        data: validatedData as any,
        status: 'active',
        updatedBy: userId,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'lab.test_master.updated',
      module: 'lab',
      entityId: updated.id,
      newValues: { code: updated.code, version: validatedData.version },
    });

    return updated;
  }

  // Otherwise, fork from global template
  const globalTemplate = await prisma.masterItem.findFirst({
    where: { masterType: 'lab_test', code: normalizedCode, hospitalId: null },
  });

  const baseName = input.name || globalTemplate?.name || normalizedCode;
  validatedData.version = 2; // Fork starts at version 2

  const forked = await prisma.masterItem.create({
    data: {
      hospitalId,
      masterType: 'lab_test',
      code: normalizedCode,
      name: baseName.trim(),
      data: validatedData as any,
      status: 'active',
      createdBy: userId,
      updatedBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.test_master.forked',
    module: 'lab',
    entityId: forked.id,
    newValues: { code: forked.code, version: validatedData.version },
  });

  return forked;
}

/**
 * Deactivates or removes a customized hospital test copy, reverting to the global template.
 */
export async function deleteHospitalTest(hospitalId: string, userId: string, code: string) {
  const normalizedCode = code.toUpperCase().trim();
  const existing = await prisma.masterItem.findFirst({
    where: { masterType: 'lab_test', code: normalizedCode, hospitalId },
  });

  if (!existing) {
    const error: any = new Error(`No hospital-specific customized copy found for test "${code}"`);
    error.status = 404;
    error.code = 'TEST_NOT_FOUND';
    throw error;
  }

  const deactivated = await prisma.masterItem.update({
    where: { id: existing.id },
    data: { status: 'inactive', updatedBy: userId },
  });

  await audit({
    userId,
    hospitalId,
    action: 'lab.test_master.deactivated',
    module: 'lab',
    entityId: deactivated.id,
    newValues: { code: deactivated.code, status: 'inactive' },
  });

  return { success: true, message: `Hospital customized test "${code}" reverted to global template` };
}
