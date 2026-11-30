jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Nurse reports (Module 23): GET /reports/:report?ward=&from=&to=&format=json|csv|pdf. Known rows are seeded in
// ward R (and a few in ward O to prove the ward filter); totals must match them exactly.
import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, NURSE_API, uniq } from '../../helpers/nurseHttpFixture';
import { toDateOnly } from '../../../src/utils/dates';
import { NURSE_REPORTS } from '../../../src/modules/hospital/nurse/reports/nurseReports.service';

const MIN = 60000;
const HOUR = 3600000;
const istDate = (d: Date) => toDateOnly(d).toISOString().slice(0, 10);

let ctx: NurseFixture;
let hospitalId: string;
let wardR: { id: string };
let wardO: { id: string };
let icuWard: { id: string };
let e1: any;
let e2: any;
let p1: any;
const now = new Date();
// The range covers the last 6 hours even just after IST midnight
const range = { from: istDate(new Date(now.getTime() - 6 * HOUR)), to: istDate(now) };

const get = (report: string, query: Record<string, any> = {}, who = 'charge') =>
  ctx.api.get(`/reports/${report}`, who, { ...range, ...query });

beforeAll(async () => {
  ctx = await createNurseHttpFixture();
  hospitalId = ctx.hospitalId;
  const u = ctx.users;

  const R = await ctx.makeWard('Reports');
  wardR = R.ward;
  const bedsR = [await ctx.makeBed('available', R.room.id), await ctx.makeBed('available', R.room.id), await ctx.makeBed('available', R.room.id), await ctx.makeBed('available', R.room.id)];
  ({ encounter: e1, patient: p1 } = await ctx.makeEncounter({ bedId: bedsR[0].id }));
  ({ encounter: e2 } = await ctx.makeEncounter({ bedId: bedsR[1].id }));
  await prisma.patient.update({ where: { id: p1.id }, data: { fullName: 'Rao, "Anil"' } });

  const O = await ctx.makeWard('Other');
  wardO = O.ward;
  const bedO = await ctx.makeBed('available', O.room.id);
  const { encounter: e3 } = await ctx.makeEncounter({ bedId: bedO.id });

  // Doses on e1: on time, late, missed, pending, not given; one given dose in ward O
  const order = await ctx.makeOrder(e1);
  const at = (ms: number) => new Date(now.getTime() + ms);
  await ctx.makeDue(e1, order.id, at(-3 * HOUR), { status: 'given', givenAt: at(-3 * HOUR + 5 * MIN) });
  await ctx.makeDue(e1, order.id, at(-4 * HOUR), { status: 'late', givenAt: at(-3 * HOUR), reason: 'Patient in X-ray' });
  await ctx.makeDue(e1, order.id, at(-2 * HOUR));
  await ctx.makeDue(e1, order.id, at(-10 * MIN));
  await ctx.makeDue(e1, order.id, at(-5 * HOUR), { status: 'not_given', reason: 'Nil by mouth for procedure' });
  const orderO = await ctx.makeOrder(e3);
  await ctx.makeDue(e3, orderO.id, at(-1 * HOUR), { status: 'given', givenAt: at(-1 * HOUR) });

  // Vitals: one set for e1, none for e2
  const setId = (await prisma.$queryRaw<{ id: string }[]>`SELECT gen_random_uuid()::text AS id`)[0].id;
  for (const [obsType, valueNum] of [['pulse', 80], ['spo2', 97]] as const) {
    await prisma.observation.create({
      data: { hospitalId, patientId: e1.patientId, encounterId: e1.id, obsType, valueNum, setId, recordedAt: at(-1 * HOUR), recordedBy: u.nurseA.id, recordedRole: 'nurse' },
    });
  }
  // Intake / output on e1
  for (const [obsType, valueNum] of [['intake', 500], ['intake', 300], ['output', 200]] as const) {
    await prisma.observation.create({
      data: { hospitalId, patientId: e1.patientId, encounterId: e1.id, obsType, valueNum, unit: 'ml', recordedAt: at(-2 * HOUR), recordedBy: u.nurseA.id, recordedRole: 'nurse' },
    });
  }

  // Alerts: one acknowledged after 10 minutes, one critical still open
  await prisma.alert.create({
    data: { hospitalId, encounterId: e1.id, patientId: e1.patientId, alertType: 'vital_abnormal', level: 2, message: 'SpO2 88', status: 'acknowledged', createdAt: at(-60 * MIN), acknowledgedAt: at(-50 * MIN), toRoleCode: 'duty_doctor' },
  });
  await prisma.alert.create({
    data: { hospitalId, encounterId: e1.id, patientId: e1.patientId, alertType: 'critical_result', level: 3, message: 'K 6.8', status: 'open', createdAt: at(-30 * MIN), toRoleCode: 'assigned_nurse' },
  });

  // Handovers for ward R: one acknowledged in time, one overdue
  await prisma.handover.create({
    data: { hospitalId, scope: 'nurse_shift', fromUserId: u.nurseA.id, toUserId: u.nurseB.id, wardIds: [wardR.id], content: {}, createdAt: at(-2 * HOUR), ackDueAt: at(-105 * MIN), acknowledgedAt: at(-110 * MIN), acknowledgedBy: u.nurseB.id, status: 'acknowledged' },
  });
  await prisma.handover.create({
    data: { hospitalId, scope: 'nurse_shift', fromUserId: u.nurseB.id, wardIds: [wardR.id], content: {}, createdAt: at(-1 * HOUR), ackDueAt: at(-45 * MIN), status: 'pending' },
  });

  // Tasks on e1: done, overdue, carried over
  const task = (o: Record<string, any>) =>
    prisma.task.create({ data: { hospitalId, taskNo: `T-${uniq()}`, taskType: 'nursing', title: 'Turn patient', patientId: e1.patientId, encounterId: e1.id, ...o } });
  await task({ status: 'done', dueAt: at(-2 * HOUR) });
  await task({ status: 'pending', dueAt: at(-1 * HOUR) });
  await task({ status: 'pending', dueAt: at(-30 * MIN), carriedOverCount: 1, notDoneReason: 'Patient asleep' });

  // Incidents: fall + medication error in ward R, a fall in ward O
  const incident = (o: { incidentType: string; harmLevel: string } & Record<string, any>) =>
    prisma.incident.create({ data: { hospitalId, incidentNo: `INC-${uniq().slice(0, 10)}`, occurredAt: at(-90 * MIN), description: 'Seeded', reportedBy: u.nurseA.id, ...o } });
  await incident({ incidentType: 'fall', harmLevel: 'minor', locationId: wardR.id, encounterId: e1.id, patientId: e1.patientId });
  await incident({ incidentType: 'medication_error', harmLevel: 'none', locationId: wardR.id });
  await incident({ incidentType: 'fall', harmLevel: 'moderate', locationId: wardO.id, encounterId: e3.id, patientId: e3.patientId });

  // Devices: a stage 2 pressure sore, an overdue cannula, a catheter due later
  await prisma.patientDevice.create({ data: { hospitalId, patientId: e1.patientId, encounterId: e1.id, deviceType: 'pressure_sore', site: 'Sacrum', details: { stage: 2 } } });
  await prisma.patientDevice.create({ data: { hospitalId, patientId: e1.patientId, encounterId: e1.id, deviceType: 'iv_cannula', site: 'Left hand', reviewDueAt: at(-1 * HOUR) } });
  await prisma.patientDevice.create({ data: { hospitalId, patientId: e2.patientId, encounterId: e2.id, deviceType: 'urinary_catheter', reviewDueAt: at(1 * MIN) } });

  // ICU ward: one bed of type icu with a patient charted in two different hours
  const I = await ctx.makeWard('ICU');
  icuWard = I.ward;
  const icuBed = await ctx.makeBed('available', I.room.id, { bed_type_code: 'icu' });
  const { encounter: e4 } = await ctx.makeEncounter({ bedId: icuBed.id });
  for (const h of [1, 2]) {
    await prisma.observation.create({
      data: { hospitalId, patientId: e4.patientId, encounterId: e4.id, obsType: 'fio2', valueNum: 40, recordedAt: at(-h * HOUR - 5 * MIN), recordedBy: u.nurseA.id, recordedRole: 'nurse' },
    });
  }

  // Indent + return from ward R
  await prisma.stockDocument.create({ data: { hospitalId, docType: 'requisition', docNo: `IND-${uniq()}`, fromLocationId: wardR.id, lines: [{ itemId: null, qty: 2 }, { itemId: null, qty: 1 }], totals: { priority: 'urgent' }, status: 'submitted' } });
  await prisma.stockDocument.create({ data: { hospitalId, docType: 'return_to_store', docNo: `RET-${uniq()}`, fromLocationId: wardR.id, lines: [{ itemId: null, qty: 1 }], status: 'draft' } });

  // Controlled-drug registers for ward R today: one open, one with a discrepancy
  const drug = await prisma.item.create({ data: { hospitalId, itemType: 'drug', code: `FEN-${uniq()}`, name: 'Fentanyl 100mcg', category: 'narcotic', unit: 'amp', status: 'active' } });
  const today = toDateOnly(now);
  await prisma.controlledDrugRegister.create({ data: { hospitalId, wardId: wardR.id, itemId: drug.id, shiftDate: today, shiftName: 'Morning', openingBalance: 10, given: 2, closingBalance: 8, countedBalance: 7, discrepancy: -1, status: 'discrepancy' } });
  await prisma.controlledDrugRegister.create({ data: { hospitalId, wardId: wardR.id, itemId: drug.id, shiftDate: today, shiftName: 'Evening', openingBalance: 7 } });
}, 180000);

