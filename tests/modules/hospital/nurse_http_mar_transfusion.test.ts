jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Blood transfusion over HTTP (B9, B15): blood order, identity, unit checks (expiry, ABO / Rh), two checkers,
// vitals as observations, reaction stop with doctor alert, completion once.
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';
import { generateSecondPersonToken } from '../../../src/modules/hospital/nurse/common/secondPersonToken';

let ctx: NurseFixture;
const DAY = 86400000;
const vitals = { temp: 36.8, pulse: 78, bpSys: 122, bpDia: 78, rr: 16 };

const checker = (purpose = 'double_check', primary = 'nurseA') =>
  generateSecondPersonToken(ctx.hospitalId, ctx.users.witness.id, 'nurse', purpose, ctx.users[primary].id);

async function bloodPatient(bloodGroup: string | null = 'B+') {
  const bed = await ctx.makeBed();
  const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
  await ctx.assign('nurseA', [bed.id]);
  if (bloodGroup) await prisma.patient.update({ where: { id: patient.id }, data: { bloodGroup } });
  return { bed, patient, encounter };
}

async function bloodOrder(encounter: { id: string; patientId: string }, o: { status?: string; orderType?: string; clinical?: Record<string, unknown> } = {}) {
  return prisma.serviceOrder.create({
    data: {
      hospitalId: ctx.hospitalId,
      encounterId: encounter.id,
      patientId: encounter.patientId,
      orderNo: `BL-${uniq()}`.slice(0, 25),
      orderType: o.orderType ?? 'blood',
      serviceCode: 'BLOOD',
      serviceName: 'Packed red cells',
      orderedBy: ctx.users.doctor.id,
      status: o.status ?? 'placed',
      clinical: (o.clinical ?? {}) as any,
    },
  });
}

function startBody(patient: { patientNo: string }, orderId: string, extra: Record<string, any> = {}) {
  return {
    serviceOrderId: orderId,
    identityMethod: 'scan',
    scannedValue: patient.patientNo,
    unitBarcode: `U-${uniq()}`,
    donorBloodGroup: 'B+',
    componentType: 'PRBC',
    expiryDate: new Date(Date.now() + 10 * DAY).toISOString(),
    compatibilityConfirmed: true,
    secondNurseToken: checker(),
    baselineVitals: vitals,
    ...extra,
  };
}

const start = (encounterId: string, body: Record<string, any>) => ctx.api.post(`/encounters/${encounterId}/transfusions`, 'nurseA', body);

async function running() {
  const p = await bloodPatient();
  const order = await bloodOrder(p.encounter);
  const res = await start(p.encounter.id, startBody(p.patient, order.id));
  expect(res.status).toBe(201);
  return { ...p, order, id: res.body.data.administrationId as string };
}

const patch = (id: string, body: Record<string, any>, who = 'nurseA') => ctx.api.patch(`/transfusions/${id}`, who, body);

beforeAll(async () => {
  ctx = await createNurseHttpFixture();
}, 120000);

afterAll(async () => {
  await ctx.cleanup();
});

