jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// OPD vitals station (queue by IST day, forward-only queue moves, department rules, red flags) and fluid balance
// (spec /io + /io-balance, shift totals from hospital 'shifts' settings, low urine output alert).

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';

const IST_MS = 330 * 60000;
const istDate = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
const istHm = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(11, 16);

describe('OPD vitals station & intake / output (HTTP)', () => {
  let ctx: NurseFixture;
  let token = 0;

  async function setSection(section: string, patch: Record<string, unknown>) {
    const row = await prisma.hospitalSetting.findUnique({ where: { hospitalId_section: { hospitalId: ctx.hospitalId, section } } });
    const value = { ...((row?.value ?? {}) as Record<string, unknown>), ...patch };
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: ctx.hospitalId, section } },
      update: { value: value as any },
      create: { hospitalId: ctx.hospitalId, section, value: value as any },
    });
  }

  async function department(code: string, vitalsRequired = true) {
    return prisma.department.create({
      data: { hospitalId: ctx.hospitalId, code: `${code}-${uniq()}`.slice(0, 30), name: `${code} ${uniq()}`, deptType: 'clinical', specialityCode: code, vitalsRequired },
    });
  }

  /** OPD visit today (or on `at`), queue status `queueStatus` */
  async function opdVisit(o: { queueStatus?: string; status?: string; scheduledAt?: Date | null; arrivedAt?: Date | null; departmentId?: string } = {}) {
    token++;
    const { patient, encounter } = await ctx.makeEncounter({
      encounterType: 'opd',
      status: o.status ?? 'open',
      departmentId: o.departmentId,
      extra: {
        queueStatus: o.queueStatus ?? 'arrived',
        tokenNo: token,
        scheduledAt: o.scheduledAt === undefined ? new Date() : o.scheduledAt,
        arrivedAt: o.arrivedAt === undefined ? new Date() : o.arrivedAt,
        admittedAt: null,
      },
    });
    return { patient, encounter };
  }

  const queue = (query: Record<string, any> = {}) => ctx.api.get('/opd-vitals/queue', 'opdNurse', query);
  const inQueue = (res: any, id: string) => res.body.data.find((q: any) => q.encounterId === id);
  const recordOpd = (id: string, body: Record<string, any>, who = 'opdNurse') => ctx.api.post(`/opd-vitals/${id}`, who, body);

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('opdNurse', 'nurse', 'staff_nurse_opd');
    await ctx.roster('opdNurse', 'opd_nurse', []);
  });
  afterAll(async () => ctx.cleanup());

  // ───────────────────────────────────────────────────────────────────────────
  // OPD queue
  // ───────────────────────────────────────────────────────────────────────────
  describe('OPD queue', () => {
    test('the default view lists patients waiting for vitals and leaves out those already done', async () => {
      const waiting = await opdVisit({ queueStatus: 'waiting' });
      const done = await opdVisit({ queueStatus: 'vitals_done' });
      const res = await queue();
      expect(res.status).toBe(200);
      expect(inQueue(res, waiting.encounter.id)).toBeDefined();
      expect(inQueue(res, done.encounter.id)).toBeUndefined();
    });

    test.each([
      ['arrived', 'arrived', true],
      ['arrived', 'waiting', false],
      ['waiting', 'waiting', true],
      ['done', 'vitals_done', true],
      ['done', 'arrived', false],
      ['all', 'with_doctor', true],
      ['open', 'with_doctor', false],
      ['pending', 'arrived', true],
    ])('status=%s %s visit listed: %p', async (filter, queueStatus, listed) => {
      const v = await opdVisit({ queueStatus });
      const res = await queue({ status: filter });
      expect(res.status).toBe(200);
      expect(!!inQueue(res, v.encounter.id)).toBe(listed);
    });

    test('cancelled visits never appear', async () => {
      const v = await opdVisit({ status: 'cancelled', queueStatus: 'cancelled' });
      expect(inQueue(await queue({ status: 'all' }), v.encounter.id)).toBeUndefined();
    });

    test('a visit booked for yesterday is not in today\'s queue but is in yesterday\'s', async () => {
      const yesterday = new Date(Date.now() - 86400000);
      const v = await opdVisit({ scheduledAt: yesterday, arrivedAt: null });
      expect(inQueue(await queue(), v.encounter.id)).toBeUndefined();
      expect(inQueue(await queue({ date: istDate(yesterday) }), v.encounter.id)).toBeDefined();
    });

    test('the day boundary is IST: a visit at 00:30 IST today is in today\'s queue', async () => {
      const today = istDate(new Date());
      const earlyIst = new Date(new Date(`${today}T00:30:00Z`).getTime() - IST_MS);
      const v = await opdVisit({ scheduledAt: earlyIst, arrivedAt: null });
      expect(inQueue(await queue({ date: today }), v.encounter.id)).toBeDefined();
    });

    test('a visit at 23:30 IST the previous day is not in today\'s queue', async () => {
      const today = istDate(new Date());
      const lateIst = new Date(new Date(`${today}T00:00:00Z`).getTime() - IST_MS - 30 * 60000);
      const v = await opdVisit({ scheduledAt: lateIst, arrivedAt: null });
      expect(inQueue(await queue({ date: today }), v.encounter.id)).toBeUndefined();
    });

    test('a walk-in booked earlier but arriving today is in today\'s queue', async () => {
      const v = await opdVisit({ scheduledAt: new Date(Date.now() - 3 * 86400000), arrivedAt: new Date() });
      expect(inQueue(await queue(), v.encounter.id)).toBeDefined();
    });

    test('the queue is ordered by token number', async () => {
      const res = await queue({ status: 'all' });
      const tokens = res.body.data.map((q: any) => q.tokenNo).filter((t: any) => t !== null);
      expect(tokens).toEqual([...tokens].sort((a: number, b: number) => a - b));
    });

    test('the department filter narrows the queue', async () => {
      const dep = await department('cardiology');
      const inDep = await opdVisit({ departmentId: dep.id });
      const other = await opdVisit();
      const res = await queue({ departmentId: dep.id });
      expect(inQueue(res, inDep.encounter.id)).toBeDefined();
      expect(inQueue(res, other.encounter.id)).toBeUndefined();
    });

    test('age is computed from the exact birthday', async () => {
      const dob = new Date();
      dob.setUTCFullYear(dob.getUTCFullYear() - 30);
      dob.setUTCDate(dob.getUTCDate() + 2);
      const v = await opdVisit();
      await prisma.patient.update({ where: { id: v.patient.id }, data: { dob } });
      expect(inQueue(await queue(), v.encounter.id).patient.age).toBe(29);
    });

    test.each([
      ['dermatology', true, false], // clinical.vitals_required_by_department: dermatology false
      ['general_medicine', true, true],
      ['orthopaedics', true, true], // not in the map: "default" true
      ['psychiatry', false, false], // the department's own switch is off
    ])('department %s (dept switch %p): vitalsRequired %p', async (code, deptSwitch, expected) => {
      const dep = await department(code, deptSwitch);
      const v = await opdVisit({ departmentId: dep.id });
      expect(inQueue(await queue({ departmentId: dep.id }), v.encounter.id).vitalsRequired).toBe(expected);
    });

    test.each([
      [{ status: 'everything' }],
      [{ date: '26-10-2026' }],
      [{ departmentId: 'cardio' }],
    ])('rejects query %j', async (query) => {
      expect((await queue(query)).status).toBe(400);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Recording OPD vitals
  // ───────────────────────────────────────────────────────────────────────────
  describe('recording OPD vitals', () => {
    test.each(['arrived', 'waiting', 'booked'])('a %s patient moves to vitals_done', async (queueStatus) => {
      const v = await opdVisit({ queueStatus });
      const res = await recordOpd(v.encounter.id, { bpSys: 118, pulse: 74, temp: 36.7 });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ queueStatus: 'vitals_done', queueAdvanced: true, vitalsDone: true });
      expect((await prisma.encounter.findUnique({ where: { id: v.encounter.id } }))?.queueStatus).toBe('vitals_done');
    });

    test.each(['with_doctor', 'awaiting_results', 'completed'])('a patient already %s is never moved back', async (queueStatus) => {
      const v = await opdVisit({ queueStatus });
      const res = await recordOpd(v.encounter.id, { bpSys: 118, pulse: 74 });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ queueStatus, queueAdvanced: false });
      expect((await prisma.encounter.findUnique({ where: { id: v.encounter.id } }))?.queueStatus).toBe(queueStatus);
    });

    test('recording again after vitals_done keeps the patient in place', async () => {
      const v = await opdVisit({ queueStatus: 'vitals_done' });
      const res = await recordOpd(v.encounter.id, { pulse: 80 });
      expect(res.body.data).toMatchObject({ queueStatus: 'vitals_done', queueAdvanced: false });
    });

    test.each(['no_show', 'cancelled'])('a %s visit is refused', async (queueStatus) => {
      const v = await opdVisit({ queueStatus });
      const res = await recordOpd(v.encounter.id, { pulse: 80 });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('VISIT_NOT_ACTIVE');
      expect(await prisma.observation.count({ where: { encounterId: v.encounter.id } })).toBe(0);
    });

    test('an inpatient encounter is not an OPD visit', async () => {
      const res = await recordOpd(ctx.encounter.id, { pulse: 80 }, 'nurseA');
      expect(res.status).toBe(404);
    });

    test('red flags are returned and shown to the doctor in the queue', async () => {
      const v = await opdVisit();
      const res = await recordOpd(v.encounter.id, { bpSys: 168, pulse: 72, spo2: 91, temp: 36.8 });
      // SpO2 91 scores 3: the early-warning score is a red flag as well
      expect(res.body.data.redFlags).toEqual(['bp_sys 168', 'spo2 91', 'ews 3']);
      const row = inQueue(await queue({ status: 'done' }), v.encounter.id);
      expect(row.redFlags).toEqual(expect.arrayContaining(['bp_sys 168', 'spo2 91']));
      expect(row.latestVitals.bp_sys).toMatchObject({ valueNum: 168, abnormal: true });
    });

    test('a normal set has no red flags', async () => {
      const v = await opdVisit();
      const res = await recordOpd(v.encounter.id, { bpSys: 120, pulse: 72, spo2: 98, temp: 36.8 });
      expect(res.body.data.redFlags).toEqual([]);
    });

    test('BMI is computed from height and weight', async () => {
      const v = await opdVisit();
      const res = await recordOpd(v.encounter.id, { height: 160, weight: 64 });
      const bmi = res.body.data.vitals.observations.find((o: any) => o.obsType === 'bmi');
      expect(bmi.valueNum).toBe(25);
    });

    test('critical OPD vitals raise an escalating alert', async () => {
      const v = await opdVisit();
      const res = await recordOpd(v.encounter.id, { spo2: 84, pulse: 72 });
      const alert = await prisma.alert.findFirst({ where: { encounterId: v.encounter.id, alertType: 'vital_abnormal' } });
      expect(alert).not.toBeNull();
      expect(res.body.data.vitals.alert.id).toBe(alert?.id);
    });

    test('the audit row records whether the queue moved', async () => {
      const v = await opdVisit({ queueStatus: 'with_doctor' });
      await recordOpd(v.encounter.id, { pulse: 76 });
      const log = await prisma.auditLog.findFirst({ where: { hospitalId: ctx.hospitalId, action: 'nurse.opd_vitals.recorded', entityId: v.encounter.id } });
      expect(log?.newValues).toMatchObject({ queueStatus: 'with_doctor', queueAdvanced: false });
    });

    test('a ward nurse without OPD duty cannot record OPD vitals', async () => {
      const v = await opdVisit();
      const res = await recordOpd(v.encounter.id, { pulse: 76 }, 'nurseB');
      expect(res.status).toBe(403);
    });

    test.each([[{ bpSys: 301 }], [{ spo2: 49 }], [{ pulse: 'fast' }], [{ height: 10 }], [{ weight: 0 }]])('rejects %j', async (body) => {
      const v = await opdVisit();
      expect((await recordOpd(v.encounter.id, body)).status).toBe(400);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Intake / output
  // ───────────────────────────────────────────────────────────────────────────
  describe('intake / output entries', () => {
    let encId: string;
    const io = (body: Record<string, any>, id = encId, who = 'nurseA') => ctx.api.post(`/encounters/${id}/io`, who, body);

    async function bedPatient(admittedHoursAgo = 1) {
      const bed = await ctx.makeBed();
      const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
      await prisma.encounter.update({ where: { id: encounter.id }, data: { admittedAt: new Date(Date.now() - admittedHoursAgo * 3600000) } });
      await ctx.assign('nurseA', [bed.id]);
      return { patient, encounter };
    }

    beforeAll(async () => {
      encId = (await bedPatient()).encounter.id;
    });

    test.each(['oral', 'iv', 'feed', 'blood'])('intake %s is recorded', async (subType) => {
      const res = await io({ type: 'intake', subType, volumeMl: 100 });
      expect(res.status).toBe(201);
      const row = await prisma.observation.findUnique({ where: { id: BigInt(res.body.data.observation.id) } });
      expect(row).toMatchObject({ obsType: 'intake', subType, unit: 'ml', status: 'valid' });
      expect(Number(row?.valueNum)).toBe(100);
    });

    test.each(['urine', 'drain', 'vomit', 'stool', 'ng', 'other'])('output %s is recorded', async (subType) => {
      const res = await io({ type: 'output', subType, volumeMl: 50 });
      expect(res.status).toBe(201);
      expect(res.body.data.observation).toMatchObject({ obsType: 'output', subType, valueNum: 50 });
    });

    test.each([
      [{ type: 'intake', subType: 'tpn', volumeMl: 100 }], // not in the spec intake list
      [{ type: 'intake', subType: 'urine', volumeMl: 100 }], // output sub-type on intake
      [{ type: 'output', subType: 'oral', volumeMl: 100 }],
      [{ type: 'output', subType: 'dialysis', volumeMl: 100 }],
      [{ type: 'balance', subType: 'oral', volumeMl: 100 }],
      [{ type: 'intake', volumeMl: 100 }],
      [{ type: 'intake', subType: 'oral', volumeMl: 0 }],
      [{ type: 'intake', subType: 'oral', volumeMl: -50 }],
      [{ type: 'intake', subType: 'oral', volumeMl: 10001 }],
      [{ type: 'intake', subType: 'oral', volumeMl: '200' }],
      [{ type: 'intake', subType: 'oral', volumeMl: 100, recordedAt: 'now' }],
    ])('rejects %j', async (body) => {
      const res = await io(body);
      expect(res.status).toBe(400);
    });

    test('recordedAt in the future is rejected', async () => {
      const res = await io({ type: 'intake', subType: 'oral', volumeMl: 100, recordedAt: new Date(Date.now() + 3600000).toISOString() });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    test('output character is kept with the note', async () => {
      const res = await io({ type: 'output', subType: 'drain', volumeMl: 40, character: 'serosanguinous', note: 'drain 1' });
      expect(res.body.data.observation.note).toBe('serosanguinous · drain 1');
    });

    test('a downtime back-entry keeps its performed-at time and flag', async () => {
      const recordedAt = new Date(Date.now() - 2 * 3600000).toISOString();
      const res = await io({ type: 'intake', subType: 'oral', volumeMl: 150, recordedAt, downtimeEntry: true });
      expect(res.body.data.observation.downtimeEntry).toBe(true);
      expect(new Date(res.body.data.observation.recordedAt).toISOString()).toBe(recordedAt);
    });

    test('the legacy /intake route still accepts its wider list (tpn)', async () => {
      const res = await ctx.api.post(`/encounters/${encId}/intake`, 'nurseA', { subType: 'tpn', volumeMl: 80 });
      expect(res.status).toBe(201);
      expect(res.body.data.observation.subType).toBe('tpn');
    });

    test('the legacy /output route records output', async () => {
      const res = await ctx.api.post(`/encounters/${encId}/output`, 'nurseA', { subType: 'dialysis', volumeMl: 500 });
      expect(res.status).toBe(201);
      expect(res.body.data.observation.obsType).toBe('output');
    });

    test('each entry is audited', async () => {
      const res = await io({ type: 'intake', subType: 'iv', volumeMl: 250 });
      const log = await prisma.auditLog.findFirst({ where: { hospitalId: ctx.hospitalId, action: 'nurse.intake.recorded', entityId: res.body.data.observation.id } });
      expect(log?.newValues).toMatchObject({ subType: 'iv', volumeMl: 250 });
    });

    test('a nurse without access cannot record', async () => {
      const res = await io({ type: 'intake', subType: 'oral', volumeMl: 100 }, encId, 'nurseB');
      expect(res.status).toBe(403);
    });

    test('a discharged encounter accepts only downtime back-entries', async () => {
      const { encounter } = await bedPatient();
      await prisma.encounter.update({ where: { id: encounter.id }, data: { status: 'discharged' } });
      const live = await ctx.api.post(`/encounters/${encounter.id}/io`, 'charge', { type: 'intake', subType: 'oral', volumeMl: 100 });
      expect(live.status).toBe(409);
      expect(live.body.code).toBe('ENCOUNTER_NOT_ACTIVE');
      expect(await prisma.observation.count({ where: { encounterId: encounter.id } })).toBe(0);
      const back = await ctx.api.post(`/encounters/${encounter.id}/io`, 'charge', {
        type: 'intake', subType: 'oral', volumeMl: 100, downtimeEntry: true, recordedAt: new Date(Date.now() - 3600000).toISOString(),
      });
      expect(back.status).toBe(201);
      expect(await prisma.observation.count({ where: { encounterId: encounter.id } })).toBe(1);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Balance
  // ───────────────────────────────────────────────────────────────────────────
  describe('balance', () => {
    let encId: string;
    const balance = (period?: string, who = 'nurseA') =>
      ctx.api.get(`/encounters/${encId}/io-balance`, who, period ? { period } : {});
    const chart = (type: string, subType: string, volumeMl: number, hoursAgo: number) =>
      ctx.api.post(`/encounters/${encId}/io`, 'nurseA', { type, subType, volumeMl, recordedAt: new Date(Date.now() - hoursAgo * 3600000).toISOString() });

    beforeAll(async () => {
      // Current shift: started 1 h ago, ends in 1 h (IST clock times); the rest of the day is the other shift
      const a = istHm(new Date(Date.now() - 3600000));
      const b = istHm(new Date(Date.now() + 3600000));
      await setSection('shifts', { general_ward: [{ start: a, end: b }, { start: b, end: a }] });

      const bed = await ctx.makeBed();
      const { encounter } = await ctx.makeEncounter({ bedId: bed.id });
      await ctx.assign('nurseA', [bed.id]);
      encId = encounter.id;
      await chart('intake', 'oral', 300, 0.5); // shift
      await chart('intake', 'iv', 500, 3); // 24h, not shift
      await chart('output', 'urine', 200, 0.25); // shift
      await chart('output', 'drain', 100, 5); // 24h
      await chart('intake', 'oral', 1000, 30); // older than 24h
    });

    test('24 h totals and breakdown', async () => {
      const res = await balance('24h');
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ period: '24h', totalIntakeMl: 800, totalOutputMl: 300, netBalanceMl: 500 });
      expect(res.body.data.breakdown).toEqual({ intake: { oral: 300, iv: 500 }, output: { urine: 200, drain: 100 } });
    });

    test('shift totals use the hospital shift times', async () => {
      const res = await balance('shift');
      expect(res.body.data).toMatchObject({ period: 'shift', totalIntakeMl: 300, totalOutputMl: 200, netBalanceMl: 100 });
      expect(new Date(res.body.data.shiftStart).getTime()).toBeLessThanOrEqual(Date.now() - 3600000 + 60000);
    });

    test('the shift window boundaries are the configured IST times', async () => {
      const res = await balance('shift');
      expect(istHm(new Date(res.body.data.shiftStart))).toBe(istHm(new Date(Date.now() - 3600000)));
      expect(istHm(new Date(res.body.data.shiftEnd))).toBe(istHm(new Date(Date.now() + 3600000)));
    });

    test('period defaults to 24h', async () => {
      const res = await balance();
      expect(res.body.data.period).toBe('24h');
      expect(res.body.data.totalIntakeMl).toBe(800);
    });

    test('the today period counts from IST midnight', async () => {
      const res = await balance('today');
      const sinceMidnightH = (Date.now() + IST_MS) % 86400000 / 3600000;
      const expectedIntake = (sinceMidnightH > 0.5 ? 300 : 0) + (sinceMidnightH > 3 ? 500 : 0);
      const expectedOutput = (sinceMidnightH > 0.25 ? 200 : 0) + (sinceMidnightH > 5 ? 100 : 0);
      expect(res.body.data.totalIntakeMl).toBe(expectedIntake);
      expect(res.body.data.totalOutputMl).toBe(expectedOutput);
      expect(res.body.data.date).toBe(istDate(new Date()));
    });

    test('an invalid period is rejected', async () => {
      expect((await balance('week')).status).toBe(400);
    });

    test('the full intake-output view carries all three periods', async () => {
      const res = await ctx.api.get(`/encounters/${encId}/intake-output`, 'nurseA');
      expect(res.body.data.twentyFourHourRolling.totalIntakeMl).toBe(800);
      expect(res.body.data.currentShift.totalIntakeMl).toBe(300);
      expect(res.body.data.recentEntries).toHaveLength(4);
    });

    test('corrected entries are not counted', async () => {
      const res = await chart('intake', 'oral', 999, 0.1);
      await prisma.observation.update({ where: { id: BigInt(res.body.data.observation.id) }, data: { status: 'corrected' } });
      expect((await balance('shift')).body.data.totalIntakeMl).toBe(300);
    });

    test('a nurse without access cannot read the balance', async () => {
      expect((await balance('24h', 'nurseB')).status).toBe(403);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Low urine output
  // ───────────────────────────────────────────────────────────────────────────
  describe('low urine output alert', () => {
    async function patient(o: { weightKg?: number; admittedHoursAgo?: number } = {}) {
      const bed = await ctx.makeBed();
      const { patient: p, encounter } = await ctx.makeEncounter({ bedId: bed.id });
      await prisma.encounter.update({ where: { id: encounter.id }, data: { admittedAt: new Date(Date.now() - (o.admittedHoursAgo ?? 12) * 3600000) } });
      await ctx.assign('nurseA', [bed.id]);
      if (o.weightKg) {
        await prisma.observation.create({
          data: {
            hospitalId: ctx.hospitalId, patientId: p.id, encounterId: encounter.id, obsType: 'weight', valueNum: o.weightKg,
            unit: 'kg', recordedAt: new Date(), recordedBy: ctx.users.nurseA.id, recordedRole: 'nurse', status: 'valid',
          },
        });
      }
      return encounter;
    }
    const urine = (encounterId: string, volumeMl: number, extra: Record<string, any> = {}) =>
      ctx.api.post(`/encounters/${encounterId}/io`, 'nurseA', { type: 'output', subType: 'urine', volumeMl, ...extra });

    afterAll(async () => setSection('clinical', { urine_output_alert: { enabled: false } }));

    test('disabled by default: low output raises nothing', async () => {
      const enc = await patient({ weightKg: 70 });
      const res = await urine(enc.id, 20);
      expect(res.body.data.lowUrineOutput).toBeNull();
      expect(await prisma.alert.count({ where: { encounterId: enc.id, alertType: 'low_urine_output' } })).toBe(0);
    });

    describe('when enabled', () => {
      beforeAll(async () => setSection('clinical', { urine_output_alert: { enabled: true, ml_per_kg_per_hour: 0.5, window_hours: 6 } }));

      test('below 0.5 ml/kg/h over 6 h raises one escalating alert', async () => {
        const enc = await patient({ weightKg: 70 });
        const res = await urine(enc.id, 100); // 100 / 70 / 6 = 0.24
        expect(res.body.data.lowUrineOutput).toMatchObject({ low: true, rate: 0.24, urineMl: 100, windowHours: 6 });
        const alert = await prisma.alert.findUnique({ where: { id: res.body.data.lowUrineOutput.alertId } });
        expect(alert).toMatchObject({ alertType: 'low_urine_output', level: 2, status: 'open', encounterId: enc.id });
        expect(alert?.message).toContain('0.24 ml/kg/h');
      });

      test('adequate output does not alert', async () => {
        const enc = await patient({ weightKg: 70 });
        const res = await urine(enc.id, 300); // 0.71
        expect(res.body.data.lowUrineOutput).toMatchObject({ low: false, rate: 0.71 });
        expect(await prisma.alert.count({ where: { encounterId: enc.id, alertType: 'low_urine_output' } })).toBe(0);
      });

      test('exactly 0.5 ml/kg/h is not low', async () => {
        const enc = await patient({ weightKg: 60 });
        const res = await urine(enc.id, 180); // 180 / 60 / 6 = 0.5
        expect(res.body.data.lowUrineOutput.low).toBe(false);
      });

      test('a second low entry does not raise a second alert', async () => {
        const enc = await patient({ weightKg: 70 });
        const first = await urine(enc.id, 30);
        const second = await urine(enc.id, 20);
        expect(second.body.data.lowUrineOutput.alertId).toBe(first.body.data.lowUrineOutput.alertId);
        expect(await prisma.alert.count({ where: { encounterId: enc.id, alertType: 'low_urine_output' } })).toBe(1);
      });

      test('no weight on record: no evaluation', async () => {
        const enc = await patient();
        const res = await urine(enc.id, 10);
        expect(res.body.data.lowUrineOutput).toBeNull();
      });

      test('admitted less than the window ago: no evaluation', async () => {
        const enc = await patient({ weightKg: 70, admittedHoursAgo: 2 });
        const res = await urine(enc.id, 10);
        expect(res.body.data.lowUrineOutput).toBeNull();
      });

      test('a downtime back-entry is not evaluated', async () => {
        const enc = await patient({ weightKg: 70 });
        const res = await urine(enc.id, 10, { downtimeEntry: true, recordedAt: new Date(Date.now() - 3600000).toISOString() });
        expect(res.body.data.lowUrineOutput).toBeNull();
      });

      test('other output types are not evaluated', async () => {
        const enc = await patient({ weightKg: 70 });
        const res = await ctx.api.post(`/encounters/${enc.id}/io`, 'nurseA', { type: 'output', subType: 'drain', volumeMl: 10 });
        expect(res.body.data.lowUrineOutput).toBeNull();
      });

      test('urine older than the window does not count', async () => {
        const enc = await patient({ weightKg: 70 });
        await urine(enc.id, 2000, { recordedAt: new Date(Date.now() - 8 * 3600000).toISOString() });
        const res = await urine(enc.id, 50);
        expect(res.body.data.lowUrineOutput).toMatchObject({ low: true, urineMl: 50 });
      });

      test('the hospital rate and window are used', async () => {
        await setSection('clinical', { urine_output_alert: { enabled: true, ml_per_kg_per_hour: 1, window_hours: 4 } });
        try {
          const enc = await patient({ weightKg: 50 });
          const res = await urine(enc.id, 180); // 180 / 50 / 4 = 0.9 < 1
          expect(res.body.data.lowUrineOutput).toMatchObject({ low: true, windowHours: 4, rate: 0.9 });
        } finally {
          await setSection('clinical', { urine_output_alert: { enabled: true, ml_per_kg_per_hour: 0.5, window_hours: 6 } });
        }
      });
    });
  });
});
