jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Nurse vitals over HTTP: one settings-driven early-warning scorer (NEWS2 default) shared with the clinical
// observations API, per-parameter threshold alerts through the escalation chain, paediatric scoring by exact age,
// downtime back-entries, task completion, corrections and the vitals-due schedule.

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';
import { listVitalsOverdue } from '../../../src/modules/hospital/nurse/vitals/vitals.service';

describe('Nurse vitals & early-warning scores (HTTP)', () => {
  let ctx: NurseFixture;
  let encId: string;

  const vitalsPath = (id: string) => `/encounters/${id}/vitals`;
  const post = (body: Record<string, any>, id = encId, who = 'nurseA') => ctx.api.post(vitalsPath(id), who, body);
  const normal = { rr: 16, spo2: 98, bpSys: 120, pulse: 72, temp: 36.8, avpu: 'A' };

  async function setClinical(patch: Record<string, unknown>) {
    const row = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'clinical' } },
    });
    const value = { ...((row?.value ?? {}) as Record<string, unknown>), ...patch };
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'clinical' } },
      update: { value: value as any },
      create: { hospitalId: ctx.hospitalId, section: 'clinical', value: value as any },
    });
  }
  async function clearClinical(keys: string[]) {
    const row = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'clinical' } },
    });
    const value = { ...((row?.value ?? {}) as Record<string, unknown>) };
    for (const k of keys) delete value[k];
    await prisma.hospitalSetting.update({
      where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'clinical' } },
      data: { value: value as any },
    });
  }

  /** A patient on a fresh bed in the base ward, assigned to nurseA */
  async function patientOnBed(o: { dob?: Date; admittedHoursAgo?: number; bedAttributes?: Record<string, unknown>; roomId?: string; wardId?: string } = {}) {
    const bed = await ctx.makeBed('available', o.roomId, o.bedAttributes);
    const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id, dob: o.dob });
    if (o.admittedHoursAgo !== undefined) {
      await prisma.encounter.update({
        where: { id: encounter.id },
        data: { admittedAt: new Date(Date.now() - o.admittedHoursAgo * 3600000) },
      });
    }
    await ctx.assign('nurseA', [bed.id], o.wardId ? { wardId: o.wardId } : {});
    return { bed, patient, encounter };
  }

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    encId = ctx.encounter.id;
    await ctx.makeUser('dutyDoc', 'doctor', 'duty_doctor');
    await ctx.roster('dutyDoc', 'duty_doctor', []);
    await ctx.makeUser('expiredNurse', 'nurse', 'staff_nurse_ward', { credentialDays: -1 });
    await ctx.assign('expiredNurse', [ctx.beds[0].id]);
  });
  afterAll(async () => ctx.cleanup());

  // ───────────────────────────────────────────────────────────────────────────
  // 1. NEWS2 band boundaries (default scoring table), one parameter at a time
  // ───────────────────────────────────────────────────────────────────────────
  describe('NEWS2 band boundaries', () => {
    test.each([
      ['rr', 8, 3], ['rr', 9, 1], ['rr', 11, 1], ['rr', 12, 0], ['rr', 20, 0], ['rr', 21, 2], ['rr', 24, 2], ['rr', 25, 3],
      ['spo2', 91, 3], ['spo2', 92, 2], ['spo2', 93, 2], ['spo2', 94, 1], ['spo2', 95, 1], ['spo2', 96, 0],
      ['bpSys', 90, 3], ['bpSys', 91, 2], ['bpSys', 100, 2], ['bpSys', 101, 1], ['bpSys', 110, 1], ['bpSys', 111, 0], ['bpSys', 219, 0], ['bpSys', 220, 3],
      ['pulse', 40, 3], ['pulse', 41, 1], ['pulse', 50, 1], ['pulse', 51, 0], ['pulse', 90, 0], ['pulse', 91, 1],
      ['pulse', 110, 1], ['pulse', 111, 2], ['pulse', 130, 2], ['pulse', 131, 3],
      ['temp', 35.0, 3], ['temp', 35.1, 1], ['temp', 36.0, 1], ['temp', 36.1, 0], ['temp', 38.0, 0], ['temp', 38.1, 1], ['temp', 39.0, 1], ['temp', 39.1, 2],
    ])('%s %p scores %p', async (param, value, expected) => {
      const res = await post({ [param]: value });
      expect(res.status).toBe(201);
      expect(res.body.data.ewsResult.system).toBe('NEWS2');
      expect(res.body.data.ewsResult.breakdown[param]).toBe(expected);
      expect(res.body.data.ewsResult.score).toBe(expected);
    });

    test.each([
      [35.05, 1], // rounds to 35.1: never falls between the 35.0 and 35.1 bands
      [38.04, 0], // rounds to 38.0
      [38.96, 1], // rounds to 39.0
      [39.06, 2], // rounds to 39.1
    ])('temperature %p is rounded to 0.1 °C before banding (score %p)', async (temp, expected) => {
      const res = await post({ temp });
      expect(res.status).toBe(201);
      expect(res.body.data.ewsResult.breakdown.temp).toBe(expected);
    });

    test.each([['A', 0], ['V', 3], ['P', 3], ['U', 3]])('AVPU %s scores %p for consciousness', async (avpu, expected) => {
      const res = await post({ rr: 16, avpu });
      expect(res.status).toBe(201);
      expect(res.body.data.ewsResult.breakdown.consciousness).toBe(expected);
    });

    test.each([[15, 0], [14, 3], [3, 3]])('GCS %p (no AVPU) scores %p for consciousness', async (gcs, expected) => {
      const res = await post({ rr: 16, gcs });
      expect(res.status).toBe(201);
      expect(res.body.data.ewsResult.breakdown.consciousness).toBe(expected);
    });

    test.each([[true, 2], [false, 0]])('supplemental oxygen %p scores %p', async (o2Support, expected) => {
      const res = await post({ rr: 16, o2Support });
      expect(res.status).toBe(201);
      expect(res.body.data.ewsResult.breakdown.o2Support).toBe(expected);
    });

    test('AVPU takes precedence over GCS when both are charted', async () => {
      const res = await post({ rr: 16, avpu: 'A', gcs: 12 });
      expect(res.body.data.ewsResult.breakdown.consciousness).toBe(0);
    });

    test('a set without RR, SpO2, BP, pulse or temperature is not scored and stores no ews row', async () => {
      const res = await post({ pain: 2, sugar: 110 });
      expect(res.status).toBe(201);
      expect(res.body.data.ewsResult).toBeNull();
      const rows = await prisma.observation.findMany({ where: { setId: res.body.data.setId } });
      expect(rows.map((r) => r.obsType).sort()).toEqual(['pain', 'sugar']);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Risk levels and the alert they raise
  // ───────────────────────────────────────────────────────────────────────────
  describe('risk levels', () => {
    test('all-normal set: score 0, low risk, no alert', async () => {
      const res = await post(normal);
      expect(res.body.data.ewsResult).toMatchObject({ score: 0, riskLevel: 'low', singleParameterExtreme: false });
      expect(res.body.data.alert).toBeNull();
      expect(await prisma.alert.count({ where: { sourceId: res.body.data.setId } })).toBe(0);
    });

    test('aggregate 5 is medium risk and alerts', async () => {
      // rr 22 (2) + spo2 93 (2) + pulse 95 (1) = 5
      const res = await post({ ...normal, rr: 22, spo2: 93, pulse: 95 });
      expect(res.body.data.ewsResult).toMatchObject({ score: 5, riskLevel: 'medium' });
      expect(res.body.data.alert).not.toBeNull();
      expect(res.body.data.alert.message).toContain('NEWS2 5 (medium risk)');
    });

    test('a single parameter scoring 3 is medium risk even with aggregate 3, and alerts on the score alone', async () => {
      // AVPU "V" has no per-parameter threshold: the alert comes from the early-warning score
      const res = await post({ ...normal, avpu: 'V' });
      expect(res.body.data.ewsResult).toMatchObject({ score: 3, riskLevel: 'medium', singleParameterExtreme: true });
      expect(res.body.data.alert).not.toBeNull();
    });

    test('supplemental oxygen alone (2) is not a single-parameter extreme', async () => {
      const res = await post({ ...normal, o2Support: true });
      expect(res.body.data.ewsResult).toMatchObject({ score: 2, riskLevel: 'low', singleParameterExtreme: false });
      expect(res.body.data.alert).toBeNull();
    });

    test('aggregate 7 or more is high risk', async () => {
      const res = await post({ rr: 26, spo2: 90, bpSys: 95, pulse: 72, temp: 36.8, avpu: 'A' });
      expect(res.body.data.ewsResult).toMatchObject({ score: 8, riskLevel: 'high' });
      expect(res.body.data.alert.level).toBe(2);
    });

    test('aggregate 4 without a 3 is low risk and does not alert', async () => {
      // rr 22 (2) + pulse 115 (2)
      const res = await post({ ...normal, rr: 22, pulse: 115 });
      expect(res.body.data.ewsResult).toMatchObject({ score: 4, riskLevel: 'low' });
      expect(res.body.data.alert).toBeNull();
    });

    test('the ews observation row stores score, risk and system', async () => {
      const res = await post({ ...normal, rr: 22, spo2: 93, pulse: 95 });
      const ews = await prisma.observation.findFirst({ where: { setId: res.body.data.setId, obsType: 'ews' } });
      expect(Number(ews?.valueNum)).toBe(5);
      expect(ews?.valueText).toBe('5 medium');
      expect(ews?.subType).toBe('news2');
      expect(ews?.abnormal).toBe(true);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Per-parameter thresholds alert by themselves (hospital_settings 'clinical'.vital_thresholds)
  // ───────────────────────────────────────────────────────────────────────────
  describe('per-parameter thresholds', () => {
    test.each([
      [{ sugar: 350 }, true],
      [{ sugar: 65 }, true],
      [{ sugar: 120 }, false],
      [{ bpSys: 205 }, true], // NEWS2 0 but above the 200 threshold
      [{ bpSys: 199 }, false],
      [{ pulse: 125 }, true], // NEWS2 2 (low) but above 120
      [{ pulse: 119 }, false],
      [{ temp: 39.0 }, true], // NEWS2 1 but above 38.9 °C (102 °F)
      [{ temp: 38.8 }, false],
      [{ rr: 31 }, true],
      [{ gcs: 8, rr: 16 }, true],
    ])('%j alerts: %p', async (reading, alerts) => {
      const res = await post(reading);
      expect(res.status).toBe(201);
      if (alerts) {
        expect(res.body.data.alert).not.toBeNull();
        expect(res.body.data.alert.alertType).toBe('vital_abnormal');
      } else {
        expect(res.body.data.alert).toBeNull();
      }
    });

    test('thresholds come from hospital settings', async () => {
      await setClinical({ vital_thresholds: { pulse: { min: 50, max: 100 } } });
      try {
        const res = await post({ pulse: 105 });
        expect(res.body.data.alert).not.toBeNull();
        expect(res.body.data.alert.message).toContain('pulse 105');
      } finally {
        await clearClinical(['vital_thresholds']);
      }
    });

    test('the alert message lists every abnormal reading of the set', async () => {
      const res = await post({ ...normal, bpSys: 205, sugar: 350 });
      expect(res.body.data.alert.message).toContain('bp_sys 205');
      expect(res.body.data.alert.message).toContain('sugar 350');
    });

    test('one set raises one alert, not one per abnormal reading', async () => {
      const res = await post({ rr: 31, spo2: 85, bpSys: 80, pulse: 140 });
      expect(await prisma.alert.count({ where: { sourceId: res.body.data.setId } })).toBe(1);
    });

    test('readings outside the normal range are flagged abnormal on the row even when no alert is raised', async () => {
      const res = await post({ pulse: 105 });
      expect(res.body.data.alert).toBeNull();
      const row = res.body.data.observations.find((o: any) => o.obsType === 'pulse');
      expect(row.abnormal).toBe(true);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 4. Escalation routing
  // ───────────────────────────────────────────────────────────────────────────
  describe('escalation routing', () => {
    test('vitals alerts go to the rostered duty doctor', async () => {
      const res = await post({ ...normal, spo2: 85 });
      const alert = await prisma.alert.findUnique({ where: { id: res.body.data.alert.id } });
      expect(alert?.toRoleCode).toBe('duty_doctor');
      expect(alert?.toUserId).toBe(ctx.users.dutyDoc.id);
      expect(alert?.status).toBe('open');
    });

    test('the consultant is notified alongside the duty doctor', async () => {
      const res = await post({ ...normal, spo2: 86 });
      const alertId = res.body.data.alert.id;
      const notes = await prisma.notification.findMany({ where: { hospitalId: ctx.hospitalId, type: 'ALERT_VITAL_ABNORMAL' } });
      const forAlert = notes.filter((n) => (n.data as any)?.alertId === alertId).map((n) => n.userId).sort();
      expect(forAlert).toEqual([ctx.users.doctor.id, ctx.users.dutyDoc.id].sort());
    });

    test('ack deadline follows the abnormal_vitals window (default 10 min)', async () => {
      const before = Date.now();
      const res = await post({ ...normal, spo2: 87 });
      const due = new Date(res.body.data.alert.ackDueAt).getTime();
      expect(due - before).toBeGreaterThanOrEqual(10 * 60000 - 1000);
      expect(due - before).toBeLessThan(10 * 60000 + 30000);
    });

    test('a hospital-configured window is used', async () => {
      await prisma.hospitalSetting.upsert({
        where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'escalation' } },
        update: { value: { abnormal_vitals: 25 } as any },
        create: { hospitalId: ctx.hospitalId, section: 'escalation', value: { abnormal_vitals: 25 } as any },
      });
      try {
        const before = Date.now();
        const res = await post({ ...normal, spo2: 88 });
        const due = new Date(res.body.data.alert.ackDueAt).getTime();
        expect(due - before).toBeGreaterThanOrEqual(25 * 60000 - 1000);
        expect(due - before).toBeLessThan(25 * 60000 + 30000);
      } finally {
        await prisma.hospitalSetting.delete({
          where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'escalation' } },
        });
      }
    });

    test('the alert records the set it came from and the escalation entry', async () => {
      const res = await post({ ...normal, spo2: 89 });
      const alert = await prisma.alert.findUnique({ where: { id: res.body.data.alert.id } });
      expect(alert?.sourceType).toBe('vitals');
      expect(alert?.sourceId).toBe(res.body.data.setId);
      expect((alert?.escalations as any[])[0]).toMatchObject({ role: 'duty_doctor', window: 'abnormal_vitals' });
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 5. Settings-driven scoring table, shared with the clinical observations API
  // ───────────────────────────────────────────────────────────────────────────
  describe('configurable scoring table', () => {
    afterEach(async () => clearClinical(['ews_table']));

    test('a hospital table changes the bands', async () => {
      await setClinical({ ews_table: { rr: [{ upTo: 10, score: 3 }, { upTo: 18, score: 0 }, { score: 2 }] } });
      const res = await post({ rr: 19 });
      expect(res.body.data.ewsResult.breakdown.rr).toBe(2);
    });

    test('a hospital table changes the risk cut-offs', async () => {
      await setClinical({ ews_table: { medium_from: 2 } });
      const res = await post({ ...normal, rr: 22 });
      expect(res.body.data.ewsResult).toMatchObject({ score: 2, riskLevel: 'medium' });
      expect(res.body.data.alert).not.toBeNull();
    });

    test('the clinical observations API scores with the same hospital table', async () => {
      await setClinical({ ews_table: { rr: [{ upTo: 10, score: 3 }, { upTo: 18, score: 0 }, { score: 2 }] } });
      const res = await ctx.api.clinical.post('/observations', 'doctor', {
        patientId: ctx.patient.id,
        encounterId: encId,
        items: [{ obsType: 'rr', valueNum: 19 }],
      });
      expect(res.status).toBe(201);
      expect(res.body.data.ewsScore).toBe(2);
    });

    test('nurse vitals and clinical observations give the same score for the same readings', async () => {
      const nurse = await post({ rr: 23, spo2: 93, bpSys: 105, pulse: 112, temp: 38.5 });
      const clin = await ctx.api.clinical.post('/observations', 'doctor', {
        patientId: ctx.patient.id,
        encounterId: encId,
        items: [
          { obsType: 'rr', valueNum: 23 },
          { obsType: 'spo2', valueNum: 93 },
          { obsType: 'bp_sys', valueNum: 105 },
          { obsType: 'pulse', valueNum: 112 },
          { obsType: 'temp', valueNum: 38.5 },
        ],
      });
      expect(nurse.body.data.ewsResult.score).toBe(8);
      expect(clin.body.data.ewsScore).toBe(8);
      expect(clin.body.data.ewsRisk).toBe('high');
    });

    test('clinical observations alerts go through the escalation chain', async () => {
      const res = await ctx.api.clinical.post('/observations', 'doctor', {
        patientId: ctx.patient.id,
        encounterId: encId,
        items: [{ obsType: 'spo2', valueNum: 84 }],
      });
      expect(res.body.data.alert.toRoleCode).toBe('duty_doctor');
      expect(res.body.data.alert.sourceType).toBe('observation');
    });

    test('clinical observations reject an encounter that is not the patient\'s', async () => {
      const other = await ctx.makeEncounter();
      const res = await ctx.api.clinical.post('/observations', 'doctor', {
        patientId: ctx.patient.id,
        encounterId: other.encounter.id,
        items: [{ obsType: 'pulse', valueNum: 80 }],
      });
      expect(res.status).toBe(404);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 6. Paediatric patients: exact age, PEWS, age-independent thresholds only
  // ───────────────────────────────────────────────────────────────────────────
  describe('paediatric scoring', () => {
    const yearsAgo = (y: number, plusDays = 0) => {
      const d = new Date();
      d.setUTCFullYear(d.getUTCFullYear() - y);
      d.setUTCDate(d.getUTCDate() + plusDays);
      return d;
    };

    test('a child is scored with PEWS from its components', async () => {
      const { encounter } = await patientOnBed({ dob: yearsAgo(5) });
      const res = await post({ pewsBehavior: 1, pewsCardiovascular: 1, pewsRespiratory: 1, pulse: 110 }, encounter.id);
      expect(res.body.data.ewsResult).toMatchObject({ system: 'PEWS', score: 3, riskLevel: 'medium' });
      expect(res.body.data.alert).not.toBeNull();
    });

    test('NEWS2 is never applied to a child, even without PEWS components', async () => {
      const { encounter } = await patientOnBed({ dob: yearsAgo(8) });
      const res = await post({ rr: 26, pulse: 120 }, encounter.id);
      expect(res.body.data.ewsResult).toBeNull();
    });

    test('a child turning 16 tomorrow is still paediatric (age by birthday, not calendar year)', async () => {
      const { encounter } = await patientOnBed({ dob: yearsAgo(16, 1) });
      const res = await post({ rr: 26 }, encounter.id);
      expect(res.body.data.ewsResult).toBeNull();
    });

    test('a patient who turned 16 yesterday is scored with NEWS2', async () => {
      const { encounter } = await patientOnBed({ dob: yearsAgo(16, -1) });
      const res = await post({ rr: 26 }, encounter.id);
      expect(res.body.data.ewsResult).toMatchObject({ system: 'NEWS2', score: 3 });
    });

    test('adult pulse thresholds do not alert for a child', async () => {
      const { encounter } = await patientOnBed({ dob: yearsAgo(2) });
      const res = await post({ pulse: 140 }, encounter.id);
      expect(res.body.data.alert).toBeNull();
    });

    test('age-independent thresholds (SpO2) still alert for a child', async () => {
      const { encounter } = await patientOnBed({ dob: yearsAgo(2) });
      const res = await post({ spo2: 85 }, encounter.id);
      expect(res.body.data.alert).not.toBeNull();
      expect(res.body.data.alert.message).toContain('spo2 85');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 7. Downtime back-entries and timing
  // ───────────────────────────────────────────────────────────────────────────
  describe('downtime and timing', () => {
    test('a downtime back-entry is scored and flagged but does not alert', async () => {
      const recordedAt = new Date(Date.now() - 3 * 3600000).toISOString();
      const res = await post({ rr: 30, spo2: 85, bpSys: 85, downtimeEntry: true, recordedAt });
      expect(res.status).toBe(201);
      expect(res.body.data.ewsResult.riskLevel).toBe('high');
      expect(res.body.data.alert).toBeNull();
      expect(await prisma.alert.count({ where: { sourceId: res.body.data.setId } })).toBe(0);
      const rows = await prisma.observation.findMany({ where: { setId: res.body.data.setId } });
      expect(rows.every((r) => r.downtimeEntry && r.recordedAt.toISOString() === recordedAt)).toBe(true);
    });

    test('an entry more than an hour after the event is marked late', async () => {
      const res = await post({ ...normal, recordedAt: new Date(Date.now() - 2 * 3600000).toISOString() });
      expect(res.body.data.lateEntry).toBe(true);
    });

    test('a current entry is not late', async () => {
      const res = await post(normal);
      expect(res.body.data.lateEntry).toBe(false);
    });

    test('recordedAt in the future is rejected', async () => {
      const res = await post({ ...normal, recordedAt: new Date(Date.now() + 3600000).toISOString() });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    test('an empty set is rejected', async () => {
      const res = await post({ note: 'nothing measured' });
      expect(res.status).toBe(400);
    });

    test('the audit row records the performed-at time and score', async () => {
      const recordedAt = new Date(Date.now() - 30 * 60000).toISOString();
      const res = await post({ ...normal, recordedAt });
      const log = await prisma.auditLog.findFirst({ where: { hospitalId: ctx.hospitalId, action: 'nurse.vitals.recorded', entityId: res.body.data.setId } });
      expect((log?.newValues as any).performedAt).toBe(recordedAt);
      expect((log?.newValues as any).ewsScore).toBe(0);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 8. Validation and access
  // ───────────────────────────────────────────────────────────────────────────
  describe('validation and access', () => {
    test.each([
      [{ temp: 29 }], [{ temp: 46 }], [{ pulse: 19 }], [{ pulse: 251 }], [{ pulse: 72.5 }], [{ bpSys: 39 }],
      [{ bpDia: 201 }], [{ spo2: 101 }], [{ rr: 3 }], [{ gcs: 2 }], [{ gcs: 16 }], [{ pain: 11 }],
      [{ avpu: 'X' }], [{ pewsBehavior: 4 }], [{ recordedAt: 'yesterday' }],
    ])('rejects %j', async (body) => {
      const res = await post(body);
      expect(res.status).toBe(400);
    });

    test('a nurse without access to the patient is refused', async () => {
      const res = await post(normal, encId, 'nurseB');
      expect(res.status).toBe(403);
      expect(await prisma.observation.count({ where: { recordedBy: ctx.users.nurseB.id } })).toBe(0);
    });

    test('a nurse with an expired registration cannot chart', async () => {
      const res = await post(normal, encId, 'expiredNurse');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CREDENTIAL_INVALID');
    });

    test('the charge nurse of the ward can chart', async () => {
      const res = await post(normal, encId, 'charge');
      expect(res.status).toBe(201);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 9. Vitals tasks: a set completes the one occurrence it answers
  // ───────────────────────────────────────────────────────────────────────────
  describe('vitals task completion', () => {
    let seq = 0;
    const task = (encounterId: string, patientId: string, title: string, dueAt: Date | null) =>
      prisma.task.create({
        data: {
          hospitalId: ctx.hospitalId,
          taskNo: `TV-${Date.now().toString().slice(-6)}${seq++}`,
          taskType: 'nursing',
          title,
          encounterId,
          patientId,
          status: 'pending',
          dueAt,
        },
      });

    test('only the earliest due vitals task is completed, the next occurrence stays pending', async () => {
      const { encounter, patient } = await patientOnBed();
      const due = await task(encounter.id, patient.id, '4-hourly Vitals', new Date(Date.now() - 30 * 60000));
      const next = await task(encounter.id, patient.id, '4-hourly Vitals', new Date(Date.now() + 4 * 3600000));
      const res = await post(normal, encounter.id);
      const [d, n] = await Promise.all([prisma.task.findUnique({ where: { id: due.id } }), prisma.task.findUnique({ where: { id: next.id } })]);
      expect(d?.status).toBe('done');
      expect((d?.details as any).vitals_set_id).toBe(res.body.data.setId);
      expect((d?.details as any).completed_by).toBe(ctx.users.nurseA.id);
      expect(n?.status).toBe('pending');
    });

    test('a non-vitals nursing task is not touched', async () => {
      const { encounter, patient } = await patientOnBed();
      const other = await task(encounter.id, patient.id, 'Wound dressing', new Date());
      await post(normal, encounter.id);
      expect((await prisma.task.findUnique({ where: { id: other.id } }))?.status).toBe('pending');
    });

    test('a set without core vitals (pain only) completes no vitals task', async () => {
      const { encounter, patient } = await patientOnBed();
      const due = await task(encounter.id, patient.id, 'Vitals', new Date());
      await post({ pain: 3 }, encounter.id);
      expect((await prisma.task.findUnique({ where: { id: due.id } }))?.status).toBe('pending');
    });

    test('two sets complete two due occurrences in order', async () => {
      const { encounter, patient } = await patientOnBed();
      const first = await task(encounter.id, patient.id, 'Vitals check', new Date(Date.now() - 2 * 3600000));
      const second = await task(encounter.id, patient.id, 'Vitals check', new Date(Date.now() - 30 * 60000));
      await post(normal, encounter.id);
      expect((await prisma.task.findUnique({ where: { id: first.id } }))?.status).toBe('done');
      expect((await prisma.task.findUnique({ where: { id: second.id } }))?.status).toBe('pending');
      await post(normal, encounter.id);
      expect((await prisma.task.findUnique({ where: { id: second.id } }))?.status).toBe('done');
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 10. Corrections
  // ───────────────────────────────────────────────────────────────────────────
  describe('corrections', () => {
    const correct = (id: string, body: Record<string, any>, who = 'nurseA') => ctx.api.post(`/vitals/${id}/correct`, who, body);
    const reading = (res: any, type: string) => res.body.data.observations.find((o: any) => o.obsType === type);

    test('the original is kept as corrected and the replacement points to it', async () => {
      const set = await post(normal);
      const temp = reading(set, 'temp');
      const res = await correct(temp.id, { correctedValueNum: 37.4, reason: 'Wrong thermometer reading' });
      expect(res.status).toBe(200);
      expect(res.body.data.correctedObservation.correctedById).toBe(temp.id);
      const [orig, repl] = await Promise.all([
        prisma.observation.findUnique({ where: { id: BigInt(temp.id) } }),
        prisma.observation.findUnique({ where: { id: BigInt(res.body.data.correctedObservation.id) } }),
      ]);
      expect(orig?.status).toBe('corrected');
      expect(Number(orig?.valueNum)).toBe(36.8);
      expect(repl?.correctedById).toBe(BigInt(temp.id));
      expect(Number(repl?.valueNum)).toBe(37.4);
      expect(repl?.setId).toBe(set.body.data.setId);
      expect(repl?.recordedAt.toISOString()).toBe(orig?.recordedAt.toISOString());
    });

    test('a reading can be corrected only once', async () => {
      const set = await post(normal);
      const pulse = reading(set, 'pulse');
      expect((await correct(pulse.id, { correctedValueNum: 74, reason: 'Counted for 15s only' })).status).toBe(200);
      const again = await correct(pulse.id, { correctedValueNum: 76, reason: 'Second attempt here' });
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('ALREADY_CORRECTED');
      expect(await prisma.observation.count({ where: { setId: set.body.data.setId, obsType: 'pulse' } })).toBe(2);
    });

    test('correcting a value to 0 stores 0, not the old value', async () => {
      const set = await post({ pain: 6 });
      const pain = reading(set, 'pain');
      const res = await correct(pain.id, { correctedValueNum: 0, reason: 'Patient reported no pain' });
      expect(res.body.data.correctedObservation.valueNum).toBe(0);
    });

    test('the set\'s early-warning score is recomputed after a correction', async () => {
      const set = await post({ ...normal, rr: 25 });
      expect(set.body.data.ewsResult.score).toBe(3);
      const res = await correct(reading(set, 'rr').id, { correctedValueNum: 16, reason: 'Miscounted breaths' });
      expect(res.body.data.ews).toMatchObject({ score: 0, riskLevel: 'low', changed: true });
      const ews = await prisma.observation.findMany({ where: { setId: set.body.data.setId, obsType: 'ews' }, orderBy: { id: 'asc' } });
      expect(ews.map((e) => [e.status, Number(e.valueNum)])).toEqual([['corrected', 3], ['valid', 0]]);
      expect(ews[1].correctedById).toBe(ews[0].id);
    });

    test('a correction that does not change the score leaves the ews row alone', async () => {
      const set = await post(normal);
      const res = await correct(reading(set, 'temp').id, { correctedValueNum: 36.9, reason: 'Re-read the display' });
      expect(res.body.data.ews).toMatchObject({ score: 0, changed: false });
      expect(await prisma.observation.count({ where: { setId: set.body.data.setId, obsType: 'ews' } })).toBe(1);
    });

    test('the calculated ews row cannot be corrected directly', async () => {
      const set = await post(normal);
      const res = await correct(reading(set, 'ews').id, { correctedValueNum: 5, reason: 'Manual override attempt' });
      expect(res.status).toBe(400);
    });

    test('a correction without a value is rejected', async () => {
      const set = await post(normal);
      const res = await correct(reading(set, 'temp').id, { reason: 'No value supplied' });
      expect(res.status).toBe(400);
    });

    test('a correction needs a reason of at least 5 characters', async () => {
      const set = await post(normal);
      const res = await correct(reading(set, 'temp').id, { correctedValueNum: 37, reason: 'typo' });
      expect(res.status).toBe(400);
    });

    test('an unknown reading is not found', async () => {
      const res = await correct('999999999', { correctedValueNum: 37, reason: 'Does not exist' });
      expect(res.status).toBe(404);
    });

    test('the /observations/:id/correct alias corrects as well', async () => {
      const set = await post(normal);
      const res = await ctx.api.post(`/observations/${reading(set, 'spo2').id}/correct`, 'nurseA', { correctedValueNum: 97, reason: 'Probe slipped' });
      expect(res.status).toBe(200);
      expect(res.body.data.correctedObservation.valueNum).toBe(97);
    });

    test('a nurse without access cannot correct another patient\'s reading', async () => {
      const set = await post(normal);
      const res = await correct(reading(set, 'temp').id, { correctedValueNum: 37, reason: 'Not my patient' }, 'nurseB');
      expect(res.status).toBe(403);
    });

    test('history shows the replacement and hides the corrected reading', async () => {
      const { encounter } = await patientOnBed();
      const set = await post(normal, encounter.id);
      const fix = await correct(reading(set, 'pulse').id, { correctedValueNum: 70, reason: 'Recounted pulse' });
      const hist = await ctx.api.get(vitalsPath(encounter.id), 'nurseA');
      expect(hist.body.data.latestSet.readings.pulse.id).toBe(fix.body.data.correctedObservation.id);
      expect(hist.body.data.latestSet.readings.pulse.valueNum).toBe(70);
    });

    test('the shared observations API refuses a second correction with 400', async () => {
      const set = await post(normal);
      const id = reading(set, 'bp_sys').id;
      const first = await ctx.api.clinical.post(`/observations/${id}/correct`, 'doctor', { valueNum: 125, correctionReason: 'Cuff size' });
      expect(first.status).toBe(200);
      expect(first.body.data.correctedById).toBe(id);
      const second = await ctx.api.clinical.post(`/observations/${id}/correct`, 'doctor', { valueNum: 126, correctionReason: 'Again' });
      expect(second.status).toBe(400);
      expect(second.body.code).toBe('ALREADY_CORRECTED');
    });

    test('the shared observations API also recomputes the set score', async () => {
      const set = await post({ ...normal, spo2: 93 });
      expect(set.body.data.ewsResult.score).toBe(2);
      await ctx.api.clinical.post(`/observations/${reading(set, 'spo2').id}/correct`, 'doctor', { valueNum: 97, correctionReason: 'Cold fingers' });
      const valid = await prisma.observation.findFirst({ where: { setId: set.body.data.setId, obsType: 'ews', status: 'valid' } });
      expect(Number(valid?.valueNum)).toBe(0);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 11. History
  // ───────────────────────────────────────────────────────────────────────────
  describe('history', () => {
    test('sets are grouped, newest first, with the recorder\'s name and entry time', async () => {
      const { encounter } = await patientOnBed();
      await post({ ...normal, recordedAt: new Date(Date.now() - 2 * 3600000).toISOString() }, encounter.id);
      await post({ ...normal, pulse: 80 }, encounter.id);
      const res = await ctx.api.get(vitalsPath(encounter.id), 'nurseA');
      expect(res.status).toBe(200);
      expect(res.body.data.totalSets).toBe(2);
      expect(res.body.data.latestSet.readings.pulse.valueNum).toBe(80);
      expect(res.body.data.latestSet.recordedByName).toBe(ctx.users.nurseA.name);
      expect(res.body.data.latestSet.enteredAt).toBeTruthy();
    });

    test('from / to limit the range', async () => {
      const { encounter } = await patientOnBed();
      await post({ ...normal, recordedAt: new Date(Date.now() - 5 * 3600000).toISOString() }, encounter.id);
      await post(normal, encounter.id);
      const res = await ctx.api.get(vitalsPath(encounter.id), 'nurseA', { from: new Date(Date.now() - 3600000).toISOString() });
      expect(res.body.data.totalSets).toBe(1);
    });

    test('an invalid from date is rejected', async () => {
      const res = await ctx.api.get(vitalsPath(encId), 'nurseA', { from: 'not-a-date' });
      expect(res.status).toBe(400);
    });

    test('a nurse without access cannot read the history', async () => {
      const res = await ctx.api.get(vitalsPath(encId), 'nurseB');
      expect(res.status).toBe(403);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 12. Vitals due: monitoring orders, ward defaults, wards, access
  // ───────────────────────────────────────────────────────────────────────────
  describe('vitals due', () => {
    let orderSeq = 0;
    const due = (who = 'nurseA', query: Record<string, any> = {}) => ctx.api.get('/vitals/due', who, query);
    const item = (res: any, encounterId: string) => res.body.data.find((d: any) => d.encounterId === encounterId);
    const monitoringOrder = (encounter: { id: string; patientId: string }, serviceName: string, details: Record<string, unknown> = {}, status = 'released') =>
      prisma.serviceOrder.create({
        data: {
          hospitalId: ctx.hospitalId,
          encounterId: encounter.id,
          patientId: encounter.patientId,
          orderNo: `ORD-V${Date.now().toString().slice(-6)}${orderSeq++}`,
          orderType: 'nursing_task',
          serviceCode: 'NURSE-MON',
          serviceName,
          status,
          details: details as any,
        },
      });
    const chartAt = (encounterId: string, hoursAgo: number) =>
      post({ ...normal, recordedAt: new Date(Date.now() - hoursAgo * 3600000).toISOString() }, encounterId);

    test('a patient never charted is overdue from admission (ward default)', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 2 });
      const res = await due();
      expect(res.status).toBe(200);
      expect(item(res, encounter.id)).toMatchObject({ status: 'overdue', source: 'ward_default', intervalHours: 4 });
    });

    test('charted 3.5 h ago on a 4-hourly default: upcoming', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 6 });
      await chartAt(encounter.id, 3.5);
      expect(item(await due(), encounter.id)?.status).toBe('upcoming');
    });

    test('charted 1 h ago on a 4-hourly default: not listed', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 6 });
      await chartAt(encounter.id, 1);
      expect(item(await due(), encounter.id)).toBeUndefined();
    });

    test('charted 4.25 h ago: due (inside the 30-minute grace)', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 8 });
      await chartAt(encounter.id, 4.25);
      expect(item(await due(), encounter.id)?.status).toBe('due');
    });

    test('a doctor\'s "Vitals q1h" monitoring order sets a 1-hour interval', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 6 });
      await monitoringOrder(encounter, 'Vitals q1h');
      await chartAt(encounter.id, 1.75);
      expect(item(await due(), encounter.id)).toMatchObject({ status: 'overdue', source: 'monitoring_order', intervalHours: 1 });
    });

    test('details.frequency_hours on a monitoring order is used', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 6 });
      await monitoringOrder(encounter, 'Monitor vitals', { frequency_hours: 2 });
      await chartAt(encounter.id, 1.5);
      expect(item(await due(), encounter.id)).toMatchObject({ status: 'upcoming', intervalHours: 2 });
    });

    test('the most frequent of several monitoring orders wins', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 6 });
      await monitoringOrder(encounter, 'Vitals 4-hourly');
      await monitoringOrder(encounter, 'Vitals every 2 hours');
      await chartAt(encounter.id, 1.5);
      expect(item(await due(), encounter.id)?.intervalHours).toBe(2);
    });

    test('a monitoring order past its "until" no longer applies', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 6 });
      await monitoringOrder(encounter, 'Vitals q1h', { until: new Date(Date.now() - 3600000).toISOString() });
      await chartAt(encounter.id, 1.75);
      expect(item(await due(), encounter.id)).toBeUndefined();
    });

    test('a cancelled monitoring order is ignored', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 6 });
      await monitoringOrder(encounter, 'Vitals q1h', {}, 'cancelled');
      await chartAt(encounter.id, 1.75);
      expect(item(await due(), encounter.id)).toBeUndefined();
    });

    test('a non-vitals nursing order (wound care) does not set the vitals interval', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 6 });
      await monitoringOrder(encounter, 'Wound dressing q1h');
      await chartAt(encounter.id, 1.75);
      expect(item(await due(), encounter.id)).toBeUndefined();
    });

    test('an ICU bed uses the ICU default interval (1 h)', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 6, bedAttributes: { bed_type_code: 'icu' } });
      await chartAt(encounter.id, 1.75);
      expect(item(await due(), encounter.id)).toMatchObject({ status: 'overdue', intervalHours: 1, source: 'ward_default' });
    });

    test('ward default intervals come from clinical settings', async () => {
      await setClinical({ vitals_interval_hours: { default: 8 } });
      try {
        const { encounter } = await patientOnBed({ admittedHoursAgo: 10 });
        await chartAt(encounter.id, 5);
        expect(item(await due(), encounter.id)).toBeUndefined();
      } finally {
        await clearClinical(['vitals_interval_hours']);
      }
    });

    test('the ward filter shows only that ward', async () => {
      const other = await ctx.makeWard('Other');
      const { encounter: inOther } = await patientOnBed({ admittedHoursAgo: 3, roomId: other.room.id, wardId: other.ward.id });
      const { encounter: inBase } = await patientOnBed({ admittedHoursAgo: 3 });
      const res = await due('nurseA', { ward: other.ward.id });
      expect(item(res, inOther.id)?.wardId).toBe(other.ward.id);
      expect(item(res, inBase.id)).toBeUndefined();
    });

    test('an invalid ward id is rejected', async () => {
      const res = await due('nurseA', { ward: 'ward-1' });
      expect(res.status).toBe(400);
    });

    test('another nurse does not see patients she has no access to', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 3 });
      expect(item(await due('nurseB'), encounter.id)).toBeUndefined();
    });

    test('the charge nurse sees all overdue patients of her ward', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 3 });
      expect(item(await due('charge'), encounter.id)?.status).toBe('overdue');
    });

    test('listVitalsOverdue (scheduled job contract) returns overdue encounters with ward and due time', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 3 });
      const rows = await listVitalsOverdue(ctx.hospitalId);
      const row = rows.find((r) => r.encounterId === encounter.id);
      expect(row).toMatchObject({ patientId: encounter.patientId, wardId: ctx.ward.id });
      expect(row!.dueAt).toBeInstanceOf(Date);
    });

    test('listVitalsOverdue leaves out patients only due within the grace period', async () => {
      const { encounter } = await patientOnBed({ admittedHoursAgo: 8 });
      await chartAt(encounter.id, 4.25);
      const rows = await listVitalsOverdue(ctx.hospitalId);
      expect(rows.find((r) => r.encounterId === encounter.id)).toBeUndefined();
    });
  });
});
