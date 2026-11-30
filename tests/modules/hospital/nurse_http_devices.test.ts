jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Lines, drains, catheters, wounds and pressure sores over HTTP (review D16).
import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, NURSE_API } from '../../helpers/nurseHttpFixture';

const HOUR = 3600000;
// 1×1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

describe('Nurse HTTP: devices and wounds', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  async function insert(deviceType = 'iv_cannula', extra: Record<string, unknown> = {}) {
    const res = await ctx.api.post(`/encounters/${ctx.encounter.id}/devices`, 'nurseA', { deviceType, site: 'Left forearm', size: '20G', ...extra });
    expect(res.status).toBe(201);
    return res.body.data;
  }

  async function wound(woundType?: string) {
    const res = await ctx.api.post(`/encounters/${ctx.encounter.id}/wounds`, 'nurseA', {
      site: 'Sacrum', ...(woundType ? { woundType } : {}), woundStage: 'stage_2', lengthCm: 2, widthCm: 1.5, exudate: 'scant',
      exudateType: 'serous', woundBed: 'granulating', treatmentPlan: 'Hydrocolloid, reposition 2-hourly', dressingType: 'Hydrocolloid',
    });
    expect(res.status).toBe(201);
    return res.body.data;
  }

  const check = (id: string, body: Record<string, unknown> = {}, who = 'nurseA') => ctx.api.post(`/devices/${id}/check`, who, body);

  describe('insert', () => {
    test.each([
      ['iv_cannula', 72],
      ['central_line', 168],
      ['urinary_catheter', 168],
      ['drain', 24],
    ])('%s review is due after %i h by default', async (type, hours) => {
      const d = await insert(type);
      const due = (new Date(d.reviewDueAt).getTime() - new Date(d.insertedAt).getTime()) / HOUR;
      expect(due).toBeCloseTo(hours, 3);
    });

    test('Admin setting overrides the review interval', async () => {
      await prisma.hospitalSetting.upsert({
        where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'clinical' } },
        update: { value: { device_review_hours: { ng_tube: 48 } } },
        create: { hospitalId: ctx.hospitalId, section: 'clinical', value: { device_review_hours: { ng_tube: 48 } } },
      });
      const d = await insert('ng_tube');
      expect((new Date(d.reviewDueAt).getTime() - new Date(d.insertedAt).getTime()) / HOUR).toBeCloseTo(48, 3);
    });

    test('a site-check task linked to the device is created', async () => {
      const d = await insert();
      const t = await prisma.task.findFirst({ where: { sourceType: 'patient_device', sourceId: d.id } });
      expect(t?.status).toBe('pending');
      expect(t?.taskNo).not.toMatch(/^DEV-/);
    });

    test('a nurse without access cannot insert', async () => {
      const res = await ctx.api.post(`/encounters/${ctx.encounter.id}/devices`, 'nurseB', { deviceType: 'iv_cannula', site: 'Left hand' });
      expect(res.status).toBe(403);
    });

    test('unknown device type is refused', async () => {
      const res = await ctx.api.post(`/encounters/${ctx.encounter.id}/devices`, 'nurseA', { deviceType: 'jetpack', site: 'Back' });
      expect(res.status).toBe(400);
    });
  });

  describe('site checks', () => {
    test('a check updates only that device and advances its review', async () => {
      const a = await insert();
      const b = await insert();
      const before = await prisma.patientDevice.findUnique({ where: { id: b.id } });
      const res = await check(a.id, { phlebitisScore: 0 });
      expect(res.status).toBe(200);
      const rowA = await prisma.patientDevice.findUnique({ where: { id: a.id } });
      const rowB = await prisma.patientDevice.findUnique({ where: { id: b.id } });
      expect((rowA?.checks as any[]).length).toBe(1);
      expect((rowB?.checks as any[]).length).toBe(0);
      expect(rowB?.reviewDueAt?.getTime()).toBe(before?.reviewDueAt?.getTime());
      expect(rowA!.reviewDueAt!.getTime() - Date.now()).toBeGreaterThan(71 * HOUR);
    });

    test('only that device’s check task is closed and the next one scheduled', async () => {
      const a = await insert();
      const b = await insert();
      await check(a.id);
      const tasksA = await prisma.task.findMany({ where: { sourceId: a.id }, orderBy: { createdAt: 'asc' } });
      const tasksB = await prisma.task.findMany({ where: { sourceId: b.id } });
      expect(tasksA.map((t) => t.status)).toEqual(['done', 'pending']);
      expect(tasksB.map((t) => t.status)).toEqual(['pending']);
    });

    test('concurrent checks are all kept', async () => {
      const d = await insert();
      const results = await Promise.all([check(d.id, { notes: 'one' }), check(d.id, { notes: 'two' }), check(d.id, { notes: 'three' })]);
      expect(results.every((r) => r.status === 200)).toBe(true);
      const row = await prisma.patientDevice.findUnique({ where: { id: d.id } });
      expect((row?.checks as any[]).map((c) => c.notes).sort()).toEqual(['one', 'three', 'two']);
    });

    test('phlebitis score 2 raises one device complication alert', async () => {
      const d = await insert();
      const res = await check(d.id, { phlebitisScore: 2 });
      expect(res.body.data.hasComplication).toBe(true);
      await check(d.id, { phlebitisScore: 3 });
      const alerts = await prisma.alert.findMany({ where: { sourceType: 'device', sourceId: d.id, status: { in: ['open', 'escalated'] } } });
      expect(alerts).toHaveLength(1);
      expect(alerts[0].alertType).toBe('device_complication');
    });

    test('a clean check raises no alert', async () => {
      const d = await insert();
      const res = await check(d.id, { phlebitisScore: 0, redness: true });
      expect(res.body.data.hasComplication).toBe(false);
      expect(await prisma.alert.count({ where: { sourceType: 'device', sourceId: d.id } })).toBe(0);
    });

    test('a removed device cannot be checked', async () => {
      const d = await insert();
      await ctx.api.post(`/devices/${d.id}/remove`, 'nurseA', { removalReason: 'Completed therapy' });
      const res = await check(d.id);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DEVICE_NOT_ACTIVE');
    });

    test('a nurse without access cannot check', async () => {
      const d = await insert();
      expect((await check(d.id, {}, 'nurseB')).status).toBe(403);
    });

    test('phlebitis score out of range is refused', async () => {
      const d = await insert();
      expect((await check(d.id, { phlebitisScore: 9 })).status).toBe(400);
    });
  });

  describe('removal', () => {
    test('removal records reason, who and when, and stops its checks', async () => {
      const d = await insert();
      const res = await ctx.api.post(`/devices/${d.id}/remove`, 'nurseA', { removalReason: 'Blocked cannula' });
      expect(res.status).toBe(200);
      const row = await prisma.patientDevice.findUnique({ where: { id: d.id } });
      expect(row?.status).toBe('removed');
      expect(row?.removedBy).toBe(ctx.users.nurseA.id);
      const open = await prisma.task.count({ where: { sourceId: d.id, status: 'pending' } });
      expect(open).toBe(0);
    });

    test('removal happens only once', async () => {
      const d = await insert();
      await ctx.api.post(`/devices/${d.id}/remove`, 'nurseA', { removalReason: 'Blocked cannula' });
      const again = await ctx.api.post(`/devices/${d.id}/remove`, 'nurseA', { removalReason: 'Again' });
      expect(again.status).toBe(409);
    });

    test('removal time cannot be in the future', async () => {
      const d = await insert();
      const res = await ctx.api.post(`/devices/${d.id}/remove`, 'nurseA', { removalReason: 'Planned', removedAt: new Date(Date.now() + HOUR).toISOString() });
      expect(res.status).toBe(400);
    });

    test('removal time cannot be before insertion', async () => {
      const d = await insert();
      const res = await ctx.api.post(`/devices/${d.id}/remove`, 'nurseA', { removalReason: 'Typo', removedAt: new Date(Date.now() - 48 * HOUR).toISOString() });
      expect(res.status).toBe(400);
    });

    test('unknown device → 404', async () => {
      const res = await ctx.api.post(`/devices/00000000-0000-4000-8000-000000000000/remove`, 'nurseA', { removalReason: 'Ghost' });
      expect(res.status).toBe(404);
    });
  });

  describe('wounds, pressure sores and photos', () => {
    test('a pressure sore is recorded as such', async () => {
      const w = await wound('pressure_sore');
      expect((await prisma.patientDevice.findUnique({ where: { id: w.woundId } }))?.deviceType).toBe('pressure_sore');
    });

    test('photo upload stores a file and appends it', async () => {
      const w = await wound();
      const res = await request(app)
        .post(`${NURSE_API}/devices/${w.woundId}/photos`)
        .set(ctx.auth('nurseA'))
        .field('caption', 'Day 1')
        .attach('photo', PNG, 'wound.png');
      expect(res.status).toBe(200);
      expect(res.body.data.latestPhoto.photoUrl).toMatch(/^nurse-photos\/.+\.png$/);
      const row = await prisma.patientDevice.findUnique({ where: { id: w.woundId } });
      expect((row?.details as any).photos).toHaveLength(1);
    });

    test('photos on a pressure sore are allowed', async () => {
      const w = await wound('pressure_sore');
      const res = await ctx.api.post(`/devices/${w.woundId}/photo`, 'nurseA', { photoUrl: 'nurse-photos/existing.png' });
      expect(res.status).toBe(200);
    });

    test('photos on an IV line are refused', async () => {
      const d = await insert();
      const res = await ctx.api.post(`/devices/${d.id}/photos`, 'nurseA', { photoUrl: 'x.png' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('NOT_A_WOUND');
    });

    test('a non-image file is refused', async () => {
      const w = await wound();
      const res = await request(app)
        .post(`${NURSE_API}/devices/${w.woundId}/photos`)
        .set(ctx.auth('nurseA'))
        .attach('photo', Buffer.from('hello'), 'notes.txt');
      expect(res.status).toBe(400);
    });

    test('neither file nor photoUrl is refused', async () => {
      const w = await wound();
      expect((await ctx.api.post(`/devices/${w.woundId}/photos`, 'nurseA', {})).status).toBe(400);
    });

    test('concurrent photos are all kept', async () => {
      const w = await wound();
      await Promise.all(['a', 'b', 'c'].map((n) => ctx.api.post(`/devices/${w.woundId}/photos`, 'nurseA', { photoUrl: `nurse-photos/${n}.png` })));
      const row = await prisma.patientDevice.findUnique({ where: { id: w.woundId } });
      expect((row?.details as any).photos).toHaveLength(3);
    });
  });
});
