jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Controlled-drug register over HTTP (B5, B13, B17): give entries from doses, opening from the previous shift,
// two-nurse counts, discrepancies, cupboard entries, corrections and the job-facing opener.
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import { openControlledDrugRegister } from '../../../src/modules/hospital/nurse/mar/controlledDrugs.service';
import { getCurrentShift } from '../../../src/modules/hospital/nurse/common/clinicalSettings';
import { toDateOnly } from '../../../src/utils/dates';

let ctx: NurseFixture;
const DAY = 86400000;

const tokenFor = (primary: string, second: string, purpose: string) =>
  generateSecondPersonToken(ctx.hospitalId, ctx.users[second].id, 'nurse', purpose, ctx.users[primary].id);
const witness = () => tokenFor('nurseA', 'witness', 'witness');

async function makeItem() {
  return prisma.item.create({
    data: { hospitalId: ctx.hospitalId, itemType: 'drug', code: `MOR-${uniq()}`, name: `Morphine 10mg ${uniq()}`, category: 'narcotic', unit: 'mg' },
  });
}

async function currentShift() {
  const shift = await getCurrentShift(ctx.hospitalId);
  return { date: toDateOnly(shift.start), name: shift.name };
}

/** A closed register from yesterday so today's shift can open from its count */
async function history(itemId: string, counted: number) {
  return prisma.controlledDrugRegister.create({
    data: {
      hospitalId: ctx.hospitalId,
      wardId: ctx.ward.id,
      itemId,
      shiftDate: new Date(toDateOnly().getTime() - DAY),
      shiftName: 'Night',
      openingBalance: counted,
      countedBalance: counted,
      closingBalance: counted,
      status: 'closed',
    },
  });
}

async function controlledDose(item: { code: string }, orderOverrides: Record<string, any> = {}) {
  const bed = await ctx.makeBed();
  const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
  await ctx.assign('nurseA', [bed.id]);
  const order = await ctx.makeOrder(encounter, {
    name: 'Morphine 10mg/ml Injection',
    drugCode: item.code,
    controlledDrug: true,
    dose: '2',
    doseUnit: 'mg',
    route: 'IV',
    ...orderOverrides,
  });
  const dose = await ctx.makeDue(encounter, order.id);
  return { bed, patient, encounter, order, dose };
}

const giveControlled = (d: { dose: { id: string }; patient: { patientNo: string } }, extra: Record<string, any> = {}) =>
  ctx.api.post(`/administrations/${d.dose.id}/give`, 'nurseA', ctx.giveBody(d.patient, { doseGiven: '2', doseUnit: 'mg', route: 'IV', witnessToken: witness(), ...extra }));

const registerOf = async (itemId: string) => {
  const s = await currentShift();
  return prisma.controlledDrugRegister.findFirst({
    where: { hospitalId: ctx.hospitalId, wardId: ctx.ward.id, itemId, shiftDate: s.date, shiftName: s.name },
  });
};

beforeAll(async () => {
  ctx = await createNurseHttpFixture();
  await ctx.makeUser('pharmIn', 'pharmacist', 'pharmacy_incharge');
  await ctx.makeUser('pharm', 'pharmacist', null);
}, 120000);

afterAll(async () => {
  await ctx.cleanup();
});

