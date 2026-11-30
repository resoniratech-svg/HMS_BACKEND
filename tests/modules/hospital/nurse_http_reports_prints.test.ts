jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Prints (GET /encounters/:id/prints/:template), downtime copies (GET /downtime/ward-list|mar) and downtime
// back-entry (POST /downtime/back-entry): paper doses go through the normal give / not-given guards.
import fs from 'fs';
import path from 'path';
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';
import { runNurseDowntimeSnapshots, downtimeDir } from '../../../src/jobs/hospital/nurseScheduledJobs';

const MIN = 60000;
const HOUR = 3600000;

let ctx: NurseFixture;
let hospitalId: string;

beforeAll(async () => {
  ctx = await createNurseHttpFixture();
  hospitalId = ctx.hospitalId;
}, 120000);

afterAll(async () => {
  fs.rmSync(path.dirname(downtimeDir(hospitalId, 'x')), { recursive: true, force: true });
  await ctx.cleanup();
});

const binary = (req: any) =>
  req.buffer(true).parse((r: any, cb: any) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });

const print = (template: string, who = 'nurseA', encounterId = ctx.encounter.id) =>
  binary(ctx.api.get(`/encounters/${encounterId}/prints/${template}`, who));

const isPdf = (res: any) => {
  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toBe('application/pdf');
  expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
};

describe('prints', () => {
  test('24 h MAR prints for the assigned nurse', async () => {
    isPdf(await print('mar'));
  });

  test('ward list prints the ward of the patient', async () => {
    const res = await print('ward-list');
    isPdf(res);
    expect(res.headers['content-disposition']).toContain(ctx.ward.id);
  });

  test('belongings receipt is 404 until belongings are recorded, then prints', async () => {
    expect((await print('belongings')).status).toBe(404);
    await prisma.clinicalNote.create({
      data: {
        hospitalId, patientId: ctx.patient.id, encounterId: ctx.encounter.id, noteType: 'belongings', authorId: ctx.users.nurseA.id,
        authorRole: 'nurse', status: 'signed', signedAt: new Date(),
        content: { recipientName: 'Lakshmi', relationship: 'Wife', idProofType: 'Aadhaar', idProofNumber: 'XXXX1234', items: [{ category: 'jewellery', description: 'Gold ring', count: 1 }] },
      },
    });
    isPdf(await print('belongings'));
  });

  test('body handover is 404 until recorded, then prints (both template spellings)', async () => {
    expect((await print('body-handover')).status).toBe(404);
    await prisma.clinicalNote.create({
      data: {
        hospitalId, patientId: ctx.patient.id, encounterId: ctx.encounter.id, noteType: 'body_handover', authorId: ctx.users.nurseA.id,
        authorRole: 'nurse', status: 'signed', signedAt: new Date(),
        content: { destination: 'mortuary', releasedTo: 'Mortuary attendant', relationshipOrRole: 'Staff', deathCertificateHanded: false },
      },
    });
    isPdf(await print('body-handover'));
    isPdf(await print('body_handover'));
  });

  test('handover sheet is 404 without a handover, then prints the latest one for the patient', async () => {
    expect((await print('handover')).status).toBe(404);
    await prisma.handover.create({
      data: {
        hospitalId, scope: 'nurse_shift', fromUserId: ctx.users.nurseA.id, encounterId: ctx.encounter.id,
        content: { patients: [{ patientName: ctx.patient.fullName, situation: 'Stable' }] },
      },
    });
    isPdf(await print('handover'));
  });

  test('a shift handover listing the patient is found too', async () => {
    const bed = await ctx.makeBed();
    const { encounter } = await ctx.makeEncounter({ bedId: bed.id });
    await ctx.assign('nurseA', [bed.id]);
    await prisma.handover.create({
      data: {
        hospitalId, scope: 'nurse_shift', fromUserId: ctx.users.nurseA.id, wardIds: [ctx.ward.id],
        content: { patients: [{ encounterId: encounter.id, situation: 'Post-op day 1' }] },
      },
    });
    isPdf(await print('handover', 'nurseA', encounter.id));
  });

  test('an unknown template is 404', async () => {
    const res = await print('discharge-card');
    expect(res.status).toBe(404);
  });

  test('a nurse not assigned to the patient cannot print', async () => {
    expect((await print('mar', 'nurseB')).status).toBe(403);
  });
});

