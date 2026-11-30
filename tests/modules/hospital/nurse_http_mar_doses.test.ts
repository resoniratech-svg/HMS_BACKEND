jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// MAR dose actions over HTTP: give (identity, late, second checks), not given / hold (doctor alert), medication
// round, doctor change acknowledgement, awaiting pharmacy, corrections, PRN and STAT.
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';
import { modifyMedicationOrder, stopMedicationOrder, holdMedicationOrder } from '../../../src/modules/hospital/clinical/medication-orders/medicationOrders.service';

let ctx: NurseFixture;
const MIN = 60000;

async function patientOnBed(nurse = 'nurseA') {
  const bed = await ctx.makeBed();
  const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
  await ctx.assign(nurse, [bed.id]);
  return { bed, patient, encounter };
}

/** A due scheduled dose on a fresh patient assigned to nurseA */
async function dueDose(orderOverrides: Record<string, any> = {}, dueAt = new Date(), extra: Record<string, any> = {}) {
  const p = await patientOnBed();
  const order = await ctx.makeOrder(p.encounter, orderOverrides);
  const dose = await ctx.makeDue(p.encounter, order.id, dueAt, extra);
  return { ...p, order, dose };
}

const give = (id: string, body: Record<string, any>, who = 'nurseA', base = '/administrations') => ctx.api.post(`${base}/${id}/give`, who, body);
const tokenFor = (primary: string, second: string, purpose: string) =>
  generateSecondPersonToken(ctx.hospitalId, ctx.users[second].id, 'nurse', purpose, ctx.users[primary].id);

async function setClinical(value: Record<string, unknown>) {
  const row = await prisma.hospitalSetting.findUnique({ where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'clinical' } } });
  const merged = { ...((row?.value ?? {}) as Record<string, unknown>), ...value };
  await prisma.hospitalSetting.upsert({
    where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'clinical' } },
    create: { hospitalId: ctx.hospitalId, section: 'clinical', value: merged as any },
    update: { value: merged as any },
  });
}

beforeAll(async () => {
  ctx = await createNurseHttpFixture();
}, 120000);

afterAll(async () => {
  await ctx.cleanup();
});

describe('Give dose: identity confirmation (A10)', () => {
  test('identityMethod is required', async () => {
    const { dose } = await dueDose();
    const res = await give(dose.id, { doseGiven: '500', doseUnit: 'mg', route: 'oral' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.status).toBe('due');
  });

  test('unknown identityMethod is rejected', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient, { identityMethod: 'face' }));
    expect(res.status).toBe(400);
  });

  test('wristband scan of the patient number gives the dose', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('given');
    const row = await prisma.medicationAdministration.findUnique({ where: { id: dose.id } });
    expect(row?.identityMethod).toBe('scan');
    expect(row?.givenBy).toBe(ctx.users.nurseA.id);
  });

  test('wrong wristband is refused with PATIENT_MISMATCH and does not reveal the expected number', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient, { scannedValue: 'UH-SOMEONE-ELSE' }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PATIENT_MISMATCH');
    expect(res.body.message).not.toContain(patient.patientNo);
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.status).toBe('due');
  });

  test('a mismatch is audited', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient, { scannedValue: 'WRONG' }));
    const log = await prisma.auditLog.findFirst({ where: { hospitalId: ctx.hospitalId, action: 'nurse.patient_mismatch', entityId: patient.id } });
    expect(log).not.toBeNull();
  });

  test('empty scan value is a mismatch', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient, { scannedValue: '' }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PATIENT_MISMATCH');
  });

  test('scan value with surrounding spaces still matches', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient, { scannedValue: `  ${patient.patientNo}  ` }));
    expect(res.status).toBe(200);
  });

  test('manual identification without confirming name and ID is refused', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient, { identityMethod: 'manual', scannedValue: undefined }));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('IDENTITY_REQUIRED');
  });

  test('manual identification with identityConfirmed=false is refused', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient, { identityMethod: 'manual', identityConfirmed: false }));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('IDENTITY_REQUIRED');
  });

  test('manual identification with name + ID confirmed gives the dose and records manual', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient, { identityMethod: 'manual', identityConfirmed: true, scannedValue: undefined }));
    expect(res.status).toBe(200);
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.identityMethod).toBe('manual');
  });

  test('successful identification is audited with the method', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    const log = await prisma.auditLog.findFirst({
      where: { hospitalId: ctx.hospitalId, action: 'nurse.identity_confirmed', entityId: patient.id },
    });
    expect((log?.newValues as any)?.method).toBe('scan');
  });

  describe('wristband code setting', () => {
    afterAll(async () => {
      await setClinical({ wristband_code: 'patient_no' });
    });

    test("'encounter_no': the IPD number on the band matches", async () => {
      await setClinical({ wristband_code: 'encounter_no' });
      const { dose, encounter, patient } = await dueDose();
      const res = await give(dose.id, ctx.giveBody(patient, { scannedValue: encounter.encounterNo }));
      expect(res.status).toBe(200);
    });

    test("'encounter_no': the patient number no longer matches", async () => {
      await setClinical({ wristband_code: 'encounter_no' });
      const { dose, patient } = await dueDose();
      const res = await give(dose.id, ctx.giveBody(patient));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PATIENT_MISMATCH');
    });

    test("'either': both numbers match", async () => {
      await setClinical({ wristband_code: 'either' });
      const a = await dueDose();
      const b = await dueDose();
      expect((await give(a.dose.id, ctx.giveBody(a.patient))).status).toBe(200);
      expect((await give(b.dose.id, ctx.giveBody(b.patient, { scannedValue: b.encounter.encounterNo }))).status).toBe(200);
    });

    test("'either': another patient's encounter number is refused", async () => {
      await setClinical({ wristband_code: 'either' });
      const a = await dueDose();
      const other = await dueDose();
      const res = await give(a.dose.id, ctx.giveBody(a.patient, { scannedValue: other.encounter.encounterNo }));
      expect(res.status).toBe(409);
    });
  });
});

