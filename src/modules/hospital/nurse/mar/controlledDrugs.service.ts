import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { toDateOnly } from '../../../../utils/dates';
import { verifyAndConsumeSecondPersonToken } from '../common/secondPersonToken';
import { createNotification } from '../../notifications/notifications.service';
import { getEscalationSettings } from '../../clinical/escalation/escalation.service';
import { ControlledDrugCountInput, ControlledDrugCloseInput, ControlledDrugEntryInput } from './mar.schemas';

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Db = typeof prisma | Tx;
type Decimal = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

type RegisterRow = {
  openingBalance: Decimal;
  received: Decimal;
  given: Decimal;
  wasted: Decimal;
  returned: Decimal;
  closingBalance: Decimal | null;
  countedBalance: Decimal | null;
};

/** opening + received − given − wasted − returned (exact decimal arithmetic) */
export function expectedClosing(reg: RegisterRow): Decimal {
  return D(reg.openingBalance).plus(D(reg.received)).minus(D(reg.given)).minus(D(reg.wasted)).minus(D(reg.returned));
}

/** What the next shift opens with: the physical count when one was made, else the expected closing */
function carryForward(reg: RegisterRow): Decimal {
  if (reg.countedBalance !== null) return D(reg.countedBalance);
  if (reg.closingBalance !== null) return D(reg.closingBalance);
  return expectedClosing(reg);
}

const shiftDateOf = (d: string) => new Date(`${d}T00:00:00Z`);

/**
 * Opens the register row for a ward / item / shift (idempotent). Opening balance = the previous register's
 * counted (or expected) closing balance. With no earlier register there is no balance to carry: the first
 * cupboard count (POST /controlled-drugs/count) opens the register instead.
 */
export async function openControlledDrugRegister(
  hospitalId: string,
  wardId: string,
  itemId: string,
  shiftDate: Date,
  shiftName: string,
  db: Db = prisma,
): Promise<{ id: string; created: boolean }> {
  const key = { hospitalId, wardId, itemId, shiftDate, shiftName, registerScope: 'ward' };
  const existing = await db.controlledDrugRegister.findUnique({
    where: { hospitalId_wardId_itemId_shiftDate_shiftName_registerScope: key },
    select: { id: true },
  });
  if (existing) return { id: existing.id, created: false };

  const previous = await db.controlledDrugRegister.findFirst({
    where: { hospitalId, wardId, itemId, registerScope: 'ward', OR: [{ shiftDate: { lt: shiftDate } }, { shiftDate, shiftName: { not: shiftName } }] },
    orderBy: [{ shiftDate: 'desc' }, { createdAt: 'desc' }],
  });
  if (!previous) {
    throw httpError(
      409,
      'CONTROLLED_REGISTER_NOT_OPEN',
      'No controlled-drug register exists yet for this ward and drug; record the first cupboard count to open it',
    );
  }

  // ON CONFLICT DO NOTHING: a concurrent opener wins without aborting the caller's transaction
  const inserted = await db.controlledDrugRegister.createMany({
    data: [{ ...key, openingBalance: carryForward(previous) }],
    skipDuplicates: true,
  });
  const row = await db.controlledDrugRegister.findUniqueOrThrow({
    where: { hospitalId_wardId_itemId_shiftDate_shiftName_registerScope: key },
    select: { id: true },
  });
  return { id: row.id, created: inserted.count === 1 };
}

const REGISTER_COLUMNS = { received: 'received', given: 'given', wasted: 'wasted', returned: 'returned' } as const;

/**
 * Adds `delta` to one balance column and appends the entry in a single UPDATE, so concurrent entries never lose
 * each other (no read-modify-write of the JSON).
 */