describe('Start: blood order of the encounter', () => {
  test('serviceOrderId is required', async () => {
    const p = await bloodPatient();
    const body: Record<string, any> = startBody(p.patient, 'x');
    delete body.serviceOrderId;
    expect((await start(p.encounter.id, body)).status).toBe(400);
  });

  test("another patient's blood order is refused", async () => {
    const p = await bloodPatient();
    const other = await bloodPatient();
    const order = await bloodOrder(other.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id));
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('BLOOD_ORDER_NOT_FOUND');
  });

  test('a lab order is not a blood order', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter, { orderType: 'lab' });
    const res = await start(p.encounter.id, startBody(p.patient, order.id));
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('BLOOD_ORDER_NOT_FOUND');
  });

  test.each(['cancelled', 'completed'])('a %s blood order is refused', async (status) => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter, { status });
    const res = await start(p.encounter.id, startBody(p.patient, order.id));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('BLOOD_ORDER_NOT_ACTIVE');
  });

  test('a unit of a different component than ordered is refused', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter, { clinical: { component: 'FFP' } });
    const res = await start(p.encounter.id, startBody(p.patient, order.id));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('COMPONENT_MISMATCH');
  });

  test('the started order moves to in_progress and the row links it', async () => {
    const t = await running();
    expect((await prisma.serviceOrder.findUnique({ where: { id: t.order.id } }))?.status).toBe('in_progress');
    expect((await prisma.medicationAdministration.findUnique({ where: { id: t.id } }))?.serviceOrderId).toBe(t.order.id);
  });

  test('a second unit can be given on the same open order', async () => {
    const t = await running();
    const res = await start(t.encounter.id, startBody(t.patient, t.order.id));
    expect(res.status).toBe(201);
  });
});

describe('Start: identity and checkers', () => {
  test('identity is required', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    expect((await start(p.encounter.id, startBody(p.patient, order.id, { identityMethod: undefined }))).status).toBe(400);
  });

  test('a wrong wristband stops the transfusion', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { scannedValue: 'UH-OTHER' }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('PATIENT_MISMATCH');
    expect(await prisma.medicationAdministration.count({ where: { encounterId: p.encounter.id, kind: 'transfusion' } })).toBe(0);
  });

  test('manual identification needs confirmation', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { identityMethod: 'manual', scannedValue: undefined }));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('IDENTITY_REQUIRED');
  });

  test('manual identification with confirmation starts the unit', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { identityMethod: 'manual', identityConfirmed: true }));
    expect(res.status).toBe(201);
  });

  test('two distinct checkers are recorded', async () => {
    const t = await running();
    const row = await prisma.medicationAdministration.findUnique({ where: { id: t.id } });
    expect((row?.transfusion as any).checkers).toEqual([ctx.users.nurseA.id, ctx.users.witness.id]);
    expect(row?.doubleCheckedBy).toBe(ctx.users.witness.id);
  });

  test('the nurse cannot be her own second checker', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const self = generateSecondPersonToken(ctx.hospitalId, ctx.users.nurseA.id, 'nurse', 'double_check', ctx.users.nurseA.id);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { secondNurseToken: self }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SAME_USER_REFUSED');
  });

  test('a witness token is the wrong kind of check', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { secondNurseToken: checker('witness') }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_WRONG_PURPOSE');
  });

  test("another nurse's confirmation cannot be used", async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { secondNurseToken: checker('double_check', 'nurseB') }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFIRM_TOKEN_NOT_YOURS');
  });

  test('compatibility must be confirmed', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { compatibilityConfirmed: false }));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('COMPATIBILITY_NOT_CONFIRMED');
  });

  test('an unassigned nurse cannot start a transfusion', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await ctx.api.post(`/encounters/${p.encounter.id}/transfusions`, 'nurseB', startBody(p.patient, order.id));
    expect(res.status).toBe(403);
  });
});