afterAll(async () => {
  await ctx.cleanup();
});

describe('every report in json, csv and pdf', () => {
  test.each(NURSE_REPORTS.map((r) => [r]))('%s as json returns columns, rows and totals', async (report) => {
    const res = await get(report, { ward: report === 'icu' ? icuWard.id : wardR.id });
    expect(res.status).toBe(200);
    expect(res.body.data.report).toBe(report);
    expect(res.body.data.ward.id).toBe(report === 'icu' ? icuWard.id : wardR.id);
    expect(res.body.data.columns.length).toBeGreaterThan(0);
    expect(Array.isArray(res.body.data.rows)).toBe(true);
    expect(typeof res.body.data.totals).toBe('object');
  });

  test.each(NURSE_REPORTS.map((r) => [r]))('%s as csv starts with the column header row', async (report) => {
    const [json, csv] = await Promise.all([get(report, { ward: wardR.id }), get(report, { ward: wardR.id, format: 'csv' })]);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    const lines = csv.text.trim().split('\r\n');
    expect(lines[0]).toBe(json.body.data.columns.map((c: any) => c.label).join(','));
    expect(lines).toHaveLength(json.body.data.rows.length + 1);
  });

  test.each(NURSE_REPORTS.map((r) => [r]))('%s as pdf is a PDF document', async (report) => {
    const res = await get(report, { ward: wardR.id, format: 'pdf' }).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('totals match the seeded rows', () => {
  test('census: ward R has 4 beds, 2 occupied', async () => {
    const t = (await get('census', { ward: wardR.id })).body.data.totals;
    expect(t).toMatchObject({ beds: 4, occupied: 2, available: 2, occupancyPct: 50 });
  });

  test('dose timeliness classifies on-time, late, missed, pending and not given', async () => {
    const t = (await get('dose-timeliness', { ward: wardR.id })).body.data.totals;
    expect(t).toMatchObject({ scheduled: 5, onTime: 1, late: 1, missed: 1, pending: 1, notGiven: 1, overdueWindowMinutes: 30, onTimePct: 33.3 });
  });

  test('dose timeliness without a ward filter includes ward O', async () => {
    const t = (await get('dose-timeliness')).body.data.totals;
    expect(t.scheduled).toBe(6);
    expect(t.onTime).toBe(2);
  });

  test('a date range before the seeded rows has no doses', async () => {
    const t = (await get('dose-timeliness', { ward: wardR.id, from: '2020-01-01', to: '2020-01-02' })).body.data.totals;
    expect(t.scheduled).toBe(0);
  });

  test('vitals compliance counts one recorded set across the two patients', async () => {
    const d = (await get('vitals-compliance', { ward: wardR.id })).body.data;
    expect(d.totals.patients).toBe(2);
    expect(d.totals.setsRecorded).toBe(1);
    const row = d.rows.find((r: any) => r.patientNo === p1.patientNo);
    expect(row.setsRecorded).toBe(1);
  });

  test('escalations: acknowledgement time and critical count', async () => {
    const t = (await get('escalations', { ward: wardR.id })).body.data.totals;
    expect(t).toMatchObject({ alerts: 2, acknowledged: 1, open: 1, critical: 1, avgMinutesToAck: 10, type_vital_abnormal: 1, type_critical_result: 1 });
  });

  test('handover rate: one in time, one overdue', async () => {
    const t = (await get('handover-rate', { ward: wardR.id })).body.data.totals;
    expect(t).toMatchObject({ handovers: 2, acknowledged: 1, onTime: 1, overdue: 1, ackRatePct: 50 });
  });

  test('handovers of another ward are not counted', async () => {
    expect((await get('handover-rate', { ward: wardO.id })).body.data.totals.handovers).toBe(0);
  });

  test('tasks: done, open, overdue and carried over', async () => {
    const d = (await get('tasks', { ward: wardR.id })).body.data;
    expect(d.totals).toMatchObject({ tasks: 3, done: 1, open: 2, overdueOpen: 2, carriedOver: 1 });
    expect(d.rows.some((r: any) => r.notDoneReason === 'Patient asleep')).toBe(true);
  });

  test('falls are filtered by ward', async () => {
    expect((await get('falls', { ward: wardR.id })).body.data.totals).toMatchObject({ falls: 1, harm_minor: 1 });
    expect((await get('falls', { ward: wardO.id })).body.data.totals).toMatchObject({ falls: 1, harm_moderate: 1 });
    expect((await get('falls')).body.data.totals.falls).toBe(2);
  });

  test('incidents count by type and harm', async () => {
    const t = (await get('incidents', { ward: wardR.id })).body.data.totals;
    expect(t).toMatchObject({ incidents: 2, open: 2, type_fall: 1, type_medication_error: 1, harm_none: 1, harm_minor: 1 });
  });

  test('pressure sores by stage', async () => {
    const d = (await get('pressure-sores', { ward: wardR.id })).body.data;
    expect(d.totals).toMatchObject({ newSores: 1, stage_2: 1 });
    expect(d.rows[0].site).toBe('Sacrum');
  });

  test('devices due: two due, one already overdue', async () => {
    const t = (await get('devices-due', { ward: wardR.id })).body.data.totals;
    expect(t).toMatchObject({ due: 2, overdueNow: 1 });
  });

  test('intake / output balance', async () => {
    const d = (await get('io', { ward: wardR.id })).body.data;
    expect(d.totals).toMatchObject({ patients: 1, intakeMl: 800, outputMl: 200, balanceMl: 600 });
  });

  test('ICU charting: hours charted for the ICU patient', async () => {
    const d = (await get('icu', { ward: icuWard.id })).body.data;
    expect(d.totals.patients).toBe(1);
    expect(d.rows[0].hoursCharted).toBe(2);
    expect(d.rows[0].ventilatorReadings).toBe(2);
  });

  test('ICU report without a ward finds patients in ICU-type beds only', async () => {
    const d = (await get('icu')).body.data;
    expect(d.totals.patients).toBe(1);
  });

  test('indents and returns of the ward', async () => {
    const d = (await get('indents', { ward: wardR.id })).body.data;
    expect(d.totals).toMatchObject({ indents: 1, returns: 1, priority_urgent: 1, status_submitted: 1, status_draft: 1 });
    expect(d.rows.find((r: any) => r.docType === 'requisition').lines).toBe(2);
  });

  test('controlled drugs: one open register, one discrepancy', async () => {
    const d = (await get('controlled-drugs', { ward: wardR.id })).body.data;
    expect(d.totals).toMatchObject({ registers: 2, open: 1, discrepancies: 1 });
    expect(d.rows.find((r: any) => r.status === 'discrepancy').discrepancy).toBe(-1);
  });
});

describe('request handling', () => {
  test('an unknown report is 404', async () => {
    const res = await get('no-such-report');
    expect(res.status).toBe(404);
    expect(res.body.code ?? res.body.error?.code).toBe('NOT_FOUND');
  });

  test('an unknown format is 400', async () => {
    expect((await get('census', { format: 'xlsx' })).status).toBe(400);
  });

  test('a malformed date is 400', async () => {
    expect((await get('census', { from: '26-10-2026' })).status).toBe(400);
  });

  test('to before from is 400', async () => {
    expect((await get('census', { from: '2026-10-10', to: '2026-10-01' })).status).toBe(400);
  });

  test('a ward of another hospital or a non-ward location is 404', async () => {
    expect((await get('census', { ward: ctx.beds[0].id })).status).toBe(404);
  });

  test('the legacy /reports/ward-census route still serves the census PDF', async () => {
    const res = await get('ward-census', { ward: wardR.id });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
  });

  test('json is the default format and the range defaults to today', async () => {
    const res = await ctx.api.get('/reports/census', 'charge');
    expect(res.status).toBe(200);
    expect(res.body.data.from).toBe(istDate(new Date()));
    expect(res.body.data.to).toBe(res.body.data.from);
  });

  test('csv cells with commas and quotes are escaped', async () => {
    const res = await get('census', { ward: wardR.id, format: 'csv' });
    expect(res.text).toContain('"Rao, ""Anil"""');
  });

  test('reports require authentication', async () => {
    expect((await request(app).get(`${NURSE_API}/reports/census`)).status).toBe(401);
  });
});