export async function appendRegisterEntry(
  db: Db,
  registerId: string,
  column: keyof typeof REGISTER_COLUMNS,
  delta: number,
  entry: Record<string, unknown>,
) {
  const col = REGISTER_COLUMNS[column];
  const entryJson = JSON.stringify([entry]);
  await db.$executeRawUnsafe(
    `UPDATE controlled_drug_register SET ${col} = ${col} + $1::numeric, entries = entries || $2::jsonb WHERE id = $3::uuid`,
    String(delta),
    entryJson,
    registerId,
  );
}

function present(reg: any) {
  const expected = expectedClosing(reg);
  return {
    id: reg.id,
    ward: reg.ward?.name,
    wardId: reg.wardId,
    item: reg.item,
    shiftDate: reg.shiftDate.toISOString().split('T')[0],
    shiftName: reg.shiftName,
    openingBalance: Number(reg.openingBalance),
    received: Number(reg.received),
    given: Number(reg.given),
    wasted: Number(reg.wasted),
    returned: Number(reg.returned),
    expectedClosing: Number(expected),
    closingBalance: reg.closingBalance !== null ? Number(reg.closingBalance) : null,
    countedBalance: reg.countedBalance !== null ? Number(reg.countedBalance) : null,
    discrepancy: reg.discrepancy !== null ? Number(reg.discrepancy) : null,
    discrepancyAction: reg.discrepancyAction,
    status: reg.status,
    checkedBy: reg.checkedBy,
    entries: reg.entries,
  };
}

/**
 * Retrieves controlled drug registers for a ward and shift (IST date by default).
 */
