jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Nurse alerts over HTTP: list scoped to the nurse, acknowledgement rules, SBAR escalation through the escalation
// chain with the doctor's response recorded later, and lab / radiology results notified to the assigned nurse
// (critical results need the nurse's acknowledgement before discharge).

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';
import {
  notifyResultToNurse,
  notifyPendingResultsToNurses,
} from '../../../src/modules/hospital/clinical/results-gating/resultsGating.service';

describe('Nurse alerts, escalation & result notification (HTTP)', () => {
  let ctx: NurseFixture;
  let orderSeq = 0;

  const alerts = (who = 'nurseA', query: Record<string, any> = {}) => ctx.api.get('/alerts', who, query);
  const find = (res: any, id: string) => res.body.data.find((a: any) => a.id === id);
  const ack = (id: string, who = 'nurseA', body: Record<string, any> = {}) => ctx.api.post(`/alerts/${id}/acknowledge`, who, body);

  async function alert(o: { encounterId?: string | null; patientId?: string | null; toUserId?: string | null; toRoleCode?: string | null; status?: string; level?: number; ackDueAt?: Date; alertType?: string } = {}) {
    return prisma.alert.create({
      data: {
        hospitalId: ctx.hospitalId,
        encounterId: o.encounterId === undefined ? ctx.encounter.id : o.encounterId,
        patientId: o.patientId === undefined ? ctx.patient.id : o.patientId,
        alertType: o.alertType ?? 'dose_overdue',
        level: o.level ?? 1,
        message: 'Test alert',
        toUserId: o.toUserId ?? null,
        toRoleCode: o.toRoleCode === undefined ? 'assigned_nurse' : o.toRoleCode,
        ackDueAt: o.ackDueAt ?? new Date(Date.now() + 30 * 60000),
        status: o.status ?? 'open',
      },
    });
  }

  /** Patient on a bed nobody in the test is assigned to (ward of the charge nurse) */
  async function unassignedPatient() {
    const bed = await ctx.makeBed();
    return ctx.makeEncounter({ bedId: bed.id });
  }

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('dutyDoc', 'doctor', 'duty_doctor');
    await ctx.roster('dutyDoc', 'duty_doctor', []);
    await ctx.makeUser('mod', 'doctor', 'mod');
    await ctx.roster('mod', 'mod', []);
  });
  afterAll(async () => ctx.cleanup());

  // ───────────────────────────────────────────────────────────────────────────
  // List
  // ───────────────────────────────────────────────────────────────────────────
  describe('GET /alerts', () => {
    test('the assigned nurse sees alerts of her patients', async () => {
      const a = await alert();
      const res = await alerts();
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(find(res, a.id)).toMatchObject({ patientNo: ctx.patient.patientNo, canAcknowledge: true, addressedToMe: false });
    });

    test('a nurse without access to the patient does not see it', async () => {
      const a = await alert();
      expect(find(await alerts('nurseB'), a.id)).toBeUndefined();
    });

    test('an alert addressed to a nurse by name is shown to her even for another patient', async () => {
      const a = await alert({ toUserId: ctx.users.nurseB.id });
      expect(find(await alerts('nurseB'), a.id)).toMatchObject({ addressedToMe: true, canAcknowledge: true });
    });

    test('the charge nurse sees alerts of every patient in her ward', async () => {
      const { encounter, patient } = await unassignedPatient();
      const a = await alert({ encounterId: encounter.id, patientId: patient.id });
      expect(find(await alerts('charge'), a.id)).toBeDefined();
      expect(find(await alerts('nurseA'), a.id)).toBeUndefined();
    });

    test('doctor-targeted alerts of her patients are visible but not acknowledgeable', async () => {
      const a = await alert({ toRoleCode: 'duty_doctor', toUserId: ctx.users.dutyDoc.id });
      expect(find(await alerts(), a.id)).toMatchObject({ toRoleCode: 'duty_doctor', canAcknowledge: false });
    });

    test('alerts without a patient are not shown to every nurse', async () => {
      const a = await alert({ encounterId: null, patientId: null });
      expect(find(await alerts('nurseB'), a.id)).toBeUndefined();
    });

    test.each([
      [undefined, 'open', true],
      [undefined, 'escalated', true],
      [undefined, 'acknowledged', false],
      ['all', 'acknowledged', true],
      ['acknowledged', 'acknowledged', true],
      ['acknowledged', 'open', false],
      ['active', 'escalated', true],
    ])('status filter %p shows a %s alert: %p', async (status, alertStatus, shown) => {
      const a = await alert({ status: alertStatus });
      const res = await alerts('nurseA', status ? { status } : {});
      expect(!!find(res, a.id)).toBe(shown);
    });

    test('an alert past its ack deadline is marked overdue', async () => {
      const a = await alert({ ackDueAt: new Date(Date.now() - 60000) });
      expect(find(await alerts(), a.id).overdue).toBe(true);
    });

    test('critical alerts come first', async () => {
      const low = await alert({ level: 1 });
      const high = await alert({ level: 3 });
      const ids = (await alerts()).body.data.map((a: any) => a.id);
      expect(ids.indexOf(high.id)).toBeLessThan(ids.indexOf(low.id));
    });

    test('the number of escalations so far is shown', async () => {
      const a = await alert();
      await prisma.alert.update({ where: { id: a.id }, data: { status: 'escalated', escalations: [{ role: 'assigned_nurse' }, { role: 'charge_nurse' }] as any } });
      expect(find(await alerts(), a.id).escalationCount).toBe(1);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Acknowledge
  // ───────────────────────────────────────────────────────────────────────────
  describe('POST /alerts/:id/acknowledge', () => {
    test('the nurse acknowledges an alert for her patient and the action note is recorded', async () => {
      const a = await alert();
      const res = await ack(a.id, 'nurseA', { actionNote: 'Dose given late, doctor informed' });
      expect(res.status).toBe(200);
      const row = await prisma.alert.findUnique({ where: { id: a.id } });
      expect(row).toMatchObject({ status: 'acknowledged', acknowledgedBy: ctx.users.nurseA.id, actionNote: 'Dose given late, doctor informed' });
      expect(row?.acknowledgedAt).not.toBeNull();
    });

    test('without a note a default note is stored', async () => {
      const a = await alert();
      await ack(a.id);
      expect((await prisma.alert.findUnique({ where: { id: a.id } }))?.actionNote).toBe('Acknowledged by nurse');
    });

    test('an escalated alert can still be acknowledged', async () => {
      const a = await alert({ status: 'escalated', toRoleCode: 'charge_nurse' });
      expect((await ack(a.id)).status).toBe(200);
    });

    test.each(['duty_doctor', 'primary_consultant', 'treating_doctor', 'manager_on_duty'])(
      'an alert addressed to %s cannot be acknowledged by a nurse',
      async (toRoleCode) => {
        const a = await alert({ toRoleCode, toUserId: ctx.users.dutyDoc.id });
        const res = await ack(a.id);
        expect(res.status).toBe(403);
        expect((await prisma.alert.findUnique({ where: { id: a.id } }))?.status).toBe('open');
      },
    );

    test.each(['acknowledged', 'closed'])('an %s alert cannot be acknowledged again', async (status) => {
      const a = await alert({ status });
      const res = await ack(a.id);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('ALERT_NOT_OPEN');
    });

    test('a nurse cannot acknowledge a nursing alert of a patient she has no access to', async () => {
      const a = await alert();
      const res = await ack(a.id, 'nurseB');
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NO_PATIENT_ACCESS');
    });

    test('an alert addressed to her by name can be acknowledged without patient access', async () => {
      const a = await alert({ toUserId: ctx.users.nurseB.id });
      expect((await ack(a.id, 'nurseB')).status).toBe(200);
    });

    test('an alert addressed to another nurse by name is not hers to acknowledge', async () => {
      const a = await alert({ toUserId: ctx.users.witness.id, toRoleCode: 'duty_doctor' });
      expect((await ack(a.id, 'nurseA')).status).toBe(403);
    });

    test('the charge nurse can acknowledge for a ward patient', async () => {
      const a = await alert({ toRoleCode: 'charge_nurse' });
      expect((await ack(a.id, 'charge')).status).toBe(200);
    });

    test.each([['00000000-0000-0000-0000-000000000000'], ['not-an-id']])('unknown alert %s is not found', async (id) => {
      expect((await ack(id)).status).toBe(404);
    });

    test('the acknowledgement is audited with the previous status', async () => {
      const a = await alert({ status: 'escalated' });
      await ack(a.id, 'nurseA', { actionNote: 'Seen' });
      const log = await prisma.auditLog.findFirst({ where: { hospitalId: ctx.hospitalId, action: 'nurse.alert_acknowledged', entityId: a.id } });
      expect(log?.oldValues).toMatchObject({ status: 'escalated' });
      expect(log?.newValues).toMatchObject({ status: 'acknowledged', actionNote: 'Seen' });
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // SBAR escalation and the doctor's response
  // ───────────────────────────────────────────────────────────────────────────
  describe('nurse escalation', () => {
    const sbar = {
      situation: 'Patient breathless, SpO2 89% on 2 L',
      background: 'Day 2 post laparotomy',
      assessment: 'Possible atelectasis / PE',
      recommendation: 'Please review within 15 minutes',
    };
    const escalate = (body: Record<string, any>, who = 'nurseA', encounterId = ctx.encounter.id) =>
      ctx.api.post(`/encounters/${encounterId}/escalate`, who, body);
    const respond = (alertId: string, body: Record<string, any>, who = 'nurseA', encounterId = ctx.encounter.id) =>
      ctx.api.post(`/encounters/${encounterId}/escalations/${alertId}/response`, who, body);

    test('an urgent escalation goes to the rostered duty doctor with the nurse_to_doctor window', async () => {
      const before = Date.now();
      const res = await escalate({ urgency: 'urgent', sbar });
      expect(res.status).toBe(201);
      expect(res.body.alert).toMatchObject({ toRoleCode: 'duty_doctor', toUserId: ctx.users.dutyDoc.id, level: 2 });
      const due = new Date(res.body.alert.ackDueAt).getTime() - before;
      expect(due).toBeGreaterThanOrEqual(15 * 60000 - 1000);
      expect(due).toBeLessThan(15 * 60000 + 30000);
    });

    test('the consultant is notified as well', async () => {
      const res = await escalate({ urgency: 'urgent', sbar });
      const notified = await prisma.notification.findMany({ where: { hospitalId: ctx.hospitalId, type: 'ALERT_NURSE_ESCALATION' } });
      const users = notified.filter((n) => (n.data as any)?.alertId === res.body.alert.id).map((n) => n.userId).sort();
      expect(users).toEqual([ctx.users.doctor.id, ctx.users.dutyDoc.id].sort());
    });

    test('a stat escalation is level 3', async () => {
      const res = await escalate({ urgency: 'stat', sbar });
      expect(res.body.alert.level).toBe(3);
    });

    test.each([
      ['consultant', 'primary_consultant', 'doctor'],
      ['mod', 'manager_on_duty', 'mod'],
      ['duty_doctor', 'duty_doctor', 'dutyDoc'],
    ])('toRoleCode %s starts the chain at %s', async (toRoleCode, role, key) => {
      const res = await escalate({ urgency: 'urgent', sbar, toRoleCode });
      expect(res.body.alert).toMatchObject({ toRoleCode: role, toUserId: ctx.users[key].id });
    });

    test('the SBAR is documented in a signed nursing note linked to the alert', async () => {
      const res = await escalate({ urgency: 'urgent', sbar });
      const notes = await prisma.clinicalNote.findMany({ where: { encounterId: ctx.encounter.id, noteType: 'nursing_note' } });
      const note = notes.find((n) => (n.content as any)?.alertId === res.body.alert.id);
      expect(note).toMatchObject({ status: 'signed', authorId: ctx.users.nurseA.id });
      expect((note?.content as any).sbar).toEqual(sbar);
    });

    test('the alert carries the SBAR text', async () => {
      const res = await escalate({ urgency: 'urgent', sbar });
      expect(res.body.alert.message).toContain(`S: ${sbar.situation}`);
      expect(res.body.alert.message).toContain(`R: ${sbar.recommendation}`);
    });

    test('the window comes from hospital escalation settings', async () => {
      await prisma.hospitalSetting.upsert({
        where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'escalation' } },
        update: { value: { nurse_to_doctor: 5 } as any },
        create: { hospitalId: ctx.hospitalId, section: 'escalation', value: { nurse_to_doctor: 5 } as any },
      });
      try {
        const before = Date.now();
        const res = await escalate({ urgency: 'urgent', sbar });
        const due = new Date(res.body.alert.ackDueAt).getTime() - before;
        expect(due).toBeGreaterThanOrEqual(5 * 60000 - 1000);
        expect(due).toBeLessThan(5 * 60000 + 30000);
      } finally {
        await prisma.hospitalSetting.delete({ where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'escalation' } } });
      }
    });

    test.each([
      [{ urgency: 'urgent', sbar: { ...sbar, situation: '' } }],
      [{ urgency: 'urgent', sbar: { ...sbar, assessment: undefined } }],
      [{ urgency: 'urgent', sbar: { ...sbar, recommendation: '' } }],
      [{ urgency: 'whenever', sbar }],
      [{ urgency: 'urgent', sbar, toRoleCode: 'nurse' }],
      [{ urgency: 'urgent' }],
    ])('rejects %j', async (body) => {
      expect((await escalate(body)).status).toBe(400);
    });

    test('a nurse without access to the patient cannot escalate', async () => {
      const res = await escalate({ urgency: 'urgent', sbar }, 'nurseB');
      expect(res.status).toBe(403);
    });

    test('the escalating nurse cannot acknowledge her own escalation (it is the doctor\'s)', async () => {
      const res = await escalate({ urgency: 'urgent', sbar });
      expect((await ack(res.body.alert.id)).status).toBe(403);
    });

    test('the doctor\'s response is recorded: escalation closed, response noted, documented', async () => {
      const esc = await escalate({ urgency: 'urgent', sbar });
      const res = await respond(esc.body.alert.id, { response: 'Start O2 4 L, CTPA ordered', actionTaken: 'O2 increased to 4 L' });
      expect(res.status).toBe(200);
      const row = await prisma.alert.findUnique({ where: { id: esc.body.alert.id } });
      expect(row).toMatchObject({ status: 'acknowledged', acknowledgedBy: ctx.users.dutyDoc.id });
      expect(row?.actionNote).toBe('Response: Start O2 4 L, CTPA ordered | Action: O2 increased to 4 L');
      const notes = await prisma.clinicalNote.findMany({ where: { encounterId: ctx.encounter.id, noteType: 'nursing_note' } });
      expect(notes.some((n) => (n.content as any)?.escalationResponse && (n.content as any).alertId === esc.body.alert.id)).toBe(true);
    });

    test('the responding doctor can be someone other than the addressee', async () => {
      const esc = await escalate({ urgency: 'urgent', sbar });
      const res = await respond(esc.body.alert.id, { response: 'Will see in 10 minutes', respondedBy: ctx.users.doctor.id });
      expect(res.body.alert.acknowledgedBy).toBe(ctx.users.doctor.id);
    });

    test('respondedBy must be a doctor', async () => {
      const esc = await escalate({ urgency: 'urgent', sbar });
      const res = await respond(esc.body.alert.id, { response: 'Noted', respondedBy: ctx.users.charge.id });
      expect(res.status).toBe(400);
      expect((await prisma.alert.findUnique({ where: { id: esc.body.alert.id } }))?.status).toBe('open');
    });

    test('a response cannot be recorded twice', async () => {
      const esc = await escalate({ urgency: 'urgent', sbar });
      await respond(esc.body.alert.id, { response: 'First response' });
      const again = await respond(esc.body.alert.id, { response: 'Second response' });
      expect(again.status).toBe(409);
    });

    test('a response time before the escalation is rejected', async () => {
      const esc = await escalate({ urgency: 'urgent', sbar });
      const res = await respond(esc.body.alert.id, { response: 'Noted', respondedAt: new Date(Date.now() - 3600000).toISOString() });
      expect(res.status).toBe(400);
    });

    test('only nurse escalations take a response, not other doctor alerts', async () => {
      const a = await alert({ alertType: 'vital_abnormal', toRoleCode: 'duty_doctor', toUserId: ctx.users.dutyDoc.id });
      const res = await respond(a.id, { response: 'Noted' });
      expect(res.status).toBe(404);
      expect((await prisma.alert.findUnique({ where: { id: a.id } }))?.status).toBe('open');
    });

    test('an escalation of another encounter is not found under this one', async () => {
      const { encounter } = await unassignedPatient();
      const esc = await escalate({ urgency: 'urgent', sbar }, 'charge', encounter.id);
      const res = await respond(esc.body.alert.id, { response: 'Noted' });
      expect(res.status).toBe(404);
    });

    test('a response needs content', async () => {
      const esc = await escalate({ urgency: 'urgent', sbar });
      expect((await respond(esc.body.alert.id, { response: '' })).status).toBe(400);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Lab / radiology results to the assigned nurse
  // ───────────────────────────────────────────────────────────────────────────
  describe('results notified to the nurse', () => {
    async function resultOrder(o: { orderType?: string; isCritical?: boolean; resultStatus?: string; encounterId?: string; patientId?: string; readyHoursAgo?: number } = {}) {
      return prisma.serviceOrder.create({
        data: {
          hospitalId: ctx.hospitalId,
          encounterId: o.encounterId ?? ctx.encounter.id,
          patientId: o.patientId ?? ctx.patient.id,
          orderNo: `ORD-R${Date.now().toString().slice(-6)}${orderSeq++}`,
          orderType: o.orderType ?? 'lab',
          serviceCode: 'K-POT',
          serviceName: 'Serum potassium',
          status: 'released',
          resultStatus: o.resultStatus ?? 'final',
          resultReadyAt: new Date(Date.now() - (o.readyHoursAgo ?? 0) * 3600000),
          isCritical: o.isCritical ?? false,
          reviewedBy: ctx.users.doctor.id,
          reviewedAt: new Date(),
        },
      });
    }
    const gating = (encounterId: string) => ctx.api.clinical.get(`/results-gating/${encounterId}`, 'doctor');

    test('a ready result alerts the assigned nurse (level 1)', async () => {
      const order = await resultOrder();
      const a = await notifyResultToNurse(ctx.hospitalId, order.id);
      expect(a).toMatchObject({ alertType: 'result_ready', level: 1, toRoleCode: 'assigned_nurse', toUserId: ctx.users.nurseA.id });
      expect(find(await alerts(), a!.id)).toMatchObject({ canAcknowledge: true });
    });

    test('the nurse is notified', async () => {
      const order = await resultOrder();
      const a = await notifyResultToNurse(ctx.hospitalId, order.id);
      const n = await prisma.notification.findFirst({ where: { userId: ctx.users.nurseA.id, type: 'ALERT_RESULT_READY' } });
      expect(n).not.toBeNull();
      expect((await prisma.notification.findMany({ where: { userId: ctx.users.nurseA.id } })).some((x) => (x.data as any)?.alertId === a!.id)).toBe(true);
    });

    test('a critical result raises a level-3 alert with the critical lab window', async () => {
      const order = await resultOrder({ isCritical: true });
      const before = Date.now();
      const a = await notifyResultToNurse(ctx.hospitalId, order.id);
      expect(a).toMatchObject({ alertType: 'critical_result_nurse', level: 3 });
      expect(a!.message).toContain('CRITICAL Lab result');
      const due = a!.ackDueAt!.getTime() - before;
      expect(due).toBeGreaterThanOrEqual(15 * 60000 - 1000);
      expect(due).toBeLessThan(15 * 60000 + 30000);
    });

    test('a radiology result uses the radiology window', async () => {
      const order = await resultOrder({ orderType: 'radiology', isCritical: true });
      const a = await notifyResultToNurse(ctx.hospitalId, order.id);
      expect((a!.escalations as any[])[0].window).toBe('critical_radiology');
      expect(a!.message).toContain('Radiology');
    });

    test('notifying twice returns the same alert', async () => {
      const order = await resultOrder();
      const first = await notifyResultToNurse(ctx.hospitalId, order.id);
      const second = await notifyResultToNurse(ctx.hospitalId, order.id);
      expect(second!.id).toBe(first!.id);
      expect(await prisma.alert.count({ where: { sourceId: order.id } })).toBe(1);
    });

    test.each([
      [{ resultStatus: 'none' }],
      [{ orderType: 'procedure' }],
      [{ orderType: 'nursing_task' }],
    ])('no alert for %j', async (o) => {
      const order = await resultOrder(o);
      expect(await notifyResultToNurse(ctx.hospitalId, order.id)).toBeNull();
      expect(await prisma.alert.count({ where: { sourceId: order.id } })).toBe(0);
    });

    test('no assigned nurse: the alert starts at the charge nurse', async () => {
      const { encounter, patient } = await unassignedPatient();
      const order = await resultOrder({ encounterId: encounter.id, patientId: patient.id });
      const a = await notifyResultToNurse(ctx.hospitalId, order.id);
      expect(a).toMatchObject({ toRoleCode: 'charge_nurse', toUserId: ctx.users.charge.id });
    });

    test('a critical result blocks discharge until both doctor and nurse have acknowledged', async () => {
      const bed = await ctx.makeBed();
      const { encounter, patient } = await ctx.makeEncounter({ bedId: bed.id });
      await ctx.assign('nurseA', [bed.id]);
      const order = await resultOrder({ isCritical: true, encounterId: encounter.id, patientId: patient.id });
      const a = await notifyResultToNurse(ctx.hospitalId, order.id);

      const g1 = await gating(encounter.id);
      expect(g1.status).toBe(200);
      expect(g1.body.data.canDischarge).toBe(false);
      expect(g1.body.data.unacknowledgedCritical).toHaveLength(1);
      expect(g1.body.data.nurseUnacknowledgedCritical).toEqual([expect.objectContaining({ alertId: a!.id, orderId: order.id })]);

      // Doctor acknowledges the critical value: still blocked by the nurse's acknowledgement
      await prisma.serviceOrder.update({ where: { id: order.id }, data: { criticalAckBy: ctx.users.doctor.id, criticalAckAt: new Date() } });
      const g2 = await gating(encounter.id);
      expect(g2.body.data.canDischarge).toBe(false);
      expect(g2.body.data.reasons.join(' ')).toContain('acknowledged by the nurse');

      expect((await ack(a!.id, 'nurseA', { actionNote: 'Doctor informed, repeat sample sent' })).status).toBe(200);
      const g3 = await gating(encounter.id);
      expect(g3.body.data.canDischarge).toBe(true);
      expect(g3.body.data.nurseUnacknowledgedCritical).toEqual([]);
    });

    test('a non-critical result does not block discharge', async () => {
      const bed = await ctx.makeBed();
      const { encounter, patient } = await ctx.makeEncounter({ bedId: bed.id });
      await ctx.assign('nurseA', [bed.id]);
      const order = await resultOrder({ encounterId: encounter.id, patientId: patient.id });
      await notifyResultToNurse(ctx.hospitalId, order.id);
      expect((await gating(encounter.id)).body.data.canDischarge).toBe(true);
    });

    test('the sweep notifies every new result once', async () => {
      const bed = await ctx.makeBed();
      const { encounter, patient } = await ctx.makeEncounter({ bedId: bed.id });
      await ctx.assign('nurseA', [bed.id]);
      const o1 = await resultOrder({ encounterId: encounter.id, patientId: patient.id });
      const o2 = await resultOrder({ encounterId: encounter.id, patientId: patient.id, isCritical: true });
      const old = await resultOrder({ encounterId: encounter.id, patientId: patient.id, readyHoursAgo: 48 });
      const since = new Date(Date.now() - 3600000);
      const created = await notifyPendingResultsToNurses(ctx.hospitalId, since);
      expect(created).toBeGreaterThanOrEqual(2);
      expect(await prisma.alert.count({ where: { sourceId: { in: [o1.id, o2.id] } } })).toBe(2);
      expect(await prisma.alert.count({ where: { sourceId: old.id } })).toBe(0);
      expect(await notifyPendingResultsToNurses(ctx.hospitalId, since)).toBe(0);
    });
  });
});
