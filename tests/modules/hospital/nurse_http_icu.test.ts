// ICU / NICU charts over HTTP (C16): abnormal readings alert through the vitals path, NICU weight only when
// weighed, HR / SpO2 accepted, parent visits stored, flow sheets by IST day.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';

describe('Nurse ICU / NICU charts over HTTP', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('dutyDoc', 'doctor', 'duty_doctor');
    await ctx.roster('dutyDoc', 'duty_doctor', []);
  });
  afterAll(async () => ctx.cleanup());

  async function patient(o: { dob?: Date } = {}) {
    const bed = await ctx.makeBed();
    const { encounter } = await ctx.makeEncounter({ bedId: bed.id, dob: o.dob });
    await ctx.assign('nurseA', [bed.id]);
    return encounter;
  }
  const baby = () => patient({ dob: new Date(Date.now() - 3 * 86400000) });
  const icu = (encId: string, body: Record<string, any>) => ctx.api.post(`/icu/chart/${encId}`, 'nurseA', body);
  const nicu = (encId: string, body: Record<string, any>) => ctx.api.post(`/nicu/chart/${encId}`, 'nurseA', body);

  describe('ICU', () => {
    test('ventilator, sedation and vitals are charted', async () => {
      const enc = await patient();
      const res = await icu(enc.id, { ventMode: 'simv', fio2: 40, peep: 5, rassScore: -2, pulse: 88, bpSys: 118, spo2: 97, temp: 37.2 });
      expect(res.status).toBe(201);
      expect(res.body.data.recordedCount).toBe(8);
      const sed = await prisma.observation.findFirstOrThrow({ where: { encounterId: enc.id, obsType: 'sedation' } });
      expect(Number(sed.valueNum)).toBe(-2);
      expect((await prisma.observation.findFirstOrThrow({ where: { encounterId: enc.id, obsType: 'temp' } })).unit).toBe('°C');
    });

    test('abnormal ICU readings alert the duty doctor', async () => {
      const enc = await patient();
      const res = await icu(enc.id, { spo2: 86, pulse: 135 });
      expect(res.body.data.abnormal).toEqual(expect.arrayContaining(['spo2 86', 'pulse 135']));
      const alert = await prisma.alert.findUniqueOrThrow({ where: { id: res.body.data.alertId } });
      expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
    });

    test('low GCS alerts', async () => {
      const enc = await patient();
      const res = await icu(enc.id, { gcs: 7 });
      expect(res.body.data.abnormal).toEqual(['gcs 7']);
    });

    test('ventilator settings alone never alert', async () => {
      const enc = await patient();
      const res = await icu(enc.id, { ventMode: 'cpap_psv', fio2: 60, peep: 10 });
      expect(res.body.data.alertId).toBeNull();
    });

    test('downtime entry does not alert', async () => {
      const enc = await patient();
      const res = await icu(enc.id, { spo2: 80, downtimeEntry: true });
      expect(res.body.data.abnormal).toEqual(['spo2 80']);
      expect(res.body.data.alertId).toBeNull();
    });

    test('empty chart → 400', async () => {
      const enc = await patient();
      expect((await icu(enc.id, {})).status).toBe(400);
    });

    test('temperature in °F is rejected (charts are °C)', async () => {
      const enc = await patient();
      expect((await icu(enc.id, { temp: 101 })).status).toBe(400);
    });

    test('discharged encounter → 409', async () => {
      const enc = await patient();
      await prisma.encounter.update({ where: { id: enc.id }, data: { status: 'discharged' } });
      expect((await icu(enc.id, { pulse: 80 })).status).toBe(409);
    });

    test('flow sheet by IST date returns only that day', async () => {
      const enc = await patient();
      await icu(enc.id, { pulse: 80 });
      await prisma.observation.create({
        data: { hospitalId: ctx.hospitalId, patientId: enc.patientId, encounterId: enc.id, obsType: 'pulse', valueNum: 70, recordedAt: new Date(Date.now() - 3 * 86400000), recordedBy: ctx.users.nurseA.id, recordedRole: 'nurse' },
      });
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      const res = await ctx.api.get(`/icu/chart/${enc.id}`, 'nurseA', { date: today });
      expect(res.body.data.map((r: any) => r.value)).toEqual([80]);
      const week = await ctx.api.get(`/icu/chart/${enc.id}`, 'nurseA', { hours: 168 });
      expect(week.body.data).toHaveLength(2);
    });

    test('malformed date → 400', async () => {
      const enc = await patient();
      expect((await ctx.api.get(`/icu/chart/${enc.id}`, 'nurseA', { date: '26/10/2026' })).status).toBe(400);
    });
  });

  describe('NICU', () => {
    test('chart without a weight stores no weight', async () => {
      const enc = await baby();
      const res = await nicu(enc.id, { heartRate: 150, spo2: 96 });
      expect(res.status).toBe(201);
      expect(res.body.data.weightGrams).toBeNull();
      expect(await prisma.observation.count({ where: { encounterId: enc.id, obsType: 'weight' } })).toBe(0);
    });

    test('daily weight in grams is stored in kg', async () => {
      const enc = await baby();
      await nicu(enc.id, { weightGrams: 2450 });
      const w = await prisma.observation.findFirstOrThrow({ where: { encounterId: enc.id, obsType: 'weight' } });
      expect(Number(w.valueNum)).toBe(2.45);
    });

    test('neonatal heart rate 160 is not abnormal; SpO2 85 is', async () => {
      const enc = await baby();
      const res = await nicu(enc.id, { heartRate: 160, spo2: 85 });
      expect(res.body.data.abnormal).toEqual(['spo2 85']);
      expect(res.body.data.alertIds).toHaveLength(1);
    });

    test('incubator air temperature does not count as the baby’s temperature', async () => {
      const enc = await baby();
      const res = await nicu(enc.id, { incubatorTemp: 34 });
      expect(res.body.data.abnormal).toEqual([]);
    });

    test('low skin temperature alerts', async () => {
      const enc = await baby();
      const res = await nicu(enc.id, { skinTemp: 34.5 });
      expect(res.body.data.abnormal).toEqual(['temp 34.5']);
    });

    test('feed intolerance alerts the duty doctor', async () => {
      const enc = await baby();
      const res = await nicu(enc.id, { feed: { feedType: 'ebm', volumeMl: 20, route: 'gavage_og_tube', tolerance: 'well_tolerated', residueMl: 15 } });
      expect(res.body.data.feedIntoleranceAlert).toBe(true);
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: enc.id, alertType: 'nicu_feed_intolerance' } });
      expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
    });

    test('parent visit with KMC is stored', async () => {
      const enc = await baby();
      const res = await nicu(enc.id, { parentVisit: { visitor: 'Lakshmi', relation: 'mother', breastfed: true }, kmcMinutes: 45 });
      expect(res.body.data.parentVisitRecorded).toBe(true);
      const visit = await prisma.observation.findFirstOrThrow({ where: { encounterId: enc.id, obsType: 'parent_visit' } });
      expect(JSON.parse(visit.note!)).toMatchObject({ visitor: 'Lakshmi', kmcMinutes: 45 });
    });

    test('empty NICU chart → 400', async () => {
      const enc = await baby();
      expect((await nicu(enc.id, {})).status).toBe(400);
    });

    test('flow sheet for a day: entries, latest weight, feed total, parent visits', async () => {
      const enc = await baby();
      await nicu(enc.id, { weightGrams: 2500 });
      await nicu(enc.id, { feed: { feedType: 'formula', volumeMl: 30, route: 'paladai', tolerance: 'well_tolerated' } });
      await nicu(enc.id, { feed: { feedType: 'formula', volumeMl: 25, route: 'paladai', tolerance: 'well_tolerated' }, parentVisit: true });
      const res = await ctx.api.get(`/nicu/chart/${enc.id}`, 'nurseA');
      expect(res.body.data.latestWeightGrams).toBe(2500);
      expect(res.body.data.feedTotalMl).toBe(55);
      expect(res.body.data.parentVisits).toBe(1);
    });

    test('flow sheet for an earlier day is empty but carries the last weight before it', async () => {
      const enc = await baby();
      await prisma.observation.create({
        data: { hospitalId: ctx.hospitalId, patientId: enc.patientId, encounterId: enc.id, obsType: 'weight', valueNum: 2.3, unit: 'kg', recordedAt: new Date(Date.now() - 5 * 86400000), recordedBy: ctx.users.nurseA.id, recordedRole: 'nurse' },
      });
      await nicu(enc.id, { weightGrams: 2400 });
      const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() - 86400000));
      const res = await ctx.api.get(`/nicu/chart/${enc.id}`, 'nurseA', { date: yesterday });
      expect(res.body.data.observations).toEqual([]);
      expect(res.body.data.latestWeightGrams).toBe(2300);
    });
  });
});