describe('Controlled dose → register (B5)', () => {
  test('with no register history the dose is refused (409 CONTROLLED_REGISTER_NOT_OPEN), never skipped', async () => {
    const item = await makeItem();
    const d = await controlledDose(item);
    const res = await giveControlled(d);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONTROLLED_REGISTER_NOT_OPEN');
    expect((await prisma.medicationAdministration.findUnique({ where: { id: d.dose.id } }))?.status).toBe('due');
  });

  test('a drug missing from the stock master is refused', async () => {
    const d = await controlledDose({ code: `NOPE-${uniq()}` });
    const res = await giveControlled(d);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONTROLLED_REGISTER_NOT_OPEN');
  });

  test("the current shift's register is opened from the previous closing balance", async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const d = await controlledDose(item);
    expect((await giveControlled(d)).status).toBe(200);
    const reg = await registerOf(item.id);
    expect(Number(reg?.openingBalance)).toBe(10);
    expect(Number(reg?.given)).toBe(2);
    expect(reg?.status).toBe('open');
  });

  test('the give entry names the dose, nurse and witness', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const d = await controlledDose(item);
    await giveControlled(d);
    const entries = (await registerOf(item.id))?.entries as any[];
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ type: 'give', qty: 2, adminId: d.dose.id, nurseId: ctx.users.nurseA.id, witnessId: ctx.users.witness.id });
  });

  test('an existing open register is used without touching its opening balance', async () => {
    const item = await makeItem();
    const s = await currentShift();
    await prisma.controlledDrugRegister.create({
      data: { hospitalId: ctx.hospitalId, wardId: ctx.ward.id, itemId: item.id, shiftDate: s.date, shiftName: s.name, openingBalance: 7 },
    });
    const d = await controlledDose(item);
    await giveControlled(d);
    const reg = await registerOf(item.id);
    expect(Number(reg?.openingBalance)).toBe(7);
    expect(Number(reg?.given)).toBe(2);
  });

  test('fractional doses add up exactly (decimal arithmetic)', async () => {
    const item = await makeItem();
    await history(item.id, 5);
    for (const q of ['0.5', '0.25', '0.25']) {
      const d = await controlledDose(item, { dose: q });
      expect((await giveControlled(d, { doseGiven: q })).status).toBe(200);
    }
    expect((await registerOf(item.id))?.given.toString()).toBe('1');
  });

  test('concurrent controlled doses on one register are all booked', async () => {
    const item = await makeItem();
    await history(item.id, 20);
    const doses = await Promise.all([1, 2, 3, 4].map(() => controlledDose(item)));
    const results = await Promise.all(doses.map((d) => giveControlled(d)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    const reg = await registerOf(item.id);
    expect(Number(reg?.given)).toBe(8);
    expect((reg?.entries as any[]).length).toBe(4);
  });

  test('a controlled drug without a witness: 409 SECOND_CHECK_REQUIRED (check=witness)', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const d = await controlledDose(item);
    const res = await giveControlled(d, { witnessToken: undefined });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SECOND_CHECK_REQUIRED');
    expect(res.body.check).toBe('witness');
  });

  test('a double-check token cannot witness a controlled drug', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const d = await controlledDose(item);
    const res = await giveControlled(d, { witnessToken: tokenFor('nurseA', 'witness', 'double_check') });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_WRONG_PURPOSE');
    expect(await registerOf(item.id)).toBeNull();
  });

  test('the witness is recorded on the dose', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const d = await controlledDose(item);
    await giveControlled(d);
    expect((await prisma.medicationAdministration.findUnique({ where: { id: d.dose.id } }))?.witnessedBy).toBe(ctx.users.witness.id);
  });

  test('a controlled PRN dose is booked to the register', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const bed = await ctx.makeBed();
    const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
    await ctx.assign('nurseA', [bed.id]);
    const order = await ctx.makeOrder(encounter, { orderKind: 'prn', name: 'Morphine PRN', drugCode: item.code, controlledDrug: true, frequencyCode: 'SOS' });
    const res = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', {
      medicationOrderId: order.id, reason: 'Pain 9/10', doseGiven: '3', doseUnit: 'mg', route: 'IV',
      identityMethod: 'scan', scannedValue: patient.patientNo, witnessToken: witness(),
    });
    expect(res.status).toBe(201);
    expect(Number((await registerOf(item.id))?.given)).toBe(3);
  });

  test('a controlled STAT dose is booked to the register', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const bed = await ctx.makeBed();
    const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
    await ctx.assign('nurseA', [bed.id]);
    const order = await ctx.makeOrder(encounter, { orderKind: 'stat', name: 'Morphine STAT', drugCode: item.code, controlledDrug: true, frequencyCode: 'STAT' });
    const res = await ctx.api.post(`/encounters/${encounter.id}/stat`, 'nurseA', {
      medicationOrderId: order.id, doseGiven: '4', doseUnit: 'mg', route: 'IV',
      identityMethod: 'scan', scannedValue: patient.patientNo, witnessToken: witness(),
    });
    expect(res.status).toBe(201);
    expect(Number((await registerOf(item.id))?.given)).toBe(4);
  });

  test("after this shift's register is counted and closed a further dose is refused", async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const first = await controlledDose(item);
    await giveControlled(first);
    const reg = await registerOf(item.id);
    await ctx.api.post(`/controlled-drugs/${reg!.id}/close`, 'nurseA', { countedBalance: 8, secondNurseToken: witness() });
    const second = await controlledDose(item);
    const res = await giveControlled(second);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONTROLLED_REGISTER_NOT_OPEN');
    expect(Number((await registerOf(item.id))?.given)).toBe(2);
  });
});

