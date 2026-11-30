// Day-care / dialysis over HTTP (C16, C28): IST-day list of daycare encounters only, check-in, intra-session
// vitals series, dialysis session alerts with a recipient.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';

describe('Nurse day-care and dialysis over HTTP', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('dutyDoc', 'doctor', 'duty_doctor');
    await ctx.roster('dutyDoc', 'duty_doctor', []);
  });
  afterAll(async () => ctx.cleanup());

  async function session(o: { encounterType?: string; scheduledAt?: Date; status?: string } = {}) {
    const bed = await ctx.makeBed();
    const { encounter } = await ctx.makeEncounter({
      bedId: bed.id,
      encounterType: o.encounterType ?? 'daycare',
      status: o.status ?? 'open',
      extra: { scheduledAt: o.scheduledAt ?? new Date() },
    });
    await ctx.assign('nurseA', [bed.id]);
    return encounter;
  }
  const istDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  const checkIn = (id: string, body: Record<string, any> = {}) => ctx.api.post(`/daycare/${id}/check-in`, 'nurseA', body);
  const dialysis = (o: Record<string, any> = {}) => ({
    accessType: 'av_fistula',
    accessSite: 'Left radiocephalic',
    accessBruitThrillPresent: true,
    preDialysisWeightKg: 68.5,
    dryWeightKg: 66,
    targetUltrafiltrationMl: 2500,
    bloodFlowRateQb: 300,
    preDialysisBpSys: 140,
    preDialysisBpDia: 85,
    status: 'in_progress',
    ...o,
  });

  describe('list', () => {
    test('lists only daycare encounters for today', async () => {
      const dc = await session();
      const opd = await session({ encounterType: 'opd' });
      const res = await ctx.api.get('/daycare/sessions', 'nurseA');
      const ids = res.body.data.map((e: any) => e.id);
      expect(ids).toContain(dc.id);
      expect(ids).not.toContain(opd.id);
    });

    test('date filter uses the IST day', async () => {
      const tomorrow = new Date(Date.now() + 86400000);
      const later = await session({ scheduledAt: tomorrow });
      const today = await ctx.api.get('/daycare/sessions', 'nurseA');
      expect(today.body.data.map((e: any) => e.id)).not.toContain(later.id);
      const res = await ctx.api.get('/daycare/sessions', 'nurseA', { date: istDate(tomorrow) });
      expect(res.body.data.map((e: any) => e.id)).toContain(later.id);
    });

    test('cancelled sessions are not listed', async () => {
      const c = await session({ status: 'cancelled' });
      const res = await ctx.api.get('/daycare/sessions', 'nurseA');
      expect(res.body.data.map((e: any) => e.id)).not.toContain(c.id);
    });

    test('malformed date → 400', async () => {
      expect((await ctx.api.get('/daycare/sessions', 'nurseA', { date: 'today' })).status).toBe(400);
    });
  });

  describe('check-in and session vitals', () => {
    test('check-in records arrival, weight and vitals', async () => {
      const enc = await session();
      const res = await checkIn(enc.id, { weightKg: 68.5, bpSys: 140, bpDia: 85, pulse: 80, consentVerified: true });
      expect(res.status).toBe(201);
      const e = await prisma.encounter.findUniqueOrThrow({ where: { id: enc.id } });
      expect(e.queueStatus).toBe('vitals_done');
      expect((e.admission as any).daycare_check_in.weight_kg).toBe(68.5);
      const list = await ctx.api.get('/daycare/sessions', 'nurseA');
      expect(list.body.data.find((x: any) => x.id === enc.id).checkedIn).toBe(true);
    });

    test('checking in twice → 409', async () => {
      const enc = await session();
      await checkIn(enc.id);
      expect((await checkIn(enc.id)).status).toBe(409);
    });

    test('abnormal check-in vitals alert the duty doctor', async () => {
      const enc = await session();
      const res = await checkIn(enc.id, { bpSys: 85 });
      expect(res.body.data.abnormal).toEqual(['bp_sys 85']);
      const alert = await prisma.alert.findUniqueOrThrow({ where: { id: res.body.data.alertId } });
      expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
    });

    test('check-in on a non-daycare encounter → 400', async () => {
      const enc = await session({ encounterType: 'opd' });
      expect((await checkIn(enc.id)).status).toBe(400);
    });

    test('session vitals before check-in → 409', async () => {
      const enc = await session();
      const res = await ctx.api.post(`/daycare/${enc.id}/vitals`, 'nurseA', { bpSys: 120 });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('NOT_CHECKED_IN');
    });

    test('series returns check-in then intra-session readings in order', async () => {
      const enc = await session();
      await checkIn(enc.id, { bpSys: 140 });
      await ctx.api.post(`/daycare/${enc.id}/vitals`, 'nurseA', { bpSys: 130, bloodFlowRateQb: 300, ufRemovedMl: 500 });
      await ctx.api.post(`/daycare/${enc.id}/vitals`, 'nurseA', { bpSys: 120 });
      const res = await ctx.api.get(`/daycare/${enc.id}/vitals`, 'nurseA');
      const bp = res.body.data.filter((r: any) => r.obsType === 'bp_sys');
      expect(bp.map((r: any) => [r.phase, r.value])).toEqual([['check_in', 140], ['intra_session', 130], ['intra_session', 120]]);
      expect(res.body.data.some((r: any) => r.obsType === 'dialysis_uf' && r.value === 500)).toBe(true);
    });

    test('intra-session hypotension alerts', async () => {
      const enc = await session();
      await checkIn(enc.id);
      const res = await ctx.api.post(`/daycare/${enc.id}/vitals`, 'nurseA', { bpSys: 82 });
      expect(res.body.data.alertId).not.toBeNull();
    });

    test('intra-session entry with no reading → 400', async () => {
      const enc = await session();
      await checkIn(enc.id);
      expect((await ctx.api.post(`/daycare/${enc.id}/vitals`, 'nurseA', { notes: 'ok' })).status).toBe(400);
    });
  });

  describe('dialysis session', () => {
    test('session note and pre-dialysis observations', async () => {
      const enc = await session();
      const res = await ctx.api.post(`/daycare/${enc.id}/session`, 'nurseA', dialysis());
      expect(res.status).toBe(201);
      const note = await prisma.clinicalNote.findUniqueOrThrow({ where: { id: res.body.data.dialysisNoteId } });
      expect((note.content as any).fluidOverloadKg).toBe(2.5);
    });

    test('catheter access without a bruit answer is stored as unknown, not assumed', async () => {
      const enc = await session();
      const body = dialysis({ accessType: 'permcath' });
      delete (body as any).accessBruitThrillPresent;
      const res = await ctx.api.post(`/daycare/${enc.id}/session`, 'nurseA', body);
      const note = await prisma.clinicalNote.findUniqueOrThrow({ where: { id: res.body.data.dialysisNoteId } });
      expect((note.content as any).accessBruitThrillPresent).toBeNull();
    });

    test('a complication alerts the duty doctor (hypotension level 3)', async () => {
      const enc = await session();
      const res = await ctx.api.post(`/daycare/${enc.id}/session`, 'nurseA', dialysis({ status: 'completed', complications: 'hypotension', postDialysisBpSys: 85, postDialysisBpDia: 50 }));
      const alert = await prisma.alert.findFirstOrThrow({ where: { encounterId: enc.id, alertType: 'dialysis_complication_alert' } });
      expect(alert.level).toBe(3);
      expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
      expect(res.body.data.abnormal).toEqual(['bp_sys 85']);
    });

    test('dialysis on a non-daycare encounter → 400', async () => {
      const enc = await session({ encounterType: 'ipd', status: 'admitted' });
      expect((await ctx.api.post(`/daycare/${enc.id}/session`, 'nurseA', dialysis())).status).toBe(400);
    });

    test('completed session charts fluid removed as output', async () => {
      const enc = await session();
      await ctx.api.post(`/daycare/${enc.id}/session`, 'nurseA', dialysis({ status: 'completed', actualFluidRemovedMl: 2300, postDialysisWeightKg: 66.2 }));
      const out = await prisma.observation.findFirstOrThrow({ where: { encounterId: enc.id, obsType: 'output' } });
      expect(Number(out.valueNum)).toBe(2300);
    });
  });
});
