// Nursing discharge clearance (C5) and death workflows over HTTP: no defaults, education note, every
// line / drain decided, returns or noReturns, wounds never bulk-removed; last offices need a recorded death.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';

describe('Nurse discharge and death over HTTP', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
  });
  afterAll(async () => ctx.cleanup());

  async function admitted(extra: Record<string, unknown> = {}) {
    const bed = await ctx.makeBed();
    const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id, extra });
    await ctx.assign('nurseA', [bed.id]);
    return { patient, encounter };
  }

  async function device(enc: { id: string; patientId: string }, deviceType: string) {
    return prisma.patientDevice.create({
      data: { hospitalId: ctx.hospitalId, patientId: enc.patientId, encounterId: enc.id, deviceType, site: 'L forearm', insertedAt: new Date() },
    });
  }

  const education = {
    medicationsExplained: true,
    woundCareExplained: true,
    dietaryAdviceGiven: true,
    activityRestrictionsExplained: true,
    emergencyContactGiven: true,
    summaryHandedToPatient: true,
  };
  const ready = (encId: string, body: Record<string, any>) => ctx.api.post(`/encounters/${encId}/nursing-ready`, 'nurseA', body);
  const educate = (encId: string) => ctx.api.post(`/encounters/${encId}/discharge-education`, 'nurseA', education);

  describe('nursing ready (C5)', () => {
    test('nothing done → 409 listing education and returns', async () => {
      const { encounter } = await admitted();
      const res = await ready(encounter.id, {});
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('CHECKLIST_INCOMPLETE');
      expect(res.body.missing).toEqual(['discharge_education', 'returns']);
    });

    test('active lines without a decision are listed', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      const cannula = await device(encounter, 'iv_cannula');
      const res = await ready(encounter.id, { noReturns: true });
      expect(res.status).toBe(409);
      expect(res.body.missing).toEqual([`device:iv_cannula:${cannula.id}`]);
    });

    test('wounds and pressure sores are not lines and are never removed', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      const wound = await device(encounter, 'wound');
      const sore = await device(encounter, 'pressure_sore');
      const res = await ready(encounter.id, { noReturns: true });
      expect(res.status).toBe(200);
      const after = await prisma.patientDevice.findMany({ where: { id: { in: [wound.id, sore.id] } } });
      expect(after.every((d) => d.status === 'active')).toBe(true);
    });

    test('a wound cannot be passed as a device decision → 400', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      const wound = await device(encounter, 'wound');
      const res = await ready(encounter.id, { noReturns: true, devices: [{ deviceId: wound.id, action: 'removed' }] });
      expect(res.status).toBe(400);
    });

    test('complete clearance sets tracker.nursing_ready {done_at, by} and removes the lines', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      const cannula = await device(encounter, 'iv_cannula');
      const res = await ready(encounter.id, { noReturns: true, devices: [{ deviceId: cannula.id, action: 'removed' }] });
      expect(res.status).toBe(200);
      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: encounter.id } });
      const nr = (enc.discharge as any).tracker.nursing_ready;
      expect(nr.by).toBe(ctx.users.nurseA.id);
      expect(new Date(nr.done_at).getTime()).toBeGreaterThan(Date.now() - 60000);
      expect(nr.no_returns).toBe(true);
      const d = await prisma.patientDevice.findUniqueOrThrow({ where: { id: cannula.id } });
      expect(d.status).toBe('removed');
      expect(d.removedBy).toBe(ctx.users.nurseA.id);
    });

    test('a retained line keeps its reason and stays active', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      const cath = await device(encounter, 'urinary_catheter');
      const res = await ready(encounter.id, { noReturns: true, devices: [{ deviceId: cath.id, action: 'retained', reason: 'Long-term catheter, urology follow-up' }] });
      expect(res.status).toBe(200);
      const d = await prisma.patientDevice.findUniqueOrThrow({ where: { id: cath.id } });
      expect(d.status).toBe('active');
      expect((d.details as any).retained_at_discharge.reason).toContain('urology');
    });

    test('retained without a reason → 400', async () => {
      const { encounter } = await admitted();
      const cath = await device(encounter, 'urinary_catheter');
      const res = await ready(encounter.id, { noReturns: true, devices: [{ deviceId: cath.id, action: 'retained' }] });
      expect(res.status).toBe(400);
    });

    test('a returns document of this encounter satisfies returns', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      const doc = await prisma.stockDocument.create({
        data: { hospitalId: ctx.hospitalId, docType: 'return_to_store', docNo: `RET-T-${Date.now()}`, lines: [], totals: { encounterId: encounter.id }, status: 'submitted' },
      });
      const res = await ready(encounter.id, { returnsDocumentId: doc.id });
      expect(res.status).toBe(200);
      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: encounter.id } });
      expect((enc.discharge as any).tracker.nursing_ready.returns_document_id).toBe(doc.id);
    });

    test('a returns document of another encounter → 400', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      const doc = await prisma.stockDocument.create({
        data: { hospitalId: ctx.hospitalId, docType: 'return_to_store', docNo: `RET-X-${Date.now()}`, lines: [], totals: { encounterId: ctx.encounter.id }, status: 'submitted' },
      });
      expect((await ready(encounter.id, { returnsDocumentId: doc.id })).status).toBe(400);
    });

    test('noReturns false is not the same as an answer → 409', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      const res = await ready(encounter.id, { noReturns: false });
      expect(res.status).toBe(409);
      expect(res.body.missing).toEqual(['returns']);
    });

    test('clearance twice → 409 ALREADY_DONE', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      await ready(encounter.id, { noReturns: true });
      const res = await ready(encounter.id, { noReturns: true });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('ALREADY_DONE');
    });

    test('earlier tracker steps are kept', async () => {
      const { encounter } = await admitted({ discharge: { tracker: { doctor_summary: { done_at: '2026-10-01T00:00:00Z' } } } });
      await educate(encounter.id);
      await ready(encounter.id, { noReturns: true });
      const enc = await prisma.encounter.findUniqueOrThrow({ where: { id: encounter.id } });
      expect((enc.discharge as any).tracker.doctor_summary.done_at).toBe('2026-10-01T00:00:00Z');
    });

    test('reception is told the patient is clear', async () => {
      const { encounter } = await admitted();
      await educate(encounter.id);
      await ready(encounter.id, { noReturns: true });
      const alert = await prisma.alert.findFirst({ where: { encounterId: encounter.id, alertType: 'patient_nursing_discharge_ready' } });
      expect(alert?.toRoleCode).toBe('receptionist');
    });

    test('a nurse without access → 403', async () => {
      const { encounter } = await admitted();
      expect((await ctx.api.post(`/encounters/${encounter.id}/nursing-ready`, 'nurseB', { noReturns: true })).status).toBe(403);
    });

    test('education note records the answers', async () => {
      const { encounter } = await admitted();
      const res = await educate(encounter.id);
      expect(res.status).toBe(201);
      const note = await prisma.clinicalNote.findFirst({ where: { encounterId: encounter.id, noteType: 'discharge_education' } });
      expect((note?.content as any).summaryHandedToPatient).toBe(true);
    });
  });

  describe('death workflow', () => {
    const lastOffices = (o: Record<string, any> = {}) => ({
      deathConfirmedAt: new Date().toISOString(),
      certifyingDoctorId: ctx.users.doctor.id,
      linesRemoved: true,
      bodyCleansedAndOrificesPacked: true,
      identificationTagsApplied: true,
      shroudApplied: true,
      ...o,
    });

    test('last offices before the doctor records death → 409 DEATH_NOT_RECORDED', async () => {
      const { encounter } = await admitted();
      const res = await ctx.api.post(`/encounters/${encounter.id}/last-offices`, 'nurseA', lastOffices());
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DEATH_NOT_RECORDED');
    });

    test('last offices items are required, not defaulted', async () => {
      const { encounter } = await admitted({ status: 'expired', expiredAt: new Date() });
      const body = lastOffices();
      delete (body as any).shroudApplied;
      expect((await ctx.api.post(`/encounters/${encounter.id}/last-offices`, 'nurseA', body)).status).toBe(400);
    });

    test('after death: lines removed, wounds left documented', async () => {
      const { encounter } = await admitted({ status: 'expired', expiredAt: new Date() });
      const line = await device(encounter, 'central_line');
      const wound = await device(encounter, 'wound');
      const res = await ctx.api.post(`/encounters/${encounter.id}/last-offices`, 'nurseA', lastOffices());
      expect(res.status).toBe(201);
      expect((await prisma.patientDevice.findUniqueOrThrow({ where: { id: line.id } })).status).toBe('removed');
      expect((await prisma.patientDevice.findUniqueOrThrow({ where: { id: wound.id } })).status).toBe('active');
    });

    test('body handover needs the death certificate answer', async () => {
      const { encounter } = await admitted({ status: 'expired', expiredAt: new Date() });
      const res = await ctx.api.post(`/encounters/${encounter.id}/body-handover`, 'nurseA', {
        destination: 'mortuary',
        releasedTo: 'Mortuary attendant',
        relationshipOrRole: 'Staff',
      });
      expect(res.status).toBe(400);
    });

    test('body handover before death is recorded → 409', async () => {
      const { encounter } = await admitted();
      const res = await ctx.api.post(`/encounters/${encounter.id}/body-handover`, 'nurseA', {
        destination: 'mortuary',
        releasedTo: 'Mortuary attendant',
        relationshipOrRole: 'Staff',
        deathCertificateHanded: false,
      });
      expect(res.status).toBe(409);
    });
  });
});