describe('Corrections reverse the register (B12)', () => {
  test('given → not given returns the quantity to the register', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const d = await controlledDose(item);
    await giveControlled(d);
    const res = await ctx.api.post(`/administrations/${d.dose.id}/correct`, 'nurseA', { status: 'not_given', correctionReason: 'Charted on wrong patient' });
    expect(res.status).toBe(200);
    const reg = await registerOf(item.id);
    expect(Number(reg?.given)).toBe(0);
    const correction = (reg?.entries as any[]).find((e) => e.type === 'correction');
    expect(correction).toMatchObject({ qty: -2, adminId: d.dose.id, correctedBy: res.body.data.correctedAdministrationId });
  });

  test('a dose corrected from 2 to 1 mg books −1', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const d = await controlledDose(item);
    await giveControlled(d);
    await ctx.api.post(`/administrations/${d.dose.id}/correct`, 'nurseA', { status: 'given', doseGiven: '1', correctionReason: 'Only half the ampoule given' });
    expect(Number((await registerOf(item.id))?.given)).toBe(1);
  });

  test('a correction that does not change the quantity leaves the register alone', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const d = await controlledDose(item);
    await giveControlled(d);
    await ctx.api.post(`/administrations/${d.dose.id}/correct`, 'nurseA', { status: 'given', correctionReason: 'Route documented wrongly' });
    const reg = await registerOf(item.id);
    expect(Number(reg?.given)).toBe(2);
    expect((reg?.entries as any[]).length).toBe(1);
  });
});