describe('Give dose: order and status guards', () => {
  test('a dose already given is refused with 409 DOSE_ALREADY_CHARTED', async () => {
    const { dose, patient } = await dueDose();
    expect((await give(dose.id, ctx.giveBody(patient))).status).toBe(200);
    const again = await give(dose.id, ctx.giveBody(patient));
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('DOSE_ALREADY_CHARTED');
  });

  test('two concurrent gives of one dose: exactly one succeeds', async () => {
    const { dose, patient } = await dueDose();
    const [a, b] = await Promise.all([give(dose.id, ctx.giveBody(patient)), give(dose.id, ctx.giveBody(patient))]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const rows = await prisma.medicationAdministration.count({ where: { medicationOrderId: dose.medicationOrderId!, status: 'given' } });
    expect(rows).toBe(1);
  });

  test('a stopped order cannot be given', async () => {
    const { dose, patient } = await dueDose({ status: 'stopped', stopAt: new Date(Date.now() - MIN) });
    const res = await give(dose.id, ctx.giveBody(patient));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ORDER_NOT_ACTIVE');
  });

  test('an order with a stop time in the past cannot be given', async () => {
    const { dose, patient } = await dueDose({ stopAt: new Date(Date.now() - MIN) });
    const res = await give(dose.id, ctx.giveBody(patient));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ORDER_NOT_ACTIVE');
  });

  test('medicine not yet supplied by pharmacy is refused', async () => {
    const { dose, patient } = await dueDose({ pharmacyStatus: 'pending' });
    const res = await give(dose.id, ctx.giveBody(patient));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('AWAITING_PHARMACY');
  });

  test('partly dispensed medicine can be given', async () => {
    const { dose, patient } = await dueDose({ pharmacyStatus: 'partly_dispensed' });
    expect((await give(dose.id, ctx.giveBody(patient))).status).toBe(200);
  });

  test('a cancelled dose cannot be given', async () => {
    const { dose, patient } = await dueDose({}, new Date(), { status: 'cancelled' });
    const res = await give(dose.id, ctx.giveBody(patient));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('DOSE_ALREADY_CHARTED');
  });

  test('a STAT row cannot be given through the scheduled-dose action', async () => {
    const { dose, patient } = await dueDose({ orderKind: 'stat' }, new Date(), { kind: 'stat' });
    const res = await give(dose.id, ctx.giveBody(patient));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOT_A_SCHEDULED_DOSE');
  });

  test('an infusion event row cannot be given through the scheduled-dose action', async () => {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter, { orderKind: 'infusion' });
    const row = await prisma.medicationAdministration.create({
      data: { hospitalId: ctx.hospitalId, patientId: p.patient.id, encounterId: p.encounter.id, medicationOrderId: order.id, kind: 'infusion_event', status: 'in_progress', givenAt: new Date() },
    });
    const res = await give(row.id, ctx.giveBody(p.patient));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOT_A_SCHEDULED_DOSE');
  });

  test('a nurse not assigned to the patient cannot give the dose', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient), 'nurseB');
    expect(res.status).toBe(403);
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.status).toBe('due');
  });

  test('unknown administration id is 404', async () => {
    const res = await give('00000000-0000-4000-a000-000000000000', ctx.giveBody(ctx.patient));
    expect([403, 404]).toContain(res.status);
  });

  test('the /mar alias path gives the dose too', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient), 'nurseA', '/mar');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('given');
  });

  test('doseGiven, doseUnit and route are required', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, { identityMethod: 'scan', scannedValue: patient.patientNo });
    expect(res.status).toBe(400);
  });

  test('batch number is stored', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient, { batchNo: 'B-77' }));
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.batchNo).toBe('B-77');
  });

  test('the give is audited', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    expect(await prisma.auditLog.findFirst({ where: { action: 'nurse.medication.given', entityId: dose.id } })).not.toBeNull();
  });
});

describe('Give dose: late doses and performed-at time', () => {
  test('within the overdue window (30 min default) the dose is simply given', async () => {
    const { dose, patient } = await dueDose({}, new Date(Date.now() - 20 * MIN));
    const res = await give(dose.id, ctx.giveBody(patient));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('given');
    expect(res.body.data.late).toBe(false);
  });

  test('past the window without a reason: 409 LATE_REASON_REQUIRED', async () => {
    const { dose, patient } = await dueDose({}, new Date(Date.now() - 90 * MIN));
    const res = await give(dose.id, ctx.giveBody(patient));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LATE_REASON_REQUIRED');
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.status).toBe('due');
  });

  test('past the window with a reason: recorded as late with given time and reason', async () => {
    const { dose, patient } = await dueDose({}, new Date(Date.now() - 90 * MIN));
    const res = await give(dose.id, ctx.giveBody(patient, { reason: 'Patient was in radiology' }));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('late');
    const row = await prisma.medicationAdministration.findUnique({ where: { id: dose.id } });
    expect(row?.status).toBe('late');
    expect(row?.givenAt).not.toBeNull();
    expect(row?.reason).toBe('Patient was in radiology');
  });

  test('the window comes from hospital_settings escalation.dose_overdue', async () => {
    const row = await prisma.hospitalSetting.findUnique({ where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'escalation' } } });
    const original = row?.value;
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'escalation' } },
      create: { hospitalId: ctx.hospitalId, section: 'escalation', value: { dose_overdue: 120 } as any },
      update: { value: { ...((original ?? {}) as any), dose_overdue: 120 } },
    });
    try {
      const { dose, patient } = await dueDose({}, new Date(Date.now() - 90 * MIN));
      const res = await give(dose.id, ctx.giveBody(patient));
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('given');
    } finally {
      if (row) await prisma.hospitalSetting.update({ where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'escalation' } }, data: { value: original as any } });
      else await prisma.hospitalSetting.delete({ where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'escalation' } } });
    }
  });

  test('a late give is audited as given_late', async () => {
    const { dose, patient } = await dueDose({}, new Date(Date.now() - 3 * 60 * MIN));
    await give(dose.id, ctx.giveBody(patient, { reason: 'Delayed by procedure' }));
    expect(await prisma.auditLog.findFirst({ where: { action: 'nurse.medication.given_late', entityId: dose.id } })).not.toBeNull();
  });

  test('performedAt in the future is rejected', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient, { performedAt: new Date(Date.now() + 60 * MIN).toISOString() }));
    expect(res.status).toBe(400);
  });

  test('performedAt more than 24 h ago is rejected', async () => {
    const { dose, patient } = await dueDose();
    const res = await give(dose.id, ctx.giveBody(patient, { performedAt: new Date(Date.now() - 30 * 60 * MIN).toISOString() }));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  test('performedAt on time makes a dose entered late count as given', async () => {
    const dueAt = new Date(Date.now() - 3 * 60 * MIN);
    const { dose, patient } = await dueDose({}, dueAt);
    const res = await give(dose.id, ctx.giveBody(patient, { performedAt: new Date(dueAt.getTime() + 5 * MIN).toISOString() }));
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('given');
    const row = await prisma.medicationAdministration.findUnique({ where: { id: dose.id } });
    expect(row?.givenAt?.getTime()).toBe(dueAt.getTime() + 5 * MIN);
  });

  test('downtime back-entry may go back up to 7 days', async () => {
    const dueAt = new Date(Date.now() - 3 * 24 * 60 * MIN);
    const { dose, patient } = await dueDose({}, dueAt);
    const res = await give(dose.id, ctx.giveBody(patient, { downtimeEntry: true, performedAt: new Date(dueAt.getTime() + MIN).toISOString() }));
    expect(res.status).toBe(200);
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.downtimeEntry).toBe(true);
  });
});