describe('downtime copies', () => {
  test('ward is required', async () => {
    expect((await ctx.api.get('/downtime/ward-list', 'nurseA')).status).toBe(400);
  });

  test('an unknown ward is 404', async () => {
    expect((await ctx.api.get('/downtime/mar', 'nurseA', { ward: ctx.beds[0].id })).status).toBe(404);
  });

  test('without a snapshot the ward list and MAR are generated live', async () => {
    const list = await binary(ctx.api.get('/downtime/ward-list', 'nurseA', { ward: ctx.ward.id }));
    isPdf(list);
    expect(list.headers['x-snapshot-at']).toBe('live');
    const mar = await binary(ctx.api.get('/downtime/mar', 'nurseA', { ward: ctx.ward.id }));
    isPdf(mar);
    expect(mar.headers['x-snapshot-at']).toBe('live');
  });

  test('after the hourly job the latest snapshot file is served', async () => {
    await runNurseDowntimeSnapshots(new Date(), hospitalId);
    for (const kind of ['ward-list', 'mar']) {
      const res = await binary(ctx.api.get(`/downtime/${kind}`, 'nurseA', { ward: ctx.ward.id }));
      isPdf(res);
      expect(res.headers['x-snapshot-file']).toMatch(new RegExp(`-${kind}\\.pdf$`));
      expect(Number.isNaN(Date.parse(res.headers['x-snapshot-at']))).toBe(false);
    }
  });
});