describe('Start: unit checks', () => {
  test('an expired unit is refused', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { expiryDate: new Date(Date.now() - 60000).toISOString() }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('BLOOD_UNIT_EXPIRED');
  });

  test('a unit already transfused cannot be used again', async () => {
    const t = await running();
    const row = await prisma.medicationAdministration.findUnique({ where: { id: t.id } });
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { unitBarcode: row!.batchNo }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('BLOOD_UNIT_ALREADY_USED');
  });

  test.each([
    // component, donor, recipient, compatible
    ['PRBC', 'O-', 'AB+', true],
    ['PRBC', 'O+', 'A+', true],
    ['PRBC', 'A+', 'O+', false],
    ['PRBC', 'B-', 'A-', false],
    ['PRBC', 'O+', 'O-', false],
    ['PRBC', 'AB-', 'AB+', true],
    ['WHOLE_BLOOD', 'A+', 'A+', true],
    ['WHOLE_BLOOD', 'O+', 'A+', false],
    ['FFP', 'AB+', 'O-', true],
    ['FFP', 'O+', 'A+', false],
    ['FFP', 'A-', 'A+', true],
    ['PLATELETS', 'A+', 'O+', true],
  ])('%s %s → recipient %s: compatible=%s', async (componentType, donor, recipient, ok) => {
    const p = await bloodPatient(recipient as string);
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { componentType, donorBloodGroup: donor }));
    if (ok) {
      expect(res.status).toBe(201);
    } else {
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('BLOOD_INCOMPATIBLE');
    }
  });

  test('a stated recipient group that contradicts the record stops the transfusion', async () => {
    const p = await bloodPatient('B+');
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { recipientBloodGroup: 'A+' }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('RECIPIENT_GROUP_MISMATCH');
  });

  test('with no group on record, the crossmatch group is required', async () => {
    const p = await bloodPatient(null);
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('RECIPIENT_GROUP_UNKNOWN');
  });

  test('with no group on record, a stated group is used for compatibility', async () => {
    const p = await bloodPatient(null);
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { recipientBloodGroup: 'AB+' }));
    expect(res.status).toBe(201);
    const row = await prisma.medicationAdministration.findUnique({ where: { id: res.body.data.administrationId } });
    expect((row?.transfusion as any).recipientBloodGroup).toBe('AB+');
  });

  test('an unreadable donor group is rejected', async () => {
    const p = await bloodPatient();
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { donorBloodGroup: 'C+' }));
    expect(res.status).toBe(400);
  });

  test('"B POS" style groups are understood', async () => {
    const p = await bloodPatient('B POS');
    const order = await bloodOrder(p.encounter);
    const res = await start(p.encounter.id, startBody(p.patient, order.id, { donorBloodGroup: 'O negative' }));
    expect(res.status).toBe(201);
  });
});

describe('Start: records', () => {
  test('baseline vitals are written as observations', async () => {
    const t = await running();
    const obs = await prisma.observation.findMany({ where: { encounterId: t.encounter.id, note: 'Pre-transfusion baseline' } });
    expect(obs.map((o) => o.obsType).sort()).toEqual(['bp_dia', 'bp_sys', 'pulse', 'rr', 'temp']);
    expect(new Set(obs.map((o) => o.setId)).size).toBe(1);
  });

  test('a 15-minute check task linked to this transfusion is created with a sequence number', async () => {
    const t = await running();
    const task = await prisma.task.findFirst({ where: { sourceType: 'transfusion', sourceId: t.id } });
    expect(task?.status).toBe('pending');
    expect(task?.taskNo).not.toMatch(/^BT15-/);
    expect(task!.dueAt!.getTime()).toBeGreaterThan(Date.now() + 10 * 60000);
  });

  test('the start is audited with both nurses', async () => {
    const t = await running();
    const log = await prisma.auditLog.findFirst({ where: { action: 'nurse.transfusion.started', entityId: t.id } });
    expect((log?.newValues as any)?.witnessNurse).toBe(ctx.users.witness.id);
  });
});