describe('Give dose: high-alert double check and second-person tokens (A8)', () => {
  const insulin = { name: 'Insulin Regular', dose: '6', doseUnit: 'units', route: 'SC' };

  test('high-alert drug without a double-check token: 409 SECOND_CHECK_REQUIRED with check=double_check', async () => {
    const { dose, patient } = await dueDose(insulin);
    const res = await give(dose.id, ctx.giveBody(patient));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SECOND_CHECK_REQUIRED');
    expect(res.body.check).toBe('double_check');
  });

  test('high-alert status comes from the hospital list, not the client', async () => {
    const { dose, patient } = await dueDose(insulin);
    const res = await give(dose.id, ctx.giveBody(patient, { isHighAlert: false }));
    expect(res.status).toBe(409);
  });

  test('a token confirmed through /auth/confirm double-checks the dose', async () => {
    const { dose, patient } = await dueDose(insulin);
    const token = await ctx.confirmToken('nurseA', 'witness', 'double_check');
    const res = await give(dose.id, ctx.giveBody(patient, { confirmationToken: token }));
    expect(res.status).toBe(200);
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.doubleCheckedBy).toBe(ctx.users.witness.id);
  });

  test('a witness token cannot be used for a high-alert double check', async () => {
    const { dose, patient } = await dueDose(insulin);
    const res = await give(dose.id, ctx.giveBody(patient, { confirmationToken: tokenFor('nurseA', 'witness', 'witness') }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_WRONG_PURPOSE');
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.status).toBe('due');
  });

  test('a token confirmed for another nurse cannot be used', async () => {
    const { dose, patient } = await dueDose(insulin);
    const res = await give(dose.id, ctx.giveBody(patient, { confirmationToken: tokenFor('nurseB', 'witness', 'double_check') }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_NOT_YOURS');
  });

  test('a confirmation obtained by nurseB through the API cannot be spent by nurseA', async () => {
    const { dose, patient } = await dueDose(insulin);
    const token = await ctx.confirmToken('nurseB', 'witness', 'double_check');
    const res = await give(dose.id, ctx.giveBody(patient, { confirmationToken: token }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_NOT_YOURS');
  });

  test('a token is single use', async () => {
    const a = await dueDose(insulin);
    const b = await dueDose(insulin);
    const token = tokenFor('nurseA', 'witness', 'double_check');
    expect((await give(a.dose.id, ctx.giveBody(a.patient, { confirmationToken: token }))).status).toBe(200);
    const res = await give(b.dose.id, ctx.giveBody(b.patient, { confirmationToken: token }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_ALREADY_USED');
  });

  test("a nurse's own confirmation cannot double-check her dose", async () => {
    const { dose, patient } = await dueDose(insulin);
    const self = generateSecondPersonToken(ctx.hospitalId, ctx.users.nurseA.id, 'nurse', 'double_check', ctx.users.nurseA.id);
    const res = await give(dose.id, ctx.giveBody(patient, { confirmationToken: self }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SAME_USER_REFUSED');
  });

  test('a garbage token is refused', async () => {
    const { dose, patient } = await dueDose(insulin);
    const res = await give(dose.id, ctx.giveBody(patient, { confirmationToken: 'not-a-token' }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_EXPIRED');
  });

  test('a token from another hospital is refused', async () => {
    const { dose, patient } = await dueDose(insulin);
    const foreign = generateSecondPersonToken('11111111-1111-4111-a111-111111111111', ctx.users.witness.id, 'nurse', 'double_check', ctx.users.nurseA.id);
    const res = await give(dose.id, ctx.giveBody(patient, { confirmationToken: foreign }));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('TENANT_MISMATCH');
  });

  test('a hospital-configured high-alert drug needs a double check', async () => {
    await setClinical({ high_alert_drugs: ['amoxicillin'] });
    try {
      const { dose, patient } = await dueDose();
      const res = await give(dose.id, ctx.giveBody(patient));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SECOND_CHECK_REQUIRED');
    } finally {
      await setClinical({ high_alert_drugs: ['insulin', 'heparin', 'potassium chloride', 'kcl'] });
    }
  });
});

describe('Not given / held / refused (B7)', () => {
  const notGiven = (id: string, body: Record<string, any>, who = 'nurseA') => ctx.api.post(`/administrations/${id}/not-given`, who, body);

  test.each([
    ['not_given', 'Patient vomiting, oral route unsafe'],
    ['held', 'BP 88/50, antihypertensive held'],
    ['refused', 'Patient refused after counselling'],
  ])('%s is charted with the reason', async (status, reason) => {
    const { dose } = await dueDose();
    const res = await notGiven(dose.id, { status, reason });
    expect(res.status).toBe(200);
    const row = await prisma.medicationAdministration.findUnique({ where: { id: dose.id } });
    expect(row?.status).toBe(status);
    expect(row?.reason).toBe(reason);
    expect(row?.givenBy).toBe(ctx.users.nurseA.id);
  });

  test('a reason of at least 5 characters is required', async () => {
    const { dose } = await dueDose();
    const res = await notGiven(dose.id, { status: 'held', reason: 'no' });
    expect(res.status).toBe(400);
  });

  test('status must be not_given, held or refused', async () => {
    const { dose } = await dueDose();
    const res = await notGiven(dose.id, { status: 'given', reason: 'Some reason here' });
    expect(res.status).toBe(400);
  });

  test('an already given dose cannot be marked not given (409, not 500)', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    const res = await notGiven(dose.id, { status: 'not_given', reason: 'Changed my mind' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('DOSE_ALREADY_CHARTED');
    expect((await prisma.medicationAdministration.findUnique({ where: { id: dose.id } }))?.status).toBe('given');
  });

  test('marking twice is refused', async () => {
    const { dose } = await dueDose();
    expect((await notGiven(dose.id, { status: 'held', reason: 'NPO for surgery' })).status).toBe(200);
    const again = await notGiven(dose.id, { status: 'refused', reason: 'Patient refused too' });
    expect(again.status).toBe(409);
  });

  test('concurrent give and not-given: exactly one wins', async () => {
    const { dose, patient } = await dueDose();
    const [a, b] = await Promise.all([give(dose.id, ctx.giveBody(patient)), notGiven(dose.id, { status: 'held', reason: 'Held for low BP' })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });

  test('alerts the doctor: DOSE_NOT_GIVEN escalating alert on the dose', async () => {
    const { dose, encounter } = await dueDose();
    const res = await notGiven(dose.id, { status: 'not_given', reason: 'IV access lost' });
    expect(res.body.data.alertId).toBeTruthy();
    const alert = await prisma.alert.findUnique({ where: { id: res.body.data.alertId } });
    expect(alert?.alertType).toBe('dose_not_given');
    expect(alert?.encounterId).toBe(encounter.id);
    expect(alert?.sourceId).toBe(dose.id);
    expect(alert?.message).toContain('DOSE_NOT_GIVEN');
    expect(alert?.ackDueAt).not.toBeNull();
  });

  test('the treating doctor is notified', async () => {
    const { dose } = await dueDose();
    const res = await notGiven(dose.id, { status: 'refused', reason: 'Refused bitter tablet' });
    const notif = await prisma.notification.findFirst({
      where: { hospitalId: ctx.hospitalId, userId: ctx.users.doctor.id, type: 'ALERT_DOSE_NOT_GIVEN', data: { path: ['alertId'], equals: res.body.data.alertId } },
    });
    expect(notif).not.toBeNull();
  });

  test('a rostered duty doctor receives the alert first', async () => {
    await ctx.makeUser('dutyDoc', 'doctor', 'duty_doctor');
    const r = await ctx.roster('dutyDoc', 'duty_doctor', [ctx.ward.id]);
    try {
      const { dose } = await dueDose();
      const res = await notGiven(dose.id, { status: 'not_given', reason: 'Drug interaction query' });
      const alert = await prisma.alert.findUnique({ where: { id: res.body.data.alertId } });
      expect(alert?.toUserId).toBe(ctx.users.dutyDoc.id);
      expect(alert?.toRoleCode).toBe('duty_doctor');
    } finally {
      await prisma.dutyRoster.delete({ where: { id: r.id } });
    }
  });

  test('downtime back-entry does not alert', async () => {
    const { dose } = await dueDose({}, new Date(Date.now() - 5 * 60 * MIN));
    const res = await notGiven(dose.id, { status: 'not_given', reason: 'Paper chart: not given', downtimeEntry: true });
    expect(res.status).toBe(200);
    expect(res.body.data.alertId).toBeNull();
    expect(await prisma.alert.count({ where: { sourceId: dose.id } })).toBe(0);
  });

  test('a STAT row cannot be marked not given here', async () => {
    const { dose } = await dueDose({ orderKind: 'stat' }, new Date(), { kind: 'stat' });
    const res = await notGiven(dose.id, { status: 'not_given', reason: 'Not applicable' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOT_A_SCHEDULED_DOSE');
  });

  test('the /mar alias works', async () => {
    const { dose } = await dueDose();
    const res = await ctx.api.post(`/mar/${dose.id}/not-given`, 'nurseA', { status: 'held', reason: 'Awaiting potassium result' });
    expect(res.status).toBe(200);
  });

  test('it is audited', async () => {
    const { dose } = await dueDose();
    await notGiven(dose.id, { status: 'refused', reason: 'Patient refused' });
    expect(await prisma.auditLog.findFirst({ where: { action: 'nurse.medication.refused', entityId: dose.id } })).not.toBeNull();
  });
});

describe('Hold (POST /administrations/:id/hold)', () => {
  test('holds the dose with the reason and alerts the doctor', async () => {
    const { dose } = await dueDose();
    const res = await ctx.api.post(`/administrations/${dose.id}/hold`, 'nurseA', { reason: 'Pulse 48, beta blocker held' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('held');
    expect(await prisma.alert.count({ where: { sourceId: dose.id, alertType: 'dose_not_given' } })).toBe(1);
  });

  test('a reason is required', async () => {
    const { dose } = await dueDose();
    expect((await ctx.api.post(`/administrations/${dose.id}/hold`, 'nurseA', {})).status).toBe(400);
  });

  test('a given dose cannot be held', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    const res = await ctx.api.post(`/administrations/${dose.id}/hold`, 'nurseA', { reason: 'Too late to hold' });
    expect(res.status).toBe(409);
  });

  test('an unassigned nurse cannot hold', async () => {
    const { dose } = await dueDose();
    expect((await ctx.api.post(`/administrations/${dose.id}/hold`, 'nurseB', { reason: 'Holding this dose' })).status).toBe(403);
  });
});

describe('Medication round (GET /medication-round)', () => {
  let roundNurse: string;
  let mine: Awaited<ReturnType<typeof patientOnBed>>;
  let other: Awaited<ReturnType<typeof patientOnBed>>;
  let inWindow: any;
  let overdue: any;
  let later: any;

  beforeAll(async () => {
    roundNurse = `round${uniq()}`;
    await ctx.makeUser(roundNurse, 'nurse', 'staff_nurse_ward');
    mine = await patientOnBed(roundNurse);
    other = await patientOnBed('nurseB');
    const order = await ctx.makeOrder(mine.encounter);
    inWindow = await ctx.makeDue(mine.encounter, order.id, new Date(Date.now() + 20 * MIN));
    overdue = await ctx.makeDue(mine.encounter, order.id, new Date(Date.now() - 3 * 60 * MIN));
    later = await ctx.makeDue(mine.encounter, order.id, new Date(Date.now() + 6 * 60 * MIN));
    const otherOrder = await ctx.makeOrder(other.encounter);
    await ctx.makeDue(other.encounter, otherOrder.id, new Date(Date.now() + 10 * MIN));
  });

  test('lists doses due in the window for the nurse’s patients, grouped by patient', async () => {
    const res = await ctx.api.get('/medication-round', roundNurse);
    expect(res.status).toBe(200);
    expect(res.body.data.patients).toHaveLength(1);
    const p = res.body.data.patients[0];
    expect(p.encounterId).toBe(mine.encounter.id);
    expect(p.patient.patientNo).toBe(mine.patient.patientNo);
    const ids = p.doses.map((d: any) => d.administrationId);
    expect(ids).toContain(inWindow.id);
    expect(ids).not.toContain(later.id);
  });

  test('earlier doses still due are included and flagged overdue', async () => {
    const res = await ctx.api.get('/medication-round', roundNurse);
    const dose = res.body.data.patients[0].doses.find((d: any) => d.administrationId === overdue.id);
    expect(dose.overdue).toBe(true);
    expect(dose.inWindow).toBe(false);
  });

  test('patients of other nurses are not listed', async () => {
    const res = await ctx.api.get('/medication-round', roundNurse);
    expect(res.body.data.patients.map((p: any) => p.encounterId)).not.toContain(other.encounter.id);
  });

  test('a custom window includes the later dose', async () => {
    const res = await ctx.api.get('/medication-round', roundNurse, {
      from: new Date().toISOString(),
      to: new Date(Date.now() + 8 * 60 * MIN).toISOString(),
    });
    const ids = res.body.data.patients[0].doses.map((d: any) => d.administrationId);
    expect(ids).toContain(later.id);
    expect(res.body.data.totalDoses).toBe(3);
  });

  test('charted doses drop off the round', async () => {
    const order = await ctx.makeOrder(mine.encounter);
    const d = await ctx.makeDue(mine.encounter, order.id, new Date(Date.now() + 5 * MIN));
    await give(d.id, ctx.giveBody(mine.patient), roundNurse);
    const res = await ctx.api.get('/medication-round', roundNurse);
    expect(res.body.data.patients[0].doses.map((x: any) => x.administrationId)).not.toContain(d.id);
  });

  test('from must be before to', async () => {
    const now = new Date().toISOString();
    const res = await ctx.api.get('/medication-round', roundNurse, { from: now, to: now });
    expect(res.status).toBe(400);
  });

  test('invalid dates are rejected', async () => {
    expect((await ctx.api.get('/medication-round', roundNurse, { from: 'yesterday' })).status).toBe(400);
  });

  test('a nurse with no assignment gets an empty round', async () => {
    const key = `idle${uniq()}`;
    await ctx.makeUser(key, 'nurse', 'staff_nurse_ward');
    const res = await ctx.api.get('/medication-round', key);
    expect(res.status).toBe(200);
    expect(res.body.data.patients).toEqual([]);
  });

  test('high-alert and changed doses are flagged', async () => {
    const order = await ctx.makeOrder(mine.encounter, { name: 'Heparin 5000 units' });
    const d = await ctx.makeDue(mine.encounter, order.id, new Date(Date.now() + 15 * MIN), { changeFlag: true });
    const res = await ctx.api.get('/medication-round', roundNurse);
    const dose = res.body.data.patients[0].doses.find((x: any) => x.administrationId === d.id);
    expect(dose.highAlert).toBe(true);
    expect(dose.changeFlag).toBe(true);
  });
});

describe('Doctor changes and acknowledge-change', () => {
  test('acknowledging a changed dose sets change_ack_by / at', async () => {
    const { dose } = await dueDose({}, new Date(), { changeFlag: true });
    const res = await ctx.api.post(`/administrations/${dose.id}/acknowledge-change`, 'nurseA', {});
    expect(res.status).toBe(200);
    const row = await prisma.medicationAdministration.findUnique({ where: { id: dose.id } });
    expect(row?.changeAckBy).toBe(ctx.users.nurseA.id);
    expect(row?.changeAckAt).not.toBeNull();
  });

  test('acknowledging twice is idempotent', async () => {
    const { dose } = await dueDose({}, new Date(), { changeFlag: true });
    await ctx.api.post(`/administrations/${dose.id}/acknowledge-change`, 'nurseA', {});
    const res = await ctx.api.post(`/administrations/${dose.id}/acknowledge-change`, 'nurseA', {});
    expect(res.status).toBe(200);
    expect(res.body.data.alreadyAcknowledged).toBe(true);
  });

  test('a dose without a change has nothing to acknowledge', async () => {
    const { dose } = await dueDose();
    const res = await ctx.api.post(`/administrations/${dose.id}/acknowledge-change`, 'nurseA', {});
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NO_CHANGE_TO_ACKNOWLEDGE');
  });

  test('doctor modifies: assigned nurse gets an escalating alert, next-shift nurse a notification', async () => {
    const p = await patientOnBed();
    await ctx.assign('nurseB', [p.bed.id], { fromH: 8, toH: 16 });
    const order = await ctx.makeOrder(p.encounter);
    const replacement = await modifyMedicationOrder(ctx.hospitalId, order.id, ctx.users.doctor.id, { dose: '250', reason: 'Renal dose adjustment' });
    const alert = await prisma.alert.findFirst({ where: { hospitalId: ctx.hospitalId, sourceType: 'medication_order', sourceId: replacement.id } });
    expect(alert?.alertType).toBe('medication_modified');
    expect(alert?.toUserId).toBe(ctx.users.nurseA.id);
    expect(alert?.toRoleCode).toBe('assigned_nurse');
    const notif = await prisma.notification.findFirst({
      where: { userId: ctx.users.nurseB.id, type: 'ALERT_MEDICATION_MODIFIED', data: { path: ['alertId'], equals: alert!.id } },
    });
    expect(notif).not.toBeNull();
  });

  test('the replacement schedule carries change_flag and acknowledging it closes the alert', async () => {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter, { frequencyCode: 'QID' });
    const replacement = await modifyMedicationOrder(ctx.hospitalId, order.id, ctx.users.doctor.id, { dose: '250', reason: 'Dose reduced' });
    const due = await prisma.medicationAdministration.findFirst({ where: { medicationOrderId: replacement.id, status: 'due' } });
    expect(due?.changeFlag).toBe(true);
    const res = await ctx.api.post(`/administrations/${due!.id}/acknowledge-change`, 'nurseA', { note: 'Seen new dose' });
    expect(res.status).toBe(200);
    const alert = await prisma.alert.findFirst({ where: { sourceId: replacement.id, alertType: 'medication_modified' } });
    expect(alert?.status).toBe('acknowledged');
    expect(alert?.acknowledgedBy).toBe(ctx.users.nurseA.id);
  });

  test('old due doses of a modified order are cancelled', async () => {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter);
    const old = await ctx.makeDue(p.encounter, order.id, new Date(Date.now() + 60 * MIN));
    await modifyMedicationOrder(ctx.hospitalId, order.id, ctx.users.doctor.id, { dose: '250', reason: 'Changed' });
    expect((await prisma.medicationAdministration.findUnique({ where: { id: old.id } }))?.status).toBe('cancelled');
  });

  test('doctor stops: assigned nurse alerted, due doses cancelled', async () => {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter);
    const d = await ctx.makeDue(p.encounter, order.id, new Date(Date.now() + 60 * MIN));
    await stopMedicationOrder(ctx.hospitalId, order.id, ctx.users.doctor.id, { reason: 'Rash' });
    const alert = await prisma.alert.findFirst({ where: { sourceId: order.id, alertType: 'medication_stopped' } });
    expect(alert?.toUserId).toBe(ctx.users.nurseA.id);
    expect((await prisma.medicationAdministration.findUnique({ where: { id: d.id } }))?.status).toBe('cancelled');
  });

  test('doctor holds: assigned nurse alerted', async () => {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter);
    await holdMedicationOrder(ctx.hospitalId, order.id, ctx.users.doctor.id, { reason: 'NPO for scope' });
    const alert = await prisma.alert.findFirst({ where: { sourceId: order.id, alertType: 'medication_held' } });
    expect(alert?.toUserId).toBe(ctx.users.nurseA.id);
  });

  test('OPD orders do not alert ward nurses', async () => {
    const { patient, encounter } = await ctx.makeEncounter({ encounterType: 'opd', status: 'in_consultation' });
    const order = await ctx.makeOrder(encounter, { context: 'opd' });
    await stopMedicationOrder(ctx.hospitalId, order.id, ctx.users.doctor.id, { reason: 'Not needed' });
    expect(await prisma.alert.count({ where: { sourceId: order.id } })).toBe(0);
    expect(patient.id).toBeTruthy();
  });

  test('a stopped order’s dose can no longer be given', async () => {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter);
    const d = await ctx.makeDue(p.encounter, order.id);
    await stopMedicationOrder(ctx.hospitalId, order.id, ctx.users.doctor.id, { reason: 'Stopped' });
    const res = await give(d.id, ctx.giveBody(p.patient));
    expect(res.status).toBe(409);
  });
});

describe('Awaiting pharmacy (POST /administrations/:id/awaiting-pharmacy)', () => {
  let pharmacy: any;
  let item: any;

  beforeAll(async () => {
    pharmacy = await prisma.location.create({
      data: { hospitalId: ctx.hospitalId, locationType: 'store', code: `PH-${uniq()}`, name: `Pharmacy ${uniq()}`, status: 'active' },
    });
    item = await prisma.item.create({
      data: { hospitalId: ctx.hospitalId, itemType: 'drug', code: `AMX-${uniq()}`, name: 'Amoxicillin 500mg', category: 'antibiotic', unit: 'cap' },
    });
  });

  test('raises an urgent indent line linked to the order', async () => {
    const { dose, order } = await dueDose({ drugCode: item.code }, new Date(Date.now() + 60 * MIN));
    const res = await ctx.api.post(`/administrations/${dose.id}/awaiting-pharmacy`, 'nurseA', {
      fromLocationId: ctx.ward.id,
      toLocationId: pharmacy.id,
      quantity: 3,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.awaitingPharmacy).toBe(true);
    const docs = await prisma.stockDocument.findMany({ where: { hospitalId: ctx.hospitalId, docType: 'requisition' } });
    const doc = docs.find((d) => (d.lines as any[]).some((l) => l.medicationOrderId === order.id));
    expect(doc).toBeDefined();
    expect((doc!.totals as any).priority).toBe('urgent');
    expect((doc!.lines as any[])[0].qty).toBe(3);
  });

  test('an overdue dose raises a STAT indent', async () => {
    const { dose, order } = await dueDose({ drugCode: item.code }, new Date(Date.now() - 10 * MIN));
    await ctx.api.post(`/administrations/${dose.id}/awaiting-pharmacy`, 'nurseA', { fromLocationId: ctx.ward.id, toLocationId: pharmacy.id });
    const docs = await prisma.stockDocument.findMany({ where: { hospitalId: ctx.hospitalId, docType: 'requisition' } });
    const doc = docs.find((d) => (d.lines as any[]).some((l) => l.medicationOrderId === order.id));
    expect((doc!.totals as any).priority).toBe('stat');
  });

  test('the MAR shows the dose as awaiting pharmacy', async () => {
    const { dose, encounter } = await dueDose({ drugCode: item.code }, new Date(Date.now() + 30 * MIN));
    await ctx.api.post(`/administrations/${dose.id}/awaiting-pharmacy`, 'nurseA', { fromLocationId: ctx.ward.id, toLocationId: pharmacy.id });
    const mar = await ctx.api.get(`/encounters/${encounter.id}/mar`, 'nurseA');
    const row = mar.body.data.scheduledDoses.find((d: any) => d.id === dose.id);
    expect(row.awaitingPharmacy).toBe(true);
  });

  test('a medicine not in the stock master needs itemId', async () => {
    const { dose } = await dueDose({ drugCode: null });
    const res = await ctx.api.post(`/administrations/${dose.id}/awaiting-pharmacy`, 'nurseA', { fromLocationId: ctx.ward.id, toLocationId: pharmacy.id });
    expect(res.status).toBe(400);
  });

  test('itemId can be given explicitly', async () => {
    const { dose } = await dueDose({ drugCode: null });
    const res = await ctx.api.post(`/administrations/${dose.id}/awaiting-pharmacy`, 'nurseA', {
      fromLocationId: ctx.ward.id,
      toLocationId: pharmacy.id,
      itemId: item.id,
    });
    expect(res.status).toBe(201);
  });

  test('a charted dose cannot be marked awaiting pharmacy', async () => {
    const { dose, patient } = await dueDose({ drugCode: item.code });
    await give(dose.id, ctx.giveBody(patient));
    const res = await ctx.api.post(`/administrations/${dose.id}/awaiting-pharmacy`, 'nurseA', { fromLocationId: ctx.ward.id, toLocationId: pharmacy.id });
    expect(res.status).toBe(409);
  });

  test('store locations are required', async () => {
    const { dose } = await dueDose({ drugCode: item.code });
    expect((await ctx.api.post(`/administrations/${dose.id}/awaiting-pharmacy`, 'nurseA', {})).status).toBe(400);
  });
});

describe('Corrections (B12)', () => {
  const correct = (id: string, body: Record<string, any>) => ctx.api.post(`/administrations/${id}/correct`, 'nurseA', body);

  test('a correction creates a new row linked to the original; the original stays given and is marked corrected', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    const res = await correct(dose.id, { status: 'given', doseGiven: '250', correctionReason: 'Wrong strength documented' });
    expect(res.status).toBe(200);
    const fresh = await prisma.medicationAdministration.findUnique({ where: { id: res.body.data.correctedAdministrationId } });
    expect(fresh?.correctionOfId).toBe(dose.id);
    expect(fresh?.doseGiven).toBe('250');
    const original = await prisma.medicationAdministration.findUnique({ where: { id: dose.id } });
    expect(original?.status).toBe('given');
    expect(original?.correctionReason).toContain('Wrong strength documented');
  });

  test('a corrected record cannot be corrected again', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    await correct(dose.id, { status: 'given', doseGiven: '250', correctionReason: 'First correction' });
    const res = await correct(dose.id, { status: 'not_given', correctionReason: 'Second correction' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ALREADY_CORRECTED');
  });

  test('the latest record can be corrected', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    const first = await correct(dose.id, { status: 'given', doseGiven: '250', correctionReason: 'First correction' });
    const res = await correct(first.body.data.correctedAdministrationId, { status: 'given', doseGiven: '500', correctionReason: 'Back to full dose' });
    expect(res.status).toBe(200);
  });

  test('two concurrent corrections of one record: exactly one succeeds', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    const [a, b] = await Promise.all([
      correct(dose.id, { status: 'given', doseGiven: '250', correctionReason: 'Concurrent one' }),
      correct(dose.id, { status: 'given', doseGiven: '300', correctionReason: 'Concurrent two' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });

  test('a due dose has nothing to correct', async () => {
    const { dose } = await dueDose();
    const res = await correct(dose.id, { status: 'given', correctionReason: 'Nothing charted' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOTHING_TO_CORRECT');
  });

  test('a reason of at least 5 characters is required', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    expect((await correct(dose.id, { status: 'given', correctionReason: 'oops' })).status).toBe(400);
  });

  test('a not-given dose can be corrected to given', async () => {
    const { dose } = await dueDose();
    await ctx.api.post(`/administrations/${dose.id}/not-given`, 'nurseA', { status: 'not_given', reason: 'Charted on wrong patient' });
    const res = await correct(dose.id, { status: 'given', doseGiven: '500', correctionReason: 'Was given, charted wrongly' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('given');
  });

  test('the MAR shows the original as superseded', async () => {
    const { dose, patient, encounter } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    await correct(dose.id, { status: 'given', doseGiven: '250', correctionReason: 'Strength fix' });
    const mar = await ctx.api.get(`/encounters/${encounter.id}/mar`, 'nurseA');
    expect(mar.body.data.scheduledDoses.find((d: any) => d.id === dose.id).superseded).toBe(true);
  });

  test('it is audited', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    const res = await correct(dose.id, { status: 'given', doseGiven: '250', correctionReason: 'Audit me' });
    expect(await prisma.auditLog.findFirst({ where: { action: 'nurse.medication.corrected', entityId: res.body.data.correctedAdministrationId } })).not.toBeNull();
  });
});

describe('MAR chart overdue flag (B16)', () => {
  test('a dose 20 min late is not overdue; 45 min late is (30 min window)', async () => {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter, { frequencyCode: 'STAT' });
    const recent = await ctx.makeDue(p.encounter, order.id, new Date(Date.now() - 20 * MIN));
    const old = await ctx.makeDue(p.encounter, order.id, new Date(Date.now() - 45 * MIN));
    const res = await ctx.api.get(`/encounters/${p.encounter.id}/mar`, 'nurseA');
    const doses = res.body.data.scheduledDoses;
    expect(doses.find((d: any) => d.id === recent.id).isOverdue).toBe(false);
    expect(doses.find((d: any) => d.id === old.id).isOverdue).toBe(true);
  });

  test('a changed dose shows changePendingAck until acknowledged', async () => {
    const { dose, encounter } = await dueDose({ frequencyCode: 'STAT' }, new Date(), { changeFlag: true });
    let mar = await ctx.api.get(`/encounters/${encounter.id}/mar`, 'nurseA');
    expect(mar.body.data.scheduledDoses.find((d: any) => d.id === dose.id).changePendingAck).toBe(true);
    await ctx.api.post(`/administrations/${dose.id}/acknowledge-change`, 'nurseA', {});
    mar = await ctx.api.get(`/encounters/${encounter.id}/mar`, 'nurseA');
    expect(mar.body.data.scheduledDoses.find((d: any) => d.id === dose.id).changePendingAck).toBe(false);
  });
});

describe('PRN (POST /encounters/:id/prn)', () => {
  const prnBody = (patient: any, orderId: string, extra: Record<string, any> = {}) => ({
    medicationOrderId: orderId,
    reason: 'Pain 7/10',
    doseGiven: '1',
    doseUnit: 'g',
    route: 'oral',
    identityMethod: 'scan',
    scannedValue: patient.patientNo,
    ...extra,
  });

  async function prnSetup(overrides: Record<string, any> = {}) {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter, { orderKind: 'prn', name: 'Paracetamol 1g', frequencyCode: 'SOS', ...overrides });
    return { ...p, order };
  }

  test('gives a PRN dose with a linked re-assessment task numbered from the task sequence', async () => {
    const { encounter, patient, order } = await prnSetup();
    const res = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id));
    expect(res.status).toBe(201);
    const task = await prisma.task.findFirst({ where: { sourceType: 'medication_administration', sourceId: res.body.data.administrationId } });
    expect(task?.status).toBe('pending');
    expect(task?.taskNo).not.toMatch(/^PRN-/);
  });

  test('the /mar/prn alias works', async () => {
    const { encounter, patient, order } = await prnSetup();
    const res = await ctx.api.post(`/encounters/${encounter.id}/mar/prn`, 'nurseA', prnBody(patient, order.id));
    expect(res.status).toBe(201);
  });

  test('identity is required', async () => {
    const { encounter, patient, order } = await prnSetup();
    const res = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id, { identityMethod: undefined }));
    expect(res.status).toBe(400);
  });

  test('wrong wristband is refused', async () => {
    const { encounter, patient, order } = await prnSetup();
    const res = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id, { scannedValue: 'X' }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PATIENT_MISMATCH');
  });

  test('the maximum per 24 h is enforced', async () => {
    const { encounter, patient, order } = await prnSetup({ prnMaxPerDay: 2 });
    for (let i = 0; i < 2; i++) {
      expect((await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id))).status).toBe(201);
    }
    const res = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PRN_MAX_REACHED');
  });

  test('a scheduled order cannot be given as PRN', async () => {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter);
    const res = await ctx.api.post(`/encounters/${p.encounter.id}/prn`, 'nurseA', prnBody(p.patient, order.id));
    expect(res.status).toBe(404);
  });

  test('the indication (reason) is required', async () => {
    const { encounter, patient, order } = await prnSetup();
    expect((await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id, { reason: '' }))).status).toBe(400);
  });

  test('effect closes only that dose’s task (B15)', async () => {
    const { encounter, patient, order } = await prnSetup();
    const a = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id));
    const b = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id));
    const res = await ctx.api.post(`/administrations/${a.body.data.administrationId}/prn-effect`, 'nurseA', { effect: 'Pain 2/10' });
    expect(res.status).toBe(200);
    const ta = await prisma.task.findFirst({ where: { sourceId: a.body.data.administrationId } });
    const tb = await prisma.task.findFirst({ where: { sourceId: b.body.data.administrationId } });
    expect(ta?.status).toBe('done');
    expect(tb?.status).toBe('pending');
  });

  test('a nursing task titled like a PRN check is not closed by the effect', async () => {
    const { encounter, patient, order } = await prnSetup();
    const other = await prisma.task.create({
      data: { hospitalId: ctx.hospitalId, taskNo: `T-${uniq()}`, taskType: 'nursing', title: 'Assess PRN Effect: manual', encounterId: encounter.id, patientId: patient.id, status: 'pending' },
    });
    const a = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id));
    await ctx.api.post(`/administrations/${a.body.data.administrationId}/prn-effect`, 'nurseA', { effect: 'Relieved' });
    expect((await prisma.task.findUnique({ where: { id: other.id } }))?.status).toBe('pending');
  });

  test('effect can be recorded once', async () => {
    const { encounter, patient, order } = await prnSetup();
    const a = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id));
    await ctx.api.post(`/administrations/${a.body.data.administrationId}/prn-effect`, 'nurseA', { effect: 'Relieved' });
    const res = await ctx.api.post(`/administrations/${a.body.data.administrationId}/prn-effect`, 'nurseA', { effect: 'Again' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PRN_EFFECT_ALREADY_RECORDED');
  });

  test('effect on a scheduled dose is refused', async () => {
    const { dose, patient } = await dueDose();
    await give(dose.id, ctx.giveBody(patient));
    const res = await ctx.api.post(`/administrations/${dose.id}/prn-effect`, 'nurseA', { effect: 'Not a PRN' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('NOT_A_PRN_DOSE');
  });

  test('effect time before the dose is refused', async () => {
    const { encounter, patient, order } = await prnSetup();
    const a = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id));
    const res = await ctx.api.post(`/administrations/${a.body.data.administrationId}/prn-effect`, 'nurseA', {
      effect: 'Relieved',
      effectAt: new Date(Date.now() - 60 * MIN).toISOString(),
    });
    expect(res.status).toBe(400);
  });

  test('a high-alert PRN needs a double check', async () => {
    const { encounter, patient, order } = await prnSetup({ name: 'Insulin sliding scale' });
    const res = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SECOND_CHECK_REQUIRED');
  });

  test('a high-alert PRN with a double-check token is given', async () => {
    const { encounter, patient, order } = await prnSetup({ name: 'Insulin sliding scale' });
    const res = await ctx.api.post(`/encounters/${encounter.id}/prn`, 'nurseA', prnBody(patient, order.id, { confirmationToken: tokenFor('nurseA', 'witness', 'double_check') }));
    expect(res.status).toBe(201);
  });
});

