jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Shift handover, acknowledgement, shift close and transfer acceptance over HTTP (review D7/H6, D17, C13).
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';
import { listOverdueHandoverAcks } from '../../../src/modules/hospital/nurse/handover/handover.service';

const HOUR = 3600000;

describe('Nurse HTTP: handover, shift close, transfers', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  const sbar = (patientId: string, extra: Record<string, unknown> = {}) => ({
    patientId, situation: 'Post-op day 1', assessment: 'Stable', recommendation: 'Mobilise', ...extra,
  });

  /** A nurse with one admitted patient of her own on the base ward */
  async function nurseWithPatient() {
    const key = `n${uniq()}`;
    await ctx.makeUser(key, 'nurse', 'staff_nurse_ward');
    const bed = await ctx.makeBed();
    const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
    await ctx.assign(key, [bed.id]);
    return { key, bed, patient, encounter };
  }

  async function submit(who: string, patients: any[], toKey?: string) {
    return ctx.api.post('/handovers', who, {
      shiftName: 'Morning', wardIds: [ctx.ward.id], ...(toKey ? { toUserId: ctx.users[toKey].id } : {}), content: { patients },
    });
  }

  describe('draft (D17)', () => {
    test('one SBAR entry per assigned patient with the record snapshot', async () => {
      const order = await ctx.makeOrder(ctx.encounter);
      await ctx.makeDue(ctx.encounter, order.id, new Date(Date.now() + HOUR));
      await prisma.observation.createMany({
        data: [
          { hospitalId: ctx.hospitalId, patientId: ctx.patient.id, encounterId: ctx.encounter.id, obsType: 'pulse', valueNum: 88, recordedAt: new Date(), status: 'valid', recordedBy: ctx.users.nurseA.id, recordedRole: 'nurse' },
          { hospitalId: ctx.hospitalId, patientId: ctx.patient.id, encounterId: ctx.encounter.id, obsType: 'ews', valueNum: 3, recordedAt: new Date(), status: 'valid', recordedBy: ctx.users.nurseA.id, recordedRole: 'nurse' },
          { hospitalId: ctx.hospitalId, patientId: ctx.patient.id, encounterId: ctx.encounter.id, obsType: 'intake', valueNum: 500, unit: 'ml', recordedAt: new Date(), status: 'valid', recordedBy: ctx.users.nurseA.id, recordedRole: 'nurse' },
        ] as any,
      });
      const res = await ctx.api.get('/handovers/draft', 'nurseA');
      expect(res.status).toBe(200);
      const p = res.body.draftPatients.find((x: any) => x.encounterId === ctx.encounter.id);
      expect(p).toBeDefined();
      expect(p.familyConcerns).toBe('');
      expect(p.snapshot.vitals.pulse.value).toBe(88);
      expect(p.snapshot.ews.score).toBe(3);
      expect(p.snapshot.intakeOutput.intakeMl).toBe(500);
      expect(p.snapshot.dosesDueNext4h.length).toBeGreaterThanOrEqual(1);
      expect(p.assessment).toContain('EWS 3');
    });

    test('pending tasks carry their not-done reasons; missed doses are listed', async () => {
      const { key, patient, encounter } = await nurseWithPatient();
      await prisma.task.create({
        data: {
          hospitalId: ctx.hospitalId, taskNo: `T-${uniq()}`.slice(0, 20), taskType: 'nursing', title: 'Ambulate', encounterId: encounter.id,
          patientId: patient.id, carriedOverCount: 1, notDoneReason: 'Dizzy', dueAt: new Date(),
        },
      });
      const order = await ctx.makeOrder(encounter);
      await ctx.makeDue(encounter, order.id, new Date(Date.now() - 20 * 60000));
      const res = await ctx.api.get('/handovers/draft', key);
      const p = res.body.draftPatients[0];
      expect(p.snapshot.pendingTasks[0].notDoneReason).toBe('Dizzy');
      expect(p.snapshot.dosesMissedInShift.length).toBe(1);
    });

    test('a nurse with no assignment gets an empty draft', async () => {
      await ctx.makeUser('idle', 'nurse', 'staff_nurse_ward');
      const res = await ctx.api.get('/handovers/draft', 'idle');
      expect(res.body.patientCount).toBe(0);
    });
  });

  describe('submit (D17)', () => {
    test('stores per-patient ack flags, server snapshot and the settings ack window', async () => {
      await prisma.hospitalSetting.upsert({
        where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'shifts' } },
        update: { value: { handover_ack_timeout_minutes: 20 } },
        create: { hospitalId: ctx.hospitalId, section: 'shifts', value: { handover_ack_timeout_minutes: 20 } },
      });
      const { key, patient } = await nurseWithPatient();
      const res = await submit(key, [sbar(patient.id, { familyConcerns: 'Daughter worried about pain' })], 'nurseB');
      expect(res.status).toBe(201);
      const row = await prisma.handover.findUnique({ where: { id: res.body.handover.id } });
      const p = (row?.content as any).patients[0];
      expect(p.acknowledged).toBe(false);
      expect(p.familyConcerns).toBe('Daughter worried about pain');
      expect(p.snapshot).toBeTruthy();
      const mins = (row!.ackDueAt!.getTime() - row!.createdAt.getTime()) / 60000;
      expect(mins).toBeCloseTo(20, 0);
    });

    test('the incoming nurse is notified', async () => {
      const { key, patient } = await nurseWithPatient();
      const res = await submit(key, [sbar(patient.id)], 'nurseB');
      const n = await prisma.notification.findFirst({
        where: { userId: ctx.users.nurseB.id, type: 'NURSE_HANDOVER_RECEIVED', data: { path: ['handoverId'], equals: res.body.handover.id } },
      });
      expect(n).not.toBeNull();
    });

    test('a patient she does not care for cannot be handed over', async () => {
      const { key } = await nurseWithPatient();
      const res = await submit(key, [sbar(ctx.patient.id)]);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NO_PATIENT_ACCESS');
    });

    test('a patient twice is refused', async () => {
      const { key, patient } = await nurseWithPatient();
      expect((await submit(key, [sbar(patient.id), sbar(patient.id)])).status).toBe(400);
    });

    test('handover to herself is refused', async () => {
      const { key, patient } = await nurseWithPatient();
      expect((await submit(key, [sbar(patient.id)], key)).status).toBe(400);
    });

    test('handover to a doctor is refused', async () => {
      const { key, patient } = await nurseWithPatient();
      expect((await submit(key, [sbar(patient.id)], 'doctor')).status).toBe(400);
    });
  });

  describe('acknowledge (D17)', () => {
    async function handedTo(toKey?: string) {
      const n = await nurseWithPatient();
      const second = await ctx.makeEncounter({ bedId: (await ctx.makeBed()).id });
      await ctx.assign(n.key, [second.encounter.currentBedId!]);
      const res = await submit(n.key, [sbar(n.patient.id), sbar(second.patient.id)], toKey);
      return { ...n, second, id: res.body.handover.id as string };
    }

    test('partial acknowledgement flags those patients only', async () => {
      const h = await handedTo('nurseB');
      const res = await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'nurseB', { patientIds: [h.patient.id] });
      expect(res.status).toBe(200);
      const row = await prisma.handover.findUnique({ where: { id: h.id } });
      expect(row?.status).toBe('pending');
      const flags = (row?.content as any).patients.map((p: any) => p.acknowledged);
      expect(flags).toEqual([true, false]);
    });

    test('acknowledging the rest completes the handover', async () => {
      const h = await handedTo('nurseB');
      await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'nurseB', { patientIds: [h.patient.id] });
      await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'nurseB', {});
      const row = await prisma.handover.findUnique({ where: { id: h.id } });
      expect(row?.status).toBe('acknowledged');
      expect(row?.acknowledgedBy).toBe(ctx.users.nurseB.id);
    });

    test('another nurse cannot acknowledge a handover addressed to someone else', async () => {
      const h = await handedTo('nurseB');
      const res = await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'witness', {});
      expect(res.status).toBe(403);
    });

    test('the ward’s charge nurse can acknowledge', async () => {
      const h = await handedTo('nurseB');
      expect((await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'charge', {})).status).toBe(200);
    });

    test('the outgoing nurse cannot acknowledge her own handover', async () => {
      const h = await handedTo('nurseB');
      expect((await ctx.api.post(`/handovers/${h.id}/acknowledge`, h.key, {})).status).toBe(403);
    });

    test('acknowledging twice → 409', async () => {
      const h = await handedTo('nurseB');
      await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'nurseB', {});
      const res = await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'nurseB', {});
      expect(res.status).toBe(409);
    });

    test('a patient not in the handover is refused', async () => {
      const h = await handedTo('nurseB');
      const res = await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'nurseB', { patientIds: [ctx.patient.id] });
      expect(res.status).toBe(400);
    });

    test('unaddressed handover: any nurse working on the ward may acknowledge', async () => {
      const h = await handedTo();
      expect((await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'nurseA', {})).status).toBe(200);
    });

    test('pending list shows handovers addressed to her, not her own', async () => {
      const h = await handedTo('nurseB');
      const mine = await ctx.api.get('/handovers/pending', 'nurseB');
      expect(mine.body.map((x: any) => x.id)).toContain(h.id);
      const own = await ctx.api.get('/handovers/pending', h.key);
      expect(own.body.map((x: any) => x.id)).not.toContain(h.id);
    });

    test('overdue list for the escalation job', async () => {
      const h = await handedTo('nurseB');
      const later = new Date(Date.now() + 2 * HOUR);
      const rows = await listOverdueHandoverAcks(ctx.hospitalId, later);
      const row = rows.find((r) => r.handoverId === h.id);
      expect(row).toMatchObject({ fromUserId: ctx.users[h.key].id, toUserId: ctx.users.nurseB.id, wardId: ctx.ward.id });
      expect(row!.dueAt.getTime()).toBeLessThan(later.getTime());
      expect((await listOverdueHandoverAcks(ctx.hospitalId, new Date())).map((r) => r.handoverId)).not.toContain(h.id);
    });

    test('acknowledged handovers are not overdue', async () => {
      const h = await handedTo('nurseB');
      await ctx.api.post(`/handovers/${h.id}/acknowledge`, 'nurseB', {});
      const rows = await listOverdueHandoverAcks(ctx.hospitalId, new Date(Date.now() + 2 * HOUR));
      expect(rows.map((r) => r.handoverId)).not.toContain(h.id);
    });
  });

  describe('shift close (D7 / H6)', () => {
    const close = (who: string, body: Record<string, unknown> = {}) => ctx.api.post('/shift/close', who, { wardId: ctx.ward.id, ...body });

    test('without a handover for her patients → 409 HANDOVER_REQUIRED', async () => {
      const n = await nurseWithPatient();
      const res = await close(n.key);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('HANDOVER_REQUIRED');
    });

    test('with a handover covering her patients the shift closes and her assignments end', async () => {
      const n = await nurseWithPatient();
      await submit(n.key, [sbar(n.patient.id)], 'nurseB');
      const res = await close(n.key);
      expect(res.status).toBe(200);
      const a = await prisma.nurseAssignment.findFirst({ where: { nurseUserId: ctx.users[n.key].id } });
      expect(a?.status).toBe('ended');
      const log = await prisma.auditLog.findFirst({ where: { hospitalId: ctx.hospitalId, action: 'nurse.shift_closed', userId: ctx.users[n.key].id } });
      expect(log).not.toBeNull();
    });

    test('her own patient’s open level-2 alert blocks', async () => {
      const n = await nurseWithPatient();
      await submit(n.key, [sbar(n.patient.id)], 'nurseB');
      await prisma.alert.create({
        data: { hospitalId: ctx.hospitalId, encounterId: n.encounter.id, patientId: n.patient.id, alertType: 'vital_abnormal', level: 2, message: 'SpO2 88', status: 'open' },
      });
      const res = await close(n.key);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('OPEN_CRITICAL_ALERTS');
    });

    test('another patient’s alert does not block', async () => {
      await prisma.alert.create({
        data: { hospitalId: ctx.hospitalId, encounterId: ctx.encounter.id, patientId: ctx.patient.id, alertType: 'vital_abnormal', level: 3, message: 'not hers', status: 'open' },
      });
      const n = await nurseWithPatient();
      await submit(n.key, [sbar(n.patient.id)], 'nurseB');
      expect((await close(n.key)).status).toBe(200);
    });

    test('a level-1 alert does not block', async () => {
      const n = await nurseWithPatient();
      await submit(n.key, [sbar(n.patient.id)], 'nurseB');
      await prisma.alert.create({
        data: { hospitalId: ctx.hospitalId, encounterId: n.encounter.id, patientId: n.patient.id, alertType: 'info', level: 1, message: 'fyi', status: 'open' },
      });
      expect((await close(n.key)).status).toBe(200);
    });

    test('charge nurse override with a reason closes despite the alert, audited', async () => {
      const n = await nurseWithPatient();
      await submit(n.key, [sbar(n.patient.id)], 'nurseB');
      await prisma.alert.create({
        data: { hospitalId: ctx.hospitalId, encounterId: n.encounter.id, patientId: n.patient.id, alertType: 'vital_abnormal', level: 2, message: 'BP low', status: 'open' },
      });
      const token = await ctx.confirmToken(n.key, 'charge', 'general');
      const res = await close(n.key, { chargeOverrideToken: token, overrideReason: 'Doctor at bedside, handed over verbally' });
      expect(res.status).toBe(200);
      expect(res.body.overrideBy).toBe(ctx.users.charge.id);
      const log = await prisma.auditLog.findFirst({ where: { hospitalId: ctx.hospitalId, action: 'nurse.shift_closed_override', userId: ctx.users[n.key].id } });
      expect((log?.newValues as any).overrideReason).toContain('Doctor at bedside');
    });

    test('override without a reason is refused', async () => {
      const n = await nurseWithPatient();
      const token = await ctx.confirmToken(n.key, 'charge', 'general');
      const res = await close(n.key, { chargeOverrideToken: token });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('REASON_REQUIRED');
    });

    test('override from a nurse who is not the ward’s charge nurse is refused', async () => {
      const n = await nurseWithPatient();
      const token = await ctx.confirmToken(n.key, 'witness', 'general');
      const res = await close(n.key, { chargeOverrideToken: token, overrideReason: 'Please let me go home' });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NOT_CHARGE_NURSE');
    });

    test('a nurse with no patients on the ward closes without a handover', async () => {
      await ctx.makeUser('float', 'nurse', 'staff_nurse_ward');
      expect((await close('float')).status).toBe(200);
    });
  });

  describe('transfer acceptance (C13)', () => {
    async function pendingTransfer() {
      const target = await ctx.makeWard('Receiving');
      const fromBed = await ctx.makeBed();
      const toBed = await ctx.makeBed('reserved', target.room.id);
      const { patient, encounter } = await ctx.makeEncounter({ bedId: fromBed.id });
      await prisma.encounterLocation.updateMany({ where: { encounterId: encounter.id }, data: { status: 'released', releasedAt: new Date() } as any });
      await prisma.encounterLocation.create({
        data: { hospitalId: ctx.hospitalId, encounterId: encounter.id, bedId: toBed.id, status: 'reserved', reservedAt: new Date() },
      });
      const note = await prisma.clinicalNote.create({
        data: {
          hospitalId: ctx.hospitalId, patientId: patient.id, encounterId: encounter.id, noteType: 'transfer_handover',
          content: { sbar: {}, targetWardId: target.ward.id, targetBedId: toBed.id }, authorId: ctx.users.nurseA.id,
          authorRole: 'nurse', writtenAt: new Date(), status: 'signed', signedAt: new Date(),
        },
      });
      const receiver = `r${uniq()}`;
      await ctx.makeUser(receiver, 'nurse', 'staff_nurse_ward');
      const own = await ctx.makeBed('available', target.room.id);
      await ctx.assign(receiver, [own.id], { wardId: target.ward.id });
      return { target, toBed, encounter, note, receiver };
    }

    test('a nurse of the receiving ward accepts; the handover note is marked accepted and leaves the incoming list', async () => {
      const t = await pendingTransfer();
      const before = await ctx.api.get('/transfers/incoming', t.receiver, { ward: t.target.ward.id });
      expect(before.body.data.map((x: any) => x.handoverId)).toContain(t.note.id);
      const res = await ctx.api.post(`/transfers/${t.encounter.id}/accept`, t.receiver, { targetBedId: t.toBed.id });
      expect(res.status).toBe(200);
      const addendum = await prisma.clinicalNote.findFirst({ where: { previousVersionId: t.note.id, noteType: 'addendum' } });
      expect((addendum?.content as any).accepted_by).toBe(ctx.users[t.receiver].id);
      const after = await ctx.api.get('/transfers/incoming', t.receiver, { ward: t.target.ward.id });
      expect(after.body.data.map((x: any) => x.handoverId)).not.toContain(t.note.id);
    });

    test('a nurse of the sending ward cannot accept', async () => {
      const t = await pendingTransfer();
      const res = await ctx.api.post(`/transfers/${t.encounter.id}/accept`, 'nurseA', { targetBedId: t.toBed.id });
      expect(res.status).toBe(403);
      expect(await prisma.clinicalNote.count({ where: { previousVersionId: t.note.id } })).toBe(0);
    });

    test('the wrong target bed is refused', async () => {
      const t = await pendingTransfer();
      const res = await ctx.api.post(`/transfers/${t.encounter.id}/accept`, t.receiver, { targetBedId: ctx.beds[1].id });
      expect(res.status).toBe(409);
    });
  });
});
