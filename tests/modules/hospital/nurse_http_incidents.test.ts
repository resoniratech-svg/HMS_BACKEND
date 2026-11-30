// Incidents over HTTP (C11): counter numbers, alerts with a recipient, review only by the nursing superintendent /
// MOD and never by the reporter, list scoped to the reporter unless the viewer is a reviewer.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';

describe('Nurse incidents over HTTP', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('supt', 'nurse', 'nursing_superintendent');
    await ctx.makeUser('modUser', 'doctor');
    await ctx.roster('modUser', 'mod', []);
    await ctx.makeUser('suptRostered', 'nurse', 'staff_nurse_ward');
    await ctx.roster('suptRostered', 'superintendent', []);
  });
  afterAll(async () => ctx.cleanup());

  const body = (o: Record<string, any> = {}) => ({
    incidentType: 'fall',
    harmLevel: 'minor',
    description: 'Patient slipped near the bathroom while walking unassisted',
    encounterId: ctx.encounter.id,
    ...o,
  });
  const report = (who: string, o: Record<string, any> = {}) => ctx.api.post('/incidents', who, body(o));
  const review = (id: string, who: string, o: Record<string, any> = {}) =>
    ctx.api.post(`/incidents/${id}/review`, who, { status: 'under_review', findings: 'Floor was wet', actionsTaken: 'Signage placed', ...o });

  describe('reporting', () => {
    test('incident number comes from the incident counter', async () => {
      const res = await report('nurseA');
      expect(res.status).toBe(201);
      expect(res.body.data.incident.incidentNo).toMatch(/^INC-\d{6}$/);
    });

    test('consecutive reports get consecutive numbers', async () => {
      const a = await report('nurseA');
      const b = await report('nurseA');
      const n = (s: string) => Number(s.replace('INC-', ''));
      expect(n(b.body.data.incident.incidentNo)).toBe(n(a.body.data.incident.incidentNo) + 1);
    });

    test('concurrent reports never share a number', async () => {
      const results = await Promise.all([1, 2, 3, 4].map(() => report('nurseA')));
      const numbers = results.map((r) => r.body.data.incident.incidentNo);
      expect(new Set(numbers).size).toBe(4);
    });

    test('patient is taken from the encounter', async () => {
      const res = await report('nurseA');
      expect(res.body.data.incident.patientId).toBe(ctx.encounter.patientId);
    });

    test('patient that does not match the encounter → 400', async () => {
      const other = await ctx.makeEncounter();
      const res = await report('nurseA', { patientId: other.patient.id });
      expect(res.status).toBe(400);
    });

    test('a future time → 400', async () => {
      const res = await report('nurseA', { occurredAt: new Date(Date.now() + 3600000).toISOString() });
      expect(res.status).toBe(400);
    });

    test.each([
      ['moderate', 2],
      ['severe', 3],
      ['death', 3],
    ])('harm %s alerts the nursing superintendent at level %i', async (harm, level) => {
      const res = await report('nurseA', { harmLevel: harm });
      const alert = await prisma.alert.findFirstOrThrow({ where: { sourceId: res.body.data.incident.id } });
      expect(alert.level).toBe(level);
      expect(alert.toRoleCode).toBe('nursing_superintendent');
      expect(alert.toUserId).toBe(ctx.users.suptRostered.id);
    });

    test('minor harm raises no alert', async () => {
      const res = await report('nurseA', { harmLevel: 'minor' });
      expect(res.body.data.alertId).toBeNull();
      expect(await prisma.alert.count({ where: { sourceId: res.body.data.incident.id } })).toBe(0);
    });

    test('wrong patient alerts even without harm', async () => {
      const res = await report('nurseA', { incidentType: 'wrong_patient', harmLevel: 'none' });
      expect(res.body.data.alertId).not.toBeNull();
    });

    test('an incident without a patient (needle-stick) still reaches the superintendent', async () => {
      const res = await report('nurseA', { incidentType: 'needle_stick', harmLevel: 'moderate', encounterId: undefined });
      expect(res.status).toBe(201);
      const alert = await prisma.alert.findFirstOrThrow({ where: { sourceId: res.body.data.incident.id } });
      expect(alert.toUserId).toBe(ctx.users.suptRostered.id);
      const n = await prisma.notification.findFirst({ where: { userId: ctx.users.suptRostered.id, type: 'ALERT_INCIDENT_REPORTED' } });
      expect(n).not.toBeNull();
    });

    test('short description → 400', async () => {
      expect((await report('nurseA', { description: 'fell' })).status).toBe(400);
    });

    test('an unknown incident type → 400', async () => {
      expect((await report('nurseA', { incidentType: 'theft' })).status).toBe(400);
    });
  });

  describe('review', () => {
    test('nursing superintendent (sub-role) can review', async () => {
      const r = await report('nurseA');
      const res = await review(r.body.data.incident.id, 'supt');
      expect(res.status).toBe(200);
      expect(res.body.data.incident.status).toBe('under_review');
      expect(res.body.data.incident.review.reviewed_by).toBe(ctx.users.supt.id);
    });

    test('MOD on duty (roster) can review', async () => {
      const r = await report('nurseA');
      expect((await review(r.body.data.incident.id, 'modUser')).status).toBe(200);
    });

    test('superintendent by roster can review', async () => {
      const r = await report('nurseA');
      expect((await review(r.body.data.incident.id, 'suptRostered')).status).toBe(200);
    });

    test('a staff nurse cannot review → 403', async () => {
      const r = await report('nurseA');
      const res = await review(r.body.data.incident.id, 'nurseB');
      expect(res.status).toBe(403);
    });

    test('the charge nurse cannot review', async () => {
      const r = await report('nurseA');
      expect((await review(r.body.data.incident.id, 'charge')).status).toBe(403);
    });

    test('the reporter cannot review their own incident, even as superintendent', async () => {
      const r = await report('supt');
      const res = await review(r.body.data.incident.id, 'supt');
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/reported/);
    });

    test('closed is final', async () => {
      const r = await report('nurseA');
      await review(r.body.data.incident.id, 'supt', { status: 'closed' });
      const res = await review(r.body.data.incident.id, 'modUser');
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('INVALID_STATUS');
    });

    test('closing records who and when, and the history keeps every step', async () => {
      const r = await report('nurseA');
      await review(r.body.data.incident.id, 'supt');
      await review(r.body.data.incident.id, 'modUser', { status: 'closed' });
      const inc = await prisma.incident.findUniqueOrThrow({ where: { id: r.body.data.incident.id } });
      expect((inc.review as any).closed_by).toBe(ctx.users.modUser.id);
      expect((inc.review as any).history.map((h: any) => h.status)).toEqual(['under_review', 'closed']);
    });

    test('PATCH review works the same', async () => {
      const r = await report('nurseA');
      const res = await ctx.api.patch(`/incidents/${r.body.data.incident.id}/review`, 'supt', { status: 'closed', findings: 'Reviewed', actionsTaken: 'Training' });
      expect(res.status).toBe(200);
      expect(res.body.data.incident.status).toBe('closed');
    });

    test('unknown incident → 404', async () => {
      expect((await review('00000000-0000-4000-8000-000000000003', 'supt')).status).toBe(404);
    });
  });

  describe('listing', () => {
    test('a staff nurse sees only her own incidents even without mine=true', async () => {
      await report('nurseB');
      const res = await ctx.api.get('/incidents', 'nurseB');
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data.every((i: any) => i.reportedBy === ctx.users.nurseB.id)).toBe(true);
    });

    test('the superintendent sees everyone’s incidents', async () => {
      const res = await ctx.api.get('/incidents', 'supt');
      const reporters = new Set(res.body.data.map((i: any) => i.reportedBy));
      expect(reporters.has(ctx.users.nurseA.id)).toBe(true);
      expect(reporters.has(ctx.users.nurseB.id)).toBe(true);
    });

    test('mine=true narrows a reviewer to her own reports', async () => {
      const res = await ctx.api.get('/incidents', 'supt', { mine: 'true' });
      expect(res.body.data.every((i: any) => i.reportedBy === ctx.users.supt.id)).toBe(true);
    });

    test('another nurse’s incident by id → 403; reporter and reviewer can open it', async () => {
      const r = await report('nurseA');
      const id = r.body.data.incident.id;
      expect((await ctx.api.get(`/incidents/${id}`, 'nurseB')).status).toBe(403);
      expect((await ctx.api.get(`/incidents/${id}`, 'nurseA')).status).toBe(200);
      expect((await ctx.api.get(`/incidents/${id}`, 'modUser')).status).toBe(200);
    });
  });
});