describe('Two-nurse count (POST /controlled-drugs/count and /:id/close)', () => {
  const countBody = async (itemId: string, counted: number, extra: Record<string, any> = {}) => {
    const s = await currentShift();
    return { wardId: ctx.ward.id, itemId, shiftDate: s.date.toISOString().slice(0, 10), shiftName: s.name, countedBalance: counted, secondNurseToken: witness(), ...extra };
  };

  test('the first count with no history opens the register at the counted balance and closes it', async () => {
    const item = await makeItem();
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 12));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('closed');
    expect(res.body.data.discrepancy).toBe(0);
    expect(Number((await registerOf(item.id))?.openingBalance)).toBe(12);
  });

  test('opening comes from the previous shift; a matching count closes', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 10));
    expect(res.body.data.status).toBe('closed');
    expect(res.body.data.expectedClosing).toBe(10);
    expect(res.body.data.checkedBy).toEqual([ctx.users.nurseA.id, ctx.users.witness.id]);
  });

  test('a count after doses compares against opening − given', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    await giveControlled(await controlledDose(item));
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 8));
    expect(res.body.data.expectedClosing).toBe(8);
    expect(res.body.data.status).toBe('closed');
  });

  test('a mismatch is a discrepancy with the exact difference', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 9.5));
    expect(res.body.data.status).toBe('discrepancy');
    expect(res.body.data.discrepancy).toBe(-0.5);
    expect(Number((await registerOf(item.id))?.discrepancy)).toBe(-0.5);
  });

  test('a discrepancy alerts the rostered charge nurse', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 7));
    const alert = await prisma.alert.findUnique({ where: { id: res.body.data.alertId } });
    expect(alert?.alertType).toBe('controlled_drug_discrepancy');
    expect(alert?.toUserId).toBe(ctx.users.charge.id);
    expect(alert?.toRoleCode).toBe('charge_nurse');
    expect(alert?.ackDueAt).not.toBeNull();
  });

  test('a discrepancy notifies the pharmacy in-charge, not every pharmacist', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 6));
    const inCharge = await prisma.notification.findFirst({
      where: { userId: ctx.users.pharmIn.id, type: 'CONTROLLED_DRUG_DISCREPANCY', data: { path: ['alertId'], equals: res.body.data.alertId } },
    });
    const plain = await prisma.notification.findFirst({
      where: { userId: ctx.users.pharm.id, type: 'CONTROLLED_DRUG_DISCREPANCY', data: { path: ['alertId'], equals: res.body.data.alertId } },
    });
    expect(inCharge).not.toBeNull();
    expect(plain).toBeNull();
  });

  test('a balanced count raises no alert', async () => {
    const item = await makeItem();
    await history(item.id, 4);
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 4));
    expect(res.body.data.alertId).toBeNull();
  });

  test('a closed register cannot be re-counted (409 REGISTER_ALREADY_CLOSED)', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 10));
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 11));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('REGISTER_ALREADY_CLOSED');
    expect(Number((await registerOf(item.id))?.countedBalance)).toBe(10);
  });

  test('a register in discrepancy cannot be re-counted either', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 9));
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 10));
    expect(res.status).toBe(409);
  });

  test('POST /controlled-drugs/:id/close counts the register named by :id', async () => {
    const itemA = await makeItem();
    const itemB = await makeItem();
    const s = await currentShift();
    await history(itemA.id, 5);
    await history(itemB.id, 5);
    const regA = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, itemA.id, s.date, s.name);
    const regB = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, itemB.id, s.date, s.name);
    const res = await ctx.api.post(`/controlled-drugs/${regA.id}/close`, 'nurseA', { countedBalance: 5, secondNurseToken: witness() });
    expect(res.status).toBe(200);
    expect(res.body.data.registerId).toBe(regA.id);
    expect((await prisma.controlledDrugRegister.findUnique({ where: { id: regB.id } }))?.status).toBe('open');
  });

  test('close of an unknown register is 404', async () => {
    const res = await ctx.api.post('/controlled-drugs/00000000-0000-4000-a000-000000000000/close', 'nurseA', { countedBalance: 1, secondNurseToken: witness() });
    expect(res.status).toBe(404);
  });

  test('close without the second nurse token is 400', async () => {
    const item = await makeItem();
    await history(item.id, 3);
    const s = await currentShift();
    const reg = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name);
    expect((await ctx.api.post(`/controlled-drugs/${reg.id}/close`, 'nurseA', { countedBalance: 3 })).status).toBe(400);
  });

  test('a token given to another nurse cannot seal the count', async () => {
    const item = await makeItem();
    await history(item.id, 3);
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 3, { secondNurseToken: tokenFor('nurseB', 'witness', 'witness') }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_NOT_YOURS');
  });

  test("a 'general' confirmation cannot seal the count", async () => {
    const item = await makeItem();
    await history(item.id, 3);
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 3, { secondNurseToken: tokenFor('nurseA', 'witness', 'general') }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_WRONG_PURPOSE');
  });

  test('a double-check confirmation is accepted for the count', async () => {
    const item = await makeItem();
    await history(item.id, 3);
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 3, { secondNurseToken: tokenFor('nurseA', 'witness', 'double_check') }));
    expect(res.status).toBe(200);
  });

  test('shiftDate must be YYYY-MM-DD', async () => {
    const item = await makeItem();
    expect((await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 3, { shiftDate: '27/10/2026' }))).status).toBe(400);
  });

  test('a negative count is rejected', async () => {
    const item = await makeItem();
    expect((await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, -1))).status).toBe(400);
  });

  test('an unknown ward or item is 404', async () => {
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody('00000000-0000-4000-a000-000000000000', 1));
    expect(res.status).toBe(404);
  });

  test('the count is audited with both nurses', async () => {
    const item = await makeItem();
    await history(item.id, 2);
    const res = await ctx.api.post('/controlled-drugs/count', 'nurseA', await countBody(item.id, 2));
    const log = await prisma.auditLog.findFirst({ where: { action: 'nurse.controlled_drug.shift_count', entityId: res.body.data.registerId } });
    expect((log?.newValues as any)?.witnessNurse).toBe(ctx.users.witness.id);
  });
});