describe('downtime back-entry', () => {
  const paper = (minutesAgo: number) => new Date(Date.now() - minutesAgo * MIN).toISOString();
  const backEntry = (body: Record<string, any>, who = 'nurseA') => ctx.api.post('/downtime/back-entry', who, body);
  const entry = (o: Record<string, any> = {}) => ({ encounterId: ctx.encounter.id, downtimeReason: 'HIS outage 02:00-04:00', ...o });

  async function dueDose(dueMinutesAgo: number, orderOverrides: Record<string, any> = {}) {
    const order = await ctx.makeOrder(ctx.encounter, orderOverrides);
    const dose = await ctx.makeDue(ctx.encounter, order.id, new Date(Date.now() - dueMinutesAgo * MIN));
    return { order, dose };
  }

  test('a paper dose matched by order is recorded as given with the paper time', async () => {
    const { order, dose } = await dueDose(120);
    const res = await backEntry(entry({ medications: [{ medicationOrderId: order.id, doseGiven: '500', doseUnit: 'mg', route: 'oral', givenAt: paper(115) }] }));
    expect(res.status).toBe(201);
    expect(res.body.results[0].items[0]).toMatchObject({ kind: 'medication', ok: true, id: dose.id });
    const row = await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: dose.id } });
    expect(row.status).toBe('given');
    expect(row.downtimeEntry).toBe(true);
    expect(row.givenBy).toBe(ctx.users.nurseA.id);
    expect(Math.abs(row.givenAt!.getTime() - Date.parse(paper(115)))).toBeLessThan(5000);
  });

  test('the due dose nearest to the paper time is the one charted', async () => {
    const order = await ctx.makeOrder(ctx.encounter);
    const early = await ctx.makeDue(ctx.encounter, order.id, new Date(Date.now() - 8 * HOUR));
    const near = await ctx.makeDue(ctx.encounter, order.id, new Date(Date.now() - 3 * HOUR));
    await backEntry(entry({ medications: [{ medicationOrderId: order.id, doseGiven: '500', doseUnit: 'mg', route: 'oral', givenAt: paper(175), reason: 'Given during outage' }] }));
    expect((await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: near.id } })).status).toBe('given');
    expect((await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: early.id } })).status).toBe('due');
  });

  test('a paper dose matched by administration id is recorded', async () => {
    const { dose } = await dueDose(60);
    const res = await backEntry(entry({ medications: [{ administrationId: dose.id, doseGiven: '500', doseUnit: 'mg', route: 'oral', givenAt: paper(58) }] }));
    expect(res.status).toBe(201);
    expect((await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: dose.id } })).status).toBe('given');
  });

  test('a dose not given on paper is recorded with its reason and raises no live alert', async () => {
    const { dose } = await dueDose(90);
    const res = await backEntry(entry({ medications: [{ administrationId: dose.id, status: 'refused', reason: 'Patient refused tablets', givenAt: paper(85) }] }));
    expect(res.status).toBe(201);
    const row = await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: dose.id } });
    expect(row.status).toBe('refused');
    expect(row.downtimeEntry).toBe(true);
    expect(await prisma.alert.count({ where: { hospitalId, alertType: 'dose_not_given', sourceId: dose.id } })).toBe(0);
  });

  test('a late paper dose without a reason is rejected by the late-dose guard and the dose stays due', async () => {
    const { dose } = await dueDose(180);
    const res = await backEntry(entry({ medications: [{ administrationId: dose.id, doseGiven: '500', doseUnit: 'mg', route: 'oral', givenAt: paper(60) }] }));
    expect(res.status).toBe(207);
    expect(res.body.results[0].items[0]).toMatchObject({ ok: false, error: { code: 'LATE_REASON_REQUIRED' } });
    expect((await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: dose.id } })).status).toBe('due');
  });

  test('a late paper dose with a reason is recorded as late', async () => {
    const { dose } = await dueDose(180);
    await backEntry(entry({ medications: [{ administrationId: dose.id, doseGiven: '500', doseUnit: 'mg', route: 'oral', givenAt: paper(60), reason: 'Patient was in OT' }] }));
    expect((await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: dose.id } })).status).toBe('late');
  });

  test('a high-alert drug without the double-check token is rejected', async () => {
    const { dose } = await dueDose(30, { name: 'Insulin Regular 100IU/ml', dose: '6', doseUnit: 'units', route: 'subcutaneous' });
    const res = await backEntry(entry({ medications: [{ administrationId: dose.id, doseGiven: '6', doseUnit: 'units', route: 'subcutaneous', givenAt: paper(28) }] }));
    expect(res.body.results[0].items[0].ok).toBe(false);
    expect((await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: dose.id } })).status).toBe('due');
  });

  test('an order that is no longer active is rejected', async () => {
    const order = await ctx.makeOrder(ctx.encounter, { status: 'stopped' });
    const res = await backEntry(entry({ medications: [{ medicationOrderId: order.id, doseGiven: '500', doseUnit: 'mg', route: 'oral', givenAt: paper(30) }] }));
    expect(res.body.results[0].items[0].error.code).toBe('ORDER_NOT_ACTIVE');
  });

  test('an order with no due dose near the paper time is rejected', async () => {
    const order = await ctx.makeOrder(ctx.encounter);
    const res = await backEntry(entry({ medications: [{ medicationOrderId: order.id, doseGiven: '500', doseUnit: 'mg', route: 'oral', givenAt: paper(30) }] }));
    expect(res.body.results[0].items[0].error.code).toBe('NO_MATCHING_DOSE');
  });

  test('a dose of another encounter is rejected', async () => {
    const bed = await ctx.makeBed();
    const other = await ctx.makeEncounter({ bedId: bed.id });
    const order = await ctx.makeOrder(other.encounter);
    const dose = await ctx.makeDue(other.encounter, order.id, new Date(Date.now() - 30 * MIN));
    const res = await backEntry(entry({ medications: [{ administrationId: dose.id, doseGiven: '500', doseUnit: 'mg', route: 'oral', givenAt: paper(28) }] }));
    expect(res.body.results[0].items[0].error.code).toBe('DOSE_NOT_FOUND');
  });

  test('a dose already charted cannot be back-entered again', async () => {
    const { dose } = await dueDose(40);
    const item = { administrationId: dose.id, doseGiven: '500', doseUnit: 'mg', route: 'oral', givenAt: paper(38) };
    await backEntry(entry({ medications: [item] }));
    const res = await backEntry(entry({ medications: [item] }));
    expect(res.body.results[0].items[0].error.code).toBe('DOSE_ALREADY_CHARTED');
  });

  test('paper vitals are stored as one downtime set and never alert', async () => {
    const at = paper(45);
    const res = await backEntry(entry({ observations: [{ obsType: 'spo2', valueNum: 85, recordedAt: at }, { obsType: 'pulse', valueNum: 130, recordedAt: at }] }));
    expect(res.status).toBe(201);
    const ids = res.body.results[0].items[0].id as string[];
    const rows = await prisma.observation.findMany({ where: { id: { in: ids.map((i) => BigInt(i)) } } });
    expect(rows.filter((r) => ['spo2', 'pulse'].includes(r.obsType))).toHaveLength(2);
    expect(rows.every((r) => r.downtimeEntry)).toBe(true);
    expect(new Set(rows.map((r) => r.setId)).size).toBe(1);
    expect(await prisma.alert.count({ where: { hospitalId, alertType: 'vital_abnormal', encounterId: ctx.encounter.id } })).toBe(0);
  });

  test('a vital outside the physiological range is rejected for that set only', async () => {
    const res = await backEntry(entry({
      observations: [
        { obsType: 'pulse', valueNum: 400, recordedAt: paper(50) },
        { obsType: 'temp', valueNum: 37.2, recordedAt: paper(40) },
      ],
    }));
    expect(res.status).toBe(207);
    const items = res.body.results[0].items;
    expect(items.find((i: any) => i.index === 0)).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(items.find((i: any) => i.index === 1).ok).toBe(true);
  });

  test('a non-vital reading (intake) is stored as a downtime observation', async () => {
    const res = await backEntry(entry({ observations: [{ obsType: 'intake', valueNum: 250, unit: 'ml', recordedAt: paper(70) }] }));
    const row = await prisma.observation.findFirstOrThrow({ where: { id: BigInt(res.body.results[0].items[0].id) } });
    expect(row.obsType).toBe('intake');
    expect(row.downtimeEntry).toBe(true);
    expect(row.note).toContain('[DOWNTIME]');
  });

  test('a paper note applies at the paper time and is flagged', async () => {
    const at = paper(100);
    const res = await backEntry(entry({ clinicalNotes: [{ noteType: 'nursing_note', freeText: 'Patient slept well', recordedAt: at }] }));
    const note = await prisma.clinicalNote.findUniqueOrThrow({ where: { id: res.body.results[0].items[0].id } });
    expect(note.downtimeEntry).toBe(true);
    expect(note.appliesAt.toISOString()).toBe(new Date(at).toISOString());
    expect(note.writtenAt.getTime()).toBeGreaterThan(note.appliesAt.getTime());
    expect(note.authorId).toBe(ctx.users.nurseA.id);
  });

  test('a nurse without access to the patient has the whole entry rejected', async () => {
    const res = await backEntry(entry({ clinicalNotes: [{ noteType: 'nursing_note', freeText: 'Should not save', recordedAt: paper(10) }] }), 'nurseB');
    expect(res.status).toBe(207);
    expect(res.body.results[0]).toMatchObject({ ok: false, error: { code: 'NURSE_ACCESS_DENIED' } });
    expect(await prisma.clinicalNote.count({ where: { hospitalId, freeText: { contains: 'Should not save' } } })).toBe(0);
  });

  test('a batch of entries reports each encounter separately', async () => {
    const bed = await ctx.makeBed();
    const second = await ctx.makeEncounter({ bedId: bed.id });
    await ctx.assign('nurseA', [bed.id]);
    const res = await backEntry({
      entries: [
        entry({ clinicalNotes: [{ noteType: 'nursing_note', freeText: 'Batch note one', recordedAt: paper(20) }] }),
        entry({ encounterId: second.encounter.id, clinicalNotes: [{ noteType: 'nursing_note', freeText: 'Batch note two', recordedAt: paper(20) }] }),
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.results.map((r: any) => r.encounterId)).toEqual([ctx.encounter.id, second.encounter.id]);
    expect(res.body.recorded).toBe(2);
  });

  test('a paper time in the future is a validation error', async () => {
    const res = await backEntry(entry({ clinicalNotes: [{ noteType: 'nursing_note', freeText: 'x', recordedAt: new Date(Date.now() + HOUR).toISOString() }] }));
    expect(res.status).toBe(400);
  });

  test('a not-given paper dose needs a reason', async () => {
    const { dose } = await dueDose(20);
    const res = await backEntry(entry({ medications: [{ administrationId: dose.id, status: 'held', givenAt: paper(18) }] }));
    expect(res.status).toBe(400);
  });

  test('the reconciliation log lists back-entered records', async () => {
    const res = await ctx.api.get('/downtime/audit-log', 'nurseA', { encounterId: ctx.encounter.id });
    expect(res.status).toBe(200);
    expect(res.body.totalDowntimeMedications).toBeGreaterThanOrEqual(3);
    expect(res.body.totalDowntimeNotes).toBeGreaterThanOrEqual(1);
    expect(res.body.totalDowntimeObservations).toBeGreaterThanOrEqual(2);
  });
});