describe('STAT (POST /encounters/:id/stat)', () => {
  const statBody = (patient: any, orderId: string, extra: Record<string, any> = {}) => ({
    medicationOrderId: orderId,
    doseGiven: '40',
    doseUnit: 'mg',
    route: 'IV',
    identityMethod: 'scan',
    scannedValue: patient.patientNo,
    ...extra,
  });

  async function statSetup(overrides: Record<string, any> = {}) {
    const p = await patientOnBed();
    const order = await ctx.makeOrder(p.encounter, { orderKind: 'stat', name: 'Furosemide 40mg', frequencyCode: 'STAT', ...overrides });
    return { ...p, order };
  }

  test('gives the STAT dose and completes the order', async () => {
    const { encounter, patient, order } = await statSetup();
    const res = await ctx.api.post(`/encounters/${encounter.id}/stat`, 'nurseA', statBody(patient, order.id));
    expect(res.status).toBe(201);
    expect((await prisma.medicationOrder.findUnique({ where: { id: order.id } }))?.status).toBe('completed');
  });

  test('a second STAT on the same order is refused', async () => {
    const { encounter, patient, order } = await statSetup();
    await ctx.api.post(`/encounters/${encounter.id}/stat`, 'nurseA', statBody(patient, order.id));
    const res = await ctx.api.post(`/encounters/${encounter.id}/stat`, 'nurseA', statBody(patient, order.id));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('ORDER_NOT_ACTIVE');
  });

  test('concurrent STATs: exactly one dose recorded', async () => {
    const { encounter, patient, order } = await statSetup();
    const [a, b] = await Promise.all([
      ctx.api.post(`/encounters/${encounter.id}/stat`, 'nurseA', statBody(patient, order.id)),
      ctx.api.post(`/encounters/${encounter.id}/stat`, 'nurseA', statBody(patient, order.id)),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await prisma.medicationAdministration.count({ where: { medicationOrderId: order.id, kind: 'stat' } })).toBe(1);
  });

  test('the /mar/stat alias works', async () => {
    const { encounter, patient, order } = await statSetup();
    expect((await ctx.api.post(`/encounters/${encounter.id}/mar/stat`, 'nurseA', statBody(patient, order.id))).status).toBe(201);
  });

  test('identity is required', async () => {
    const { encounter, patient, order } = await statSetup();
    expect((await ctx.api.post(`/encounters/${encounter.id}/stat`, 'nurseA', statBody(patient, order.id, { identityMethod: undefined }))).status).toBe(400);
  });

  test('a STAT not supplied by pharmacy is refused on the ward', async () => {
    const { encounter, patient, order } = await statSetup({ pharmacyStatus: 'pending' });
    const res = await ctx.api.post(`/encounters/${encounter.id}/stat`, 'nurseA', statBody(patient, order.id));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('AWAITING_PHARMACY');
  });

  test('a high-alert STAT with a witness token (wrong purpose) is refused and the order stays open', async () => {
    const { encounter, patient, order } = await statSetup({ name: 'Potassium chloride 20 mEq' });
    const res = await ctx.api.post(`/encounters/${encounter.id}/stat`, 'nurseA', statBody(patient, order.id, { confirmationToken: tokenFor('nurseA', 'witness', 'witness') }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_WRONG_PURPOSE');
    expect((await prisma.medicationOrder.findUnique({ where: { id: order.id } }))?.status).toBe('signed');
  });
});