describe('Cupboard entries (POST /controlled-drugs/:id/entry)', () => {
  async function openRegister(opening = 10) {
    const item = await makeItem();
    await history(item.id, opening);
    const s = await currentShift();
    const reg = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name);
    return { item, id: reg.id };
  }
  const entry = (id: string, body: Record<string, any>) => ctx.api.post(`/controlled-drugs/${id}/entry`, 'nurseA', body);

  test('receive adds to received and appends the entry', async () => {
    const reg = await openRegister();
    const res = await entry(reg.id, { type: 'receive', qty: 5, remarks: 'From pharmacy' });
    expect(res.status).toBe(201);
    const row = await prisma.controlledDrugRegister.findUnique({ where: { id: reg.id } });
    expect(Number(row?.received)).toBe(5);
    expect((row?.entries as any[])[0]).toMatchObject({ type: 'receive', qty: 5, by: ctx.users.nurseA.id });
    expect(res.body.data.register.expectedClosing).toBe(15);
  });

  test('return reduces the expected closing', async () => {
    const reg = await openRegister();
    const res = await entry(reg.id, { type: 'return', qty: 2 });
    expect(res.body.data.register.expectedClosing).toBe(8);
  });

  test('waste without a witness token is 400', async () => {
    const reg = await openRegister();
    const res = await entry(reg.id, { type: 'waste', qty: 1 });
    expect(res.status).toBe(400);
  });

  test('waste with a witness is booked with the witness', async () => {
    const reg = await openRegister();
    const res = await entry(reg.id, { type: 'waste', qty: 0.5, witnessToken: witness(), remarks: 'Part ampoule' });
    expect(res.status).toBe(201);
    const row = await prisma.controlledDrugRegister.findUnique({ where: { id: reg.id } });
    expect(row?.wasted.toString()).toBe('0.5');
    expect((row?.entries as any[])[0].witness).toBe(ctx.users.witness.id);
  });

  test('waste with a double-check token is refused', async () => {
    const reg = await openRegister();
    const res = await entry(reg.id, { type: 'waste', qty: 1, witnessToken: tokenFor('nurseA', 'witness', 'double_check') });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_WRONG_PURPOSE');
  });

  test.each([
    ['give (only doses book gives)', { type: 'give', qty: 1 }],
    ['zero quantity', { type: 'receive', qty: 0 }],
    ['negative quantity', { type: 'receive', qty: -3 }],
    ['unknown type', { type: 'adjust', qty: 1 }],
    ['missing quantity', { type: 'receive' }],
  ])('rejects %s with 400', async (_label, body) => {
    const reg = await openRegister();
    const res = await entry(reg.id, body);
    expect(res.status).toBe(400);
    const row = await prisma.controlledDrugRegister.findUnique({ where: { id: reg.id } });
    expect((row?.entries as any[]).length).toBe(0);
  });

  test('entries on a closed register are refused', async () => {
    const reg = await openRegister(3);
    await ctx.api.post(`/controlled-drugs/${reg.id}/close`, 'nurseA', { countedBalance: 3, secondNurseToken: witness() });
    const res = await entry(reg.id, { type: 'receive', qty: 1 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('REGISTER_ALREADY_CLOSED');
  });

  test('entry on an unknown register is 404', async () => {
    expect((await entry('00000000-0000-4000-a000-000000000000', { type: 'receive', qty: 1 })).status).toBe(404);
  });

  test('concurrent entries are all kept', async () => {
    const reg = await openRegister();
    const results = await Promise.all([1, 2, 3, 4, 5].map((q) => entry(reg.id, { type: 'receive', qty: q })));
    expect(results.every((r) => r.status === 201)).toBe(true);
    const row = await prisma.controlledDrugRegister.findUnique({ where: { id: reg.id } });
    expect(Number(row?.received)).toBe(15);
    expect((row?.entries as any[]).length).toBe(5);
  });

  test('decimal quantities stay exact (0.1 × 3 = 0.3)', async () => {
    const reg = await openRegister();
    for (let i = 0; i < 3; i++) await entry(reg.id, { type: 'receive', qty: 0.1 });
    expect((await prisma.controlledDrugRegister.findUnique({ where: { id: reg.id } }))?.received.toString()).toBe('0.3');
  });

  test('the entry is audited', async () => {
    const reg = await openRegister();
    await entry(reg.id, { type: 'return', qty: 1 });
    expect(await prisma.auditLog.findFirst({ where: { action: 'nurse.controlled_drug.return', entityId: reg.id } })).not.toBeNull();
  });
});

describe('openControlledDrugRegister (job contract)', () => {
  test('is idempotent', async () => {
    const item = await makeItem();
    await history(item.id, 6);
    const s = await currentShift();
    const a = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name);
    const b = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name);
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.id).toBe(a.id);
  });

  test('opening balance = previous counted closing, even with a discrepancy', async () => {
    const item = await makeItem();
    await prisma.controlledDrugRegister.create({
      data: {
        hospitalId: ctx.hospitalId, wardId: ctx.ward.id, itemId: item.id, shiftDate: new Date(toDateOnly().getTime() - DAY),
        shiftName: 'Night', openingBalance: 10, given: 2, countedBalance: 7, closingBalance: 7, discrepancy: -1, status: 'discrepancy',
      },
    });
    const s = await currentShift();
    const reg = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name);
    expect(Number((await prisma.controlledDrugRegister.findUnique({ where: { id: reg.id } }))?.openingBalance)).toBe(7);
  });

  test('without a count, opening = expected closing of the previous register', async () => {
    const item = await makeItem();
    await prisma.controlledDrugRegister.create({
      data: {
        hospitalId: ctx.hospitalId, wardId: ctx.ward.id, itemId: item.id, shiftDate: new Date(toDateOnly().getTime() - DAY),
        shiftName: 'Night', openingBalance: 10, received: 5, given: 3.5, wasted: 0.5, returned: 1,
      },
    });
    const s = await currentShift();
    const reg = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name);
    expect(Number((await prisma.controlledDrugRegister.findUnique({ where: { id: reg.id } }))?.openingBalance)).toBe(10);
  });

  test('the latest previous register is used', async () => {
    const item = await makeItem();
    await prisma.controlledDrugRegister.create({
      data: { hospitalId: ctx.hospitalId, wardId: ctx.ward.id, itemId: item.id, shiftDate: new Date(toDateOnly().getTime() - 3 * DAY), shiftName: 'Night', openingBalance: 50, countedBalance: 50, status: 'closed' },
    });
    await history(item.id, 9);
    const s = await currentShift();
    const reg = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name);
    expect(Number((await prisma.controlledDrugRegister.findUnique({ where: { id: reg.id } }))?.openingBalance)).toBe(9);
  });

  test('with no history it refuses (the first count opens the register)', async () => {
    const item = await makeItem();
    const s = await currentShift();
    await expect(openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name)).rejects.toMatchObject({
      status: 409,
      code: 'CONTROLLED_REGISTER_NOT_OPEN',
    });
  });

  test('concurrent opens create one row', async () => {
    const item = await makeItem();
    await history(item.id, 4);
    const s = await currentShift();
    const results = await Promise.all([1, 2, 3].map(() => openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
  });
});