export async function getWardControlledDrugRegister(
  hospitalId: string,
  wardId: string,
  shiftDateStr?: string,
  shiftName?: string,
) {
  if (shiftDateStr && !/^\d{4}-\d{2}-\d{2}$/.test(shiftDateStr)) {
    throw httpError(400, 'VALIDATION_ERROR', 'shift date must be YYYY-MM-DD');
  }
  const where: Prisma.ControlledDrugRegisterWhereInput = {
    hospitalId,
    wardId,
    shiftDate: shiftDateStr ? shiftDateOf(shiftDateStr) : toDateOnly(),
  };
  if (shiftName) where.shiftName = shiftName;

  const registers = await prisma.controlledDrugRegister.findMany({
    where,
    include: {
      item: { select: { id: true, code: true, name: true, unit: true } },
      ward: { select: { id: true, code: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return registers.map(present);
}

/** Discrepancy: charge nurse on duty for the ward (escalates through the chain) and pharmacy in-charge are told */
async function alertDiscrepancy(hospitalId: string, reg: any, discrepancy: Decimal) {
  const now = new Date();
  // Charge nurse rostered for this ward, else one rostered hospital-wide (same rule as the escalation chain)
  const rosters = await prisma.dutyRoster.findMany({
    where: { hospitalId, roleGroup: 'charge_nurse', status: 'published', absent: false, startsAt: { lte: now }, endsAt: { gte: now } },
    orderBy: { startsAt: 'asc' },
    select: { userId: true, wardIds: true },
  });
  const roster = rosters.find((r) => r.wardIds.includes(reg.wardId)) ?? rosters.find((r) => r.wardIds.length === 0) ?? null;
  const window = (await getEscalationSettings(hospitalId)).windows.dose_overdue;
  const message = `Controlled drug discrepancy: ${reg.item.name} in ${reg.ward.name} (${reg.shiftName}): counted differs from register by ${discrepancy.toString()}`;
  const alert = await prisma.alert.create({
    data: {
      hospitalId,
      alertType: 'controlled_drug_discrepancy',
      level: 2,
      message,
      sourceType: 'controlled_drug_register',
      sourceId: reg.id,
      toUserId: roster?.userId ?? null,
      toRoleCode: 'charge_nurse',
      ackDueAt: new Date(now.getTime() + window * 60000),
      escalations: [{ role: 'charge_nurse', userId: roster?.userId ?? null, at: now.toISOString(), window: 'dose_overdue' }] as any,
      status: 'open',
    },
  });

  const inCharge = await prisma.user.findMany({
    where: { hospitalId, status: 'active', role: 'pharmacist', subRole: 'pharmacy_incharge' },
    select: { id: true },
  });
  const pharmacy = inCharge.length
    ? inCharge
    : await prisma.user.findMany({ where: { hospitalId, status: 'active', role: 'pharmacist' }, select: { id: true } });
  const rosterUserIds = roster?.userId ? [roster.userId] : [];
  const recipients = new Set<string>([...rosterUserIds, ...pharmacy.map((u) => u.id)]);
  for (const userId of recipients) {
    await createNotification(hospitalId, userId, {
      type: 'CONTROLLED_DRUG_DISCREPANCY',
      title: 'Controlled drug count discrepancy',
      body: message,
      data: { registerId: reg.id, alertId: alert.id },
    }).catch(() => {});
  }
  return alert.id;
}

/** Seals a register with the two-nurse count; refuses one already counted */
async function sealRegister(
  hospitalId: string,
  registerId: string,
  userId: string,
  countedBalance: number,
  secondNurseToken: string,
  discrepancyAction?: string,
) {
  const counted = D(countedBalance);

  const { updated, discrepancy, expected, secondNurseUserId } = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ status: string }[]>`
      SELECT status FROM controlled_drug_register WHERE id = ${registerId}::uuid AND hospital_id = ${hospitalId}::uuid FOR UPDATE`;
    if (!locked[0]) throw httpError(404, 'NOT_FOUND', 'Controlled drug register not found');
    if (locked[0].status !== 'open') {
      throw httpError(409, 'REGISTER_ALREADY_CLOSED', `This shift's register is already ${locked[0].status}`);
    }
    // Second nurse checks the count with her own credentials (token bound to this nurse)
    const second = verifyAndConsumeSecondPersonToken(secondNurseToken, hospitalId, userId, ['witness', 'double_check']).secondUserId;

    const reg = await tx.controlledDrugRegister.findUniqueOrThrow({ where: { id: registerId } });
    const exp = expectedClosing(reg);
    const diff = counted.minus(exp);
    const row = await tx.controlledDrugRegister.update({
      where: { id: registerId },
      data: {
        countedBalance: counted,
        closingBalance: counted,
        discrepancy: diff,
        discrepancyAction: discrepancyAction || null,
        status: diff.isZero() ? 'closed' : 'discrepancy',
        checkedBy: [userId, second],
      },
      include: { item: true, ward: true },
    });
    return { updated: row, discrepancy: diff, expected: exp, secondNurseUserId: second };
  });

  const alertId = discrepancy.isZero() ? null : await alertDiscrepancy(hospitalId, updated, discrepancy);

  await audit({
    userId,
    hospitalId,
    action: 'nurse.controlled_drug.shift_count',
    module: 'nurse',
    entityId: updated.id,
    newValues: {
      wardCode: updated.ward.code,
      itemCode: updated.item.code,
      shiftName: updated.shiftName,
      countedBalance: Number(counted),
      expectedClosing: Number(expected),
      discrepancy: Number(discrepancy),
      status: updated.status,
      primaryNurse: userId,
      witnessNurse: secondNurseUserId,
      alertId,
    },
  });

  return {
    success: true,
    registerId: updated.id,
    wardName: updated.ward.name,
    itemName: updated.item.name,
    expectedClosing: Number(expected),
    countedBalance: Number(counted),
    discrepancy: Number(discrepancy),
    status: updated.status,
    checkedBy: [userId, secondNurseUserId],
    alertId,
  };
}

/**
 * Records dual-nurse cupboard count at shift handover for a ward / item / shift. The shift's register is opened from
 * the previous balance if needed; with no history at all this first count opens it (opening = counted).
 */
export async function recordControlledDrugCount(
  hospitalId: string,
  userId: string,
  userRole: string,
  input: ControlledDrugCountInput,
) {
  const [ward, item] = await Promise.all([
    prisma.location.findFirst({ where: { id: input.wardId, hospitalId } }),
    prisma.item.findFirst({ where: { id: input.itemId, hospitalId } }),
  ]);
  if (!ward || !item) throw httpError(404, 'NOT_FOUND', 'Ward or item not found');

  const shiftDate = shiftDateOf(input.shiftDate);
  let registerId: string;
  try {
    registerId = (await openControlledDrugRegister(hospitalId, ward.id, item.id, shiftDate, input.shiftName)).id;
  } catch (err: any) {
    if (err?.code !== 'CONTROLLED_REGISTER_NOT_OPEN') throw err;
    // First stock take for this ward and drug: the count is the opening balance
    const created = await prisma.controlledDrugRegister.create({
      data: { hospitalId, wardId: ward.id, itemId: item.id, shiftDate, shiftName: input.shiftName, openingBalance: D(input.countedBalance) },
    });
    registerId = created.id;
  }

  return sealRegister(hospitalId, registerId, userId, input.countedBalance, input.secondNurseToken, input.discrepancyAction);
}

/** POST /controlled-drugs/:id/close: two-nurse count of the register identified by :id */
export async function closeControlledDrugRegister(
  hospitalId: string,
  registerId: string,
  userId: string,
  input: ControlledDrugCloseInput,
) {
  return sealRegister(hospitalId, registerId, userId, input.countedBalance, input.secondNurseToken, input.discrepancyAction);
}

/**
 * Adds a cupboard movement (receive, waste, return) to an open register. 'give' entries come only from recorded
 * doses. Waste needs a witness token.
 */
export async function addControlledDrugEntry(
  hospitalId: string,
  registerId: string,
  userId: string,
  input: ControlledDrugEntryInput,
) {
  const reg = await prisma.controlledDrugRegister.findFirst({ where: { id: registerId, hospitalId } });
  if (!reg) throw httpError(404, 'NOT_FOUND', 'Controlled drug register not found');
  if (reg.status !== 'open') {
    throw httpError(409, 'REGISTER_ALREADY_CLOSED', `Entries cannot be added to a ${reg.status} register`);
  }

  let witnessId: string | null = null;
  if (input.type === 'waste') {
    witnessId = verifyAndConsumeSecondPersonToken(input.witnessToken!, hospitalId, userId, 'witness').secondUserId;
  }
  if (input.administrationId) {
    const admin = await prisma.medicationAdministration.findFirst({ where: { id: input.administrationId, hospitalId } });
    if (!admin) throw httpError(404, 'NOT_FOUND', 'Administration not found');
  }

  const now = new Date();
  const entry = {
    type: input.type,
    qty: input.qty,
    witness: witnessId,
    adminId: input.administrationId ?? null,
    remarks: input.remarks || null,
    at: now.toISOString(),
    by: userId,
  };
  const column = input.type === 'receive' ? 'received' : input.type === 'waste' ? 'wasted' : 'returned';

  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ status: string }[]>`
      SELECT status FROM controlled_drug_register WHERE id = ${reg.id}::uuid FOR UPDATE`;
    if (locked[0]?.status !== 'open') throw httpError(409, 'REGISTER_ALREADY_CLOSED', 'Register was closed meanwhile');
    await appendRegisterEntry(tx, reg.id, column, input.qty, entry);
  });

  await audit({
    userId,
    hospitalId,
    action: `nurse.controlled_drug.${input.type}`,
    module: 'nurse',
    entityId: reg.id,
    newValues: entry,
  });

  const updated = await prisma.controlledDrugRegister.findUniqueOrThrow({
    where: { id: reg.id },
    include: { item: { select: { id: true, code: true, name: true, unit: true } }, ward: { select: { id: true, code: true, name: true } } },
  });
  return { success: true, registerId: reg.id, entry, register: present(updated) };
}
