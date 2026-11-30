// Emergency over HTTP: triage (abnormal vitals alert, red alerts the duty doctor), MLC numbers from the counter,
// MLC never cleared, MLC alerts the MOD; code blue alerts at once, validates people and drugs; crash cart.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';

describe('Nurse emergency over HTTP', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('dutyDoc', 'doctor', 'duty_doctor');
    await ctx.makeUser('modUser', 'doctor');
    await ctx.makeUser('coder', 'nurse', 'staff_nurse_ward');
    await ctx.roster('dutyDoc', 'duty_doctor', []);
    await ctx.roster('modUser', 'mod', []);
    await ctx.roster('coder', 'code_team', []);
  });
  afterAll(async () => ctx.cleanup());

  async function erPatient(extra: Record<string, unknown> = {}) {
    const bed = await ctx.makeBed();
    const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id, encounterType: 'emergency', status: 'open', extra });
    await ctx.assign('nurseA', [bed.id]);
    return { patient, encounter };
  }
  const triage = (encId: string, o: Record<string, any> = {}) =>
    ctx.api.post(`/emergency/${encId}/triage`, 'nurseA', { category: 'green', chiefComplaint: 'Ankle pain', accessReason: 'ER triage', ...o });

  describe('triage', () => {
    test('stores category and priority, vitals as observations', async () => {
      const { encounter } = await erPatient();
      const res = await triage(encounter.id, { category: 'yellow', vitals: { pulse: 90, spo2: 97 } });
      expect(res.status).toBe(201);
      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: encounter.id } });
      expect(enc.triageLevel).toBe('yellow');
      expect(enc.priority).toBe('urgent');
      expect(await prisma.observation.count({ where: { encounterId: encounter.id, note: 'Triage' } })).toBe(2);
    });

    test('red triage alerts the duty doctor', async () => {
      const { encounter } = await erPatient();
      await triage(encounter.id, { category: 'red', chiefComplaint: 'Chest pain' });
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: encounter.id, alertType: 'emergency_red_triage' } });
      expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
      expect(alert.level).toBe(3);
    });

    test('green triage raises no triage alert', async () => {
      const { encounter } = await erPatient();
      await triage(encounter.id);
      expect(await prisma.alert.count({ where: { encounterId: encounter.id } })).toBe(0);
    });

    test('abnormal triage vitals alert through the vitals path', async () => {
      const { encounter } = await erPatient();
      const res = await triage(encounter.id, { vitals: { spo2: 85, bpSys: 80 } });
      expect(res.body.data.abnormal).toEqual(expect.arrayContaining(['spo2 85', 'bp_sys 80']));
      expect(await prisma.alert.count({ where: { encounterId: encounter.id, alertType: 'vital_abnormal' } })).toBe(1);
    });

    test('temperature in °F is stored in °C', async () => {
      const { encounter } = await erPatient();
      await triage(encounter.id, { vitals: { temp: 102.2 } });
      const t = await prisma.observation.findFirstOrThrow({ where: { encounterId: encounter.id, obsType: 'temp' } });
      expect(Number(t.valueNum)).toBe(39);
      expect(t.unit).toBe('°C');
    });

    test('downtime entry is charted but does not alert', async () => {
      const { encounter } = await erPatient();
      await triage(encounter.id, { category: 'red', vitals: { spo2: 80 }, downtimeEntry: true });
      expect(await prisma.alert.count({ where: { encounterId: encounter.id } })).toBe(0);
    });

    test('MLC number comes from the counter and the MOD is alerted', async () => {
      const { encounter } = await erPatient();
      const res = await triage(encounter.id, { mlc: true, mlcDetails: { policeStation: 'Banjara Hills' } });
      expect(res.body.data.encounter.mlcNo).toMatch(/^MLC-\d{4}-\d{2}\/\d{5}$/);
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: encounter.id, alertType: 'mlc_case_registered' } });
      expect(alert.toUserId).toBe(ctx.users.modUser.id);
    });

    test('two MLCs get different numbers', async () => {
      const a = await erPatient();
      const b = await erPatient();
      const ra = await triage(a.encounter.id, { mlc: true });
      const rb = await triage(b.encounter.id, { mlc: true });
      expect(ra.body.data.encounter.mlcNo).not.toBe(rb.body.data.encounter.mlcNo);
    });

    test('re-triage without mlc keeps the existing MLC and number', async () => {
      const { encounter } = await erPatient();
      const first = await triage(encounter.id, { mlc: true });
      const res = await triage(encounter.id, { mlc: false, category: 'yellow' });
      expect(res.body.data.encounter.mlc).toBe(true);
      expect(res.body.data.encounter.mlcNo).toBe(first.body.data.encounter.mlcNo);
    });

    test('an MLC patient needs an access reason (restricted)', async () => {
      const { encounter } = await erPatient({ mlc: true, mlcNo: 'MLC-RECEPTION-0' });
      const res = await ctx.api.post(`/emergency/${encounter.id}/triage`, 'nurseA', { category: 'green', chiefComplaint: 'Assault' });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('RESTRICTED_PATIENT_REASON_REQUIRED');
    });

    test('MLC registered at reception keeps its number and does not alert again', async () => {
      const { encounter } = await erPatient({ mlc: true, mlcNo: 'MLC-RECEPTION-1' });
      const res = await triage(encounter.id, { mlc: true });
      expect(res.body.data.encounter.mlcNo).toBe('MLC-RECEPTION-1');
      expect(await prisma.alert.count({ where: { encounterId: encounter.id, alertType: 'mlc_case_registered' } })).toBe(0);
    });

    test('closed encounter → 409', async () => {
      const { encounter } = await erPatient({ status: 'closed' });
      expect((await triage(encounter.id)).status).toBe(409);
    });

    test('unknown category → 400', async () => {
      const { encounter } = await erPatient();
      expect((await triage(encounter.id, { category: 'purple' })).status).toBe(400);
    });

    test('board lists untriaged first', async () => {
      const a = await erPatient();
      const b = await erPatient();
      await triage(a.encounter.id, { category: 'red' });
      const res = await ctx.api.get('/emergency/board', 'nurseA');
      const ids = res.body.data.map((r: any) => r.encounterId);
      expect(ids.indexOf(b.encounter.id)).toBeLessThan(ids.indexOf(a.encounter.id));
    });
  });

  describe('code blue', () => {
    const codeBlue = (encId: string, o: Record<string, any> = {}) =>
      ctx.api.post(`/encounters/${encId}/code-blue`, 'nurseA', { initialRhythm: 'VF', outcome: 'ongoing', ...o });
    const ago = (min: number) => new Date(Date.now() - min * 60000).toISOString();

    test('first record alerts duty doctor, MOD and the rostered code team at once', async () => {
      const { encounter } = await erPatient();
      const res = await codeBlue(encounter.id, { eventAt: ago(2) });
      expect(res.status).toBe(201);
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: encounter.id, alertType: 'code_blue' } });
      expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
      expect(alert.level).toBe(3);
      const notified = await prisma.notification.findMany({ where: { hospitalId: ctx.hospitalId, data: { path: ['alertId'], equals: alert.id } } });
      const users = notified.map((n) => n.userId);
      expect(users).toEqual(expect.arrayContaining([ctx.users.modUser.id, ctx.users.coder.id]));
    });

    test('a follow-up record of an ongoing code does not re-alert', async () => {
      const { encounter } = await erPatient();
      await codeBlue(encounter.id, { eventAt: ago(5) });
      await codeBlue(encounter.id, { eventAt: ago(5), outcome: 'ROSC_achieved' });
      expect(await prisma.alert.count({ where: { encounterId: encounter.id, alertType: 'code_blue' } })).toBe(1);
      expect(await prisma.alert.count({ where: { encounterId: encounter.id, alertType: 'code_blue_rosc' } })).toBe(1);
    });

    test('drugs are recorded as STAT administrations by the giver', async () => {
      const { encounter } = await erPatient();
      await codeBlue(encounter.id, {
        eventAt: ago(10),
        medications: [{ drug: 'Adrenaline 1mg', dose: '1 mg', route: 'IV', givenAt: ago(8), givenBy: ctx.users.witness.id }],
      });
      const mar = await prisma.medicationAdministration.findFirstOrThrow({ where: { encounterId: encounter.id, kind: 'stat' } });
      expect(mar.givenBy).toBe(ctx.users.witness.id);
    });

    test('givenBy that is not a hospital user → 400', async () => {
      const { encounter } = await erPatient();
      const res = await codeBlue(encounter.id, {
        eventAt: ago(10),
        medications: [{ drug: 'Adrenaline', dose: '1 mg', route: 'IV', givenAt: ago(8), givenBy: '00000000-0000-4000-8000-000000000009' }],
      });
      expect(res.status).toBe(400);
      expect(await prisma.medicationAdministration.count({ where: { encounterId: encounter.id } })).toBe(0);
    });

    test('team leader must be a hospital user', async () => {
      const { encounter } = await erPatient();
      expect((await codeBlue(encounter.id, { teamLeaderId: '00000000-0000-4000-8000-00000000000a' })).status).toBe(400);
    });

    test('a drug outside the resuscitation list → 400', async () => {
      const { encounter } = await erPatient();
      const res = await codeBlue(encounter.id, { eventAt: ago(10), medications: [{ drug: 'Paracetamol', dose: '1 g', route: 'IV', givenAt: ago(5) }] });
      expect(res.status).toBe(400);
    });

    test('a drug given before the event started → 400', async () => {
      const { encounter } = await erPatient();
      const res = await codeBlue(encounter.id, { eventAt: ago(5), medications: [{ drug: 'Atropine', dose: '1 mg', route: 'IV', givenAt: ago(30) }] });
      expect(res.status).toBe(400);
    });

    test('adrenaline under 3 minutes apart is flagged and the next dose timed', async () => {
      const { encounter } = await erPatient();
      const second = ago(5);
      const res = await codeBlue(encounter.id, {
        eventAt: ago(10),
        medications: [
          { drug: 'Adrenaline', dose: '1 mg', route: 'IV', givenAt: ago(6) },
          { drug: 'Adrenaline', dose: '1 mg', route: 'IV', givenAt: second },
        ],
      });
      expect(res.body.data.adrenalineTimer.intervalWarnings).toHaveLength(1);
      expect(new Date(res.body.data.adrenalineTimer.nextDueAt).getTime()).toBe(new Date(second).getTime() + 3 * 60000);
    });

    test('declared dead only alerts the doctor to record death; the encounter stays open', async () => {
      const { encounter } = await erPatient();
      await codeBlue(encounter.id, { outcome: 'declared_dead' });
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: encounter.id, alertType: 'death_declaration_pending' } });
      expect(alert.toUserId).toBe(ctx.users.doctor.id);
      expect((await prisma.encounter.findUniqueOrThrow({ where: { id: encounter.id } })).status).toBe('open');
    });

    test('future event time → 400', async () => {
      const { encounter } = await erPatient();
      expect((await codeBlue(encounter.id, { eventAt: new Date(Date.now() + 3600000).toISOString() })).status).toBe(400);
    });
  });

  describe('crash cart', () => {
    const cart = (o: Record<string, any> = {}) => ({
      area: 'Emergency',
      cartIdentifier: 'CC-1',
      tamperTagNo: 'T100',
      sealIntact: true,
      defibrillatorStatus: 'pass',
      oxygenCylinderPsi: 1800,
      suctionWorking: true,
      airwayBoxChecked: true,
      emergencyDrugsChecked: true,
      ...o,
    });

    test('record number from the inspection counter, no alert when passed', async () => {
      const res = await ctx.api.post('/emergency/crash-cart/inspection', 'nurseA', cart());
      expect(res.status).toBe(201);
      expect(res.body.data.inspection.recordNo).toMatch(/^INS-/);
      expect(res.body.data.alertId).toBeNull();
    });

    test('failed defibrillator alerts the MOD', async () => {
      const res = await ctx.api.post('/emergency/crash-cart/inspection', 'nurseA', cart({ defibrillatorStatus: 'fail' }));
      const alert = await prisma.alert.findUniqueOrThrow({ where: { id: res.body.data.alertId } });
      expect(alert.toUserId).toBe(ctx.users.modUser.id);
    });

    test('broken seal alerts even when the checks pass', async () => {
      const res = await ctx.api.post('/emergency/crash-cart/inspection', 'nurseA', cart({ sealIntact: false, secondNurseConfirmationToken: await ctx.confirmToken('nurseA', 'witness', 'witness') }));
      expect(res.status).toBe(201);
      expect(res.body.data.alertId).not.toBeNull();
    });
  });
});