describe('GET /controlled-drugs', () => {
  test('lists the ward registers for a date with expected closing', async () => {
    const item = await makeItem();
    await history(item.id, 10);
    const s = await currentShift();
    const reg = await openControlledDrugRegister(ctx.hospitalId, ctx.ward.id, item.id, s.date, s.name);
    await ctx.api.post(`/controlled-drugs/${reg.id}/entry`, 'nurseA', { type: 'receive', qty: 2 });
    const res = await ctx.api.get(`/controlled-drugs/ward/${ctx.ward.id}`, 'nurseA', { shiftDate: s.date.toISOString().slice(0, 10) });
    expect(res.status).toBe(200);
    const row = res.body.data.find((r: any) => r.id === reg.id);
    expect(row.expectedClosing).toBe(12);
    expect(row.status).toBe('open');
  });

  test('the ?ward= form works too', async () => {
    const res = await ctx.api.get('/controlled-drugs', 'nurseA', { ward: ctx.ward.id });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  test('a ward id is required', async () => {
    expect((await ctx.api.get('/controlled-drugs', 'nurseA')).status).toBe(400);
  });

  test('a malformed date is rejected', async () => {
    expect((await ctx.api.get(`/controlled-drugs/ward/${ctx.ward.id}`, 'nurseA', { shiftDate: 'today' })).status).toBe(400);
  });
});