describe('PATCH /transfusions/:id', () => {
  test('a vitals check is written as observations and closes this unit’s check task only', async () => {
    const a = await running();
    const second = await start(a.encounter.id, startBody(a.patient, a.order.id));
    const res = await patch(a.id, { vitals, checkMinute: 15 });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('in_progress');
    const obs = await prisma.observation.count({ where: { encounterId: a.encounter.id, note: 'Transfusion check at 15 min' } });
    expect(obs).toBe(5);
    expect((await prisma.task.findFirst({ where: { sourceId: a.id } }))?.status).toBe('done');
    expect((await prisma.task.findFirst({ where: { sourceId: second.body.data.administrationId } }))?.status).toBe('pending');
  });

  test('a check is stored in the transfusion record', async () => {
    const t = await running();
    await patch(t.id, { vitals: { ...vitals, spo2: 97 }, checkMinute: 30 });
    const row = await prisma.medicationAdministration.findUnique({ where: { id: t.id } });
    const checks = (row?.transfusion as any).checks;
    expect(checks).toHaveLength(1);
    expect(checks[0].checkMinute).toBe(30);
    expect(await prisma.observation.count({ where: { encounterId: t.encounter.id, obsType: 'spo2' } })).toBe(1);
  });

  test('a reaction stops the transfusion', async () => {
    const t = await running();
    const res = await patch(t.id, { vitals: { ...vitals, temp: 39.4 }, reaction: { symptoms: ['rigors', 'fever'], immediateAction: 'Stopped, NS running' } });
    expect(res.status).toBe(200);
    expect(res.body.data.stage).toBe('stopped_reaction');
    const row = await prisma.medicationAdministration.findUnique({ where: { id: t.id } });
    expect(row?.status).toBe('completed');
    expect((row?.transfusion as any).stage).toBe('stopped_reaction');
    expect((row?.transfusion as any).reaction.symptoms).toEqual(['rigors', 'fever']);
  });

  test('a reaction raises a level-3 escalating alert to the doctor', async () => {
    const t = await running();
    const res = await patch(t.id, { vitals, reaction: { symptoms: ['urticaria'] } });
    const alert = await prisma.alert.findUnique({ where: { id: res.body.data.reactionAlert.id } });
    expect(alert?.alertType).toBe('transfusion_reaction');
    expect(alert?.level).toBe(3);
    expect(alert?.sourceId).toBe(t.id);
    const notif = await prisma.notification.findFirst({ where: { userId: ctx.users.doctor.id, type: 'ALERT_TRANSFUSION_REACTION', data: { path: ['alertId'], equals: alert!.id } } });
    expect(notif).not.toBeNull();
  });

  test('reaction vitals are written as observations', async () => {
    const t = await running();
    await patch(t.id, { vitals: { ...vitals, bpSys: 82 }, reaction: { symptoms: ['hypotension'] } });
    expect(await prisma.observation.count({ where: { encounterId: t.encounter.id, note: 'Transfusion reaction' } })).toBe(5);
  });

  test('after a reaction stop the transfusion cannot be completed', async () => {
    const t = await running();
    await patch(t.id, { vitals, reaction: { symptoms: ['chills'] } });
    const res = await patch(t.id, { end: { totalVolumeMl: 300, postVitals: vitals } });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TRANSFUSION_STOPPED');
    expect(await prisma.observation.count({ where: { encounterId: t.encounter.id, obsType: 'intake' } })).toBe(0);
  });

  test('after a reaction stop no further checks are taken', async () => {
    const t = await running();
    await patch(t.id, { vitals, reaction: { symptoms: ['chills'] } });
    const res = await patch(t.id, { vitals });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TRANSFUSION_STOPPED');
  });

  test('end completes the transfusion and records the intake once', async () => {
    const t = await running();
    const res = await patch(t.id, { end: { totalVolumeMl: 280, postVitals: vitals } });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('completed');
    const intake = await prisma.observation.findMany({ where: { encounterId: t.encounter.id, obsType: 'intake', subType: 'blood' } });
    expect(intake).toHaveLength(1);
    expect(Number(intake[0].valueNum)).toBe(280);
  });

  test('end vitals are written as observations', async () => {
    const t = await running();
    await patch(t.id, { end: { totalVolumeMl: 250, postVitals: vitals } });
    expect(await prisma.observation.count({ where: { encounterId: t.encounter.id, note: 'Post-transfusion' } })).toBe(5);
  });

  test('a second end is refused and does not add intake', async () => {
    const t = await running();
    await patch(t.id, { end: { totalVolumeMl: 250, postVitals: vitals } });
    const res = await patch(t.id, { end: { totalVolumeMl: 250, postVitals: vitals } });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TRANSFUSION_NOT_RUNNING');
    expect(await prisma.observation.count({ where: { encounterId: t.encounter.id, obsType: 'intake' } })).toBe(1);
  });

  test('two concurrent ends: one succeeds, one intake', async () => {
    const t = await running();
    const [a, b] = await Promise.all([
      patch(t.id, { end: { totalVolumeMl: 300, postVitals: vitals } }),
      patch(t.id, { end: { totalVolumeMl: 300, postVitals: vitals } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await prisma.observation.count({ where: { encounterId: t.encounter.id, obsType: 'intake' } })).toBe(1);
  });

  test('ending closes the pending check task', async () => {
    const t = await running();
    await patch(t.id, { end: { totalVolumeMl: 250, postVitals: vitals } });
    expect((await prisma.task.findFirst({ where: { sourceId: t.id } }))?.status).toBe('done');
  });

  test('reaction and end together are rejected', async () => {
    const t = await running();
    const res = await patch(t.id, { vitals, reaction: { symptoms: ['fever'] }, end: { totalVolumeMl: 100, postVitals: vitals } });
    expect(res.status).toBe(400);
  });

  test('an empty patch is rejected', async () => {
    const t = await running();
    expect((await patch(t.id, {})).status).toBe(400);
  });

  test('a reaction needs at least one symptom', async () => {
    const t = await running();
    expect((await patch(t.id, { vitals, reaction: { symptoms: [] } })).status).toBe(400);
  });

  test('a reaction without vitals is rejected', async () => {
    const t = await running();
    const res = await patch(t.id, { reaction: { symptoms: ['fever'] } });
    expect(res.status).toBe(400);
  });

  test('implausible vitals are rejected', async () => {
    const t = await running();
    expect((await patch(t.id, { vitals: { ...vitals, temp: 50 } })).status).toBe(400);
  });

  test('a volume over 2 L for one unit is rejected', async () => {
    const t = await running();
    expect((await patch(t.id, { end: { totalVolumeMl: 2500, postVitals: vitals } })).status).toBe(400);
  });

  test('PATCH of a scheduled dose is 404', async () => {
    const bed = await ctx.makeBed();
    const { encounter } = await ctx.makeEncounter({ bedId: bed.id });
    await ctx.assign('nurseA', [bed.id]);
    const order = await ctx.makeOrder(encounter);
    const dose = await ctx.makeDue(encounter, order.id);
    expect((await patch(dose.id, { vitals })).status).toBe(404);
  });

  test('an unassigned nurse cannot update the transfusion', async () => {
    const t = await running();
    expect((await patch(t.id, { vitals }, 'nurseB')).status).toBe(403);
  });
});

describe('Legacy transfusion paths still work', () => {
  test('POST /transfusions/:id/reaction-check records a check', async () => {
    const t = await running();
    const res = await ctx.api.post(`/transfusions/${t.id}/reaction-check`, 'nurseA', { checkMinute: 15, vitals, hasReaction: false });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('in_progress');
  });

  test('POST /transfusions/:id/complete completes', async () => {
    const t = await running();
    const res = await ctx.api.post(`/transfusions/${t.id}/complete`, 'nurseA', { totalVolumeMl: 300, postVitals: vitals });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('completed');
  });

  test('reaction-check with hasReaction=true but no symptoms is rejected', async () => {
    const t = await running();
    const res = await ctx.api.post(`/transfusions/${t.id}/reaction-check`, 'nurseA', { checkMinute: 15, vitals, hasReaction: true });
    expect(res.status).toBe(400);
  });

  test('the old completion path refuses a stopped transfusion too', async () => {
    const t = await running();
    await patch(t.id, { vitals, reaction: { symptoms: ['dyspnoea'] } });
    const res = await ctx.api.post(`/transfusions/${t.id}/complete`, 'nurseA', { totalVolumeMl: 300, postVitals: vitals });
    expect(res.status).toBe(409);
  });
});
