// Shared escalation service (clinical/escalation): chain resolution from duty roster, assignments and care team,
// ack windows from hospital_settings 'escalation', and the overdue-escalation job.
jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));

import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture } from '../../helpers/nurseHttpFixture';
import {
  createEscalatingAlert,
  escalateOverdueAlerts,
  resolveEscalationRecipient,
  getEscalationSettings,
} from '../../../src/modules/hospital/clinical/escalation/escalation.service';

describe('Escalation service', () => {
  let ctx: NurseFixture;

  beforeAll(async () => {
    ctx = await createNurseHttpFixture();
    await ctx.makeUser('dutyDoc', 'doctor', 'duty_doctor');
    await ctx.makeUser('mod', 'doctor', 'mod');
    await ctx.roster('dutyDoc', 'duty_doctor', []);
    await ctx.roster('mod', 'mod', []);
  });
  afterAll(async () => ctx.cleanup());

  const enc = () => ({ ...ctx.encounter, careTeam: [] });

  test('default settings: chain ends at manager_on_duty, abnormal vitals window 10 min', async () => {
    const s = await getEscalationSettings(ctx.hospitalId);
    expect(s.chain[0]).toBe('assigned_nurse');
    expect(s.chain[s.chain.length - 1]).toBe('manager_on_duty');
    expect(s.windows.abnormal_vitals).toBe(10);
  });

  test.each([
    ['assigned_nurse', 'nurseA'],
    ['charge_nurse', 'charge'],
    ['duty_doctor', 'dutyDoc'],
    ['primary_consultant', 'doctor'],
    ['manager_on_duty', 'mod'],
  ])('role %s resolves to the on-duty %s', async (role, key) => {
    const id = await resolveEscalationRecipient(ctx.hospitalId, role as any, enc());
    expect(id).toBe(ctx.users[key].id);
  });

  test('care-team primary consultant wins over the admitting doctor', async () => {
    await ctx.makeUser('consultant2', 'doctor', 'primary_consultant');
    const id = await resolveEscalationRecipient(ctx.hospitalId, 'primary_consultant', {
      ...enc(),
      careTeam: [{ user_id: ctx.users.consultant2.id, care_role: 'primary_consultant', from: new Date().toISOString() }],
    });
    expect(id).toBe(ctx.users.consultant2.id);
  });

  test('an ended care-team membership is ignored', async () => {
    const id = await resolveEscalationRecipient(ctx.hospitalId, 'primary_consultant', {
      ...enc(),
      careTeam: [{ user_id: ctx.users.consultant2.id, care_role: 'primary_consultant', to: new Date().toISOString() }],
    });
    expect(id).toBe(ctx.users.doctor.id);
  });

  test('a roster that has ended does not resolve', async () => {
    await ctx.makeUser('pastDoc', 'doctor');
    await ctx.roster('pastDoc', 'duty_doctor', [], { fromH: -10, toH: -2 });
    const id = await resolveEscalationRecipient(ctx.hospitalId, 'duty_doctor', enc());
    expect(id).toBe(ctx.users.dutyDoc.id);
  });

  test('alert starts at duty_doctor, deadline from the window, consultant notified too', async () => {
    const alert = await createEscalatingAlert(ctx.hospitalId, {
      encounterId: ctx.encounter.id,
      alertType: 'vital_abnormal',
      level: 2,
      message: 'SpO2 88%',
      window: 'abnormal_vitals',
      startRole: 'duty_doctor',
      alsoNotify: ['primary_consultant'],
    });
    expect(alert.toUserId).toBe(ctx.users.dutyDoc.id);
    expect(alert.toRoleCode).toBe('duty_doctor');
    const minutes = (alert.ackDueAt!.getTime() - alert.createdAt.getTime()) / 60000;
    expect(Math.round(minutes)).toBe(10);
    const notified = await prisma.notification.findMany({ where: { hospitalId: ctx.hospitalId, data: { path: ['alertId'], equals: alert.id } } });
    expect(new Set(notified.map((n) => n.userId))).toEqual(new Set([ctx.users.dutyDoc.id, ctx.users.doctor.id]));
  });

  test('roles nobody holds are skipped and recorded', async () => {
    const { encounter } = await ctx.makeEncounter({ bedId: ctx.beds[1].id }); // no nurse assigned to bed 1
    const alert = await createEscalatingAlert(ctx.hospitalId, {
      encounterId: encounter.id,
      alertType: 'dose_overdue',
      level: 1,
      message: 'Dose overdue',
      window: 'dose_overdue',
    });
    expect(alert.toRoleCode).toBe('charge_nurse');
    expect((alert.escalations as any[])[0].skipped).toEqual(['assigned_nurse']);
  });

  test('dedupe returns the existing open alert for the same source', async () => {
    const input = {
      encounterId: ctx.encounter.id,
      alertType: 'dose_overdue',
      level: 1 as const,
      message: 'x',
      window: 'dose_overdue' as const,
      sourceType: 'medication_administration',
      sourceId: 'dedupe-1',
      dedupe: true,
    };
    const a = await createEscalatingAlert(ctx.hospitalId, input);
    const b = await createEscalatingAlert(ctx.hospitalId, input);
    expect(b.id).toBe(a.id);
  });

  test('overdue alert escalates to the next role, level rises, history kept', async () => {
    const alert = await createEscalatingAlert(ctx.hospitalId, {
      encounterId: ctx.encounter.id,
      alertType: 'vital_abnormal',
      level: 2,
      message: 'BP 80/50',
      window: 'abnormal_vitals',
      startRole: 'duty_doctor',
    });
    await prisma.alert.update({ where: { id: alert.id }, data: { ackDueAt: new Date(Date.now() - 60000) } });

    const res = await escalateOverdueAlerts(ctx.hospitalId);
    expect(res.escalated).toBeGreaterThanOrEqual(1);
    const moved = await prisma.alert.findUniqueOrThrow({ where: { id: alert.id } });
    expect(moved.toRoleCode).toBe('primary_consultant');
    expect(moved.toUserId).toBe(ctx.users.doctor.id);
    expect(moved.level).toBe(3);
    expect(moved.status).toBe('escalated');
    expect((moved.escalations as any[]).map((e) => e.role)).toEqual(['duty_doctor', 'primary_consultant']);
  });

  test('escalation job is idempotent: an alert not yet due again does not move', async () => {
    const before = await prisma.alert.findMany({ where: { hospitalId: ctx.hospitalId, status: 'escalated' } });
    await escalateOverdueAlerts(ctx.hospitalId);
    const after = await prisma.alert.findMany({ where: { hospitalId: ctx.hospitalId, status: 'escalated' } });
    expect(after.map((a) => a.toRoleCode)).toEqual(before.map((a) => a.toRoleCode));
  });

  test('acknowledged alerts never escalate', async () => {
    const alert = await createEscalatingAlert(ctx.hospitalId, {
      encounterId: ctx.encounter.id,
      alertType: 'vital_abnormal',
      level: 2,
      message: 'Pulse 130',
      window: 'abnormal_vitals',
      startRole: 'duty_doctor',
    });
    await prisma.alert.update({
      where: { id: alert.id },
      data: { status: 'acknowledged', acknowledgedAt: new Date(), ackDueAt: new Date(Date.now() - 60000) },
    });
    await escalateOverdueAlerts(ctx.hospitalId);
    expect((await prisma.alert.findUniqueOrThrow({ where: { id: alert.id } })).toRoleCode).toBe('duty_doctor');
  });

  test('alert at the top of the chain (MOD) stays there', async () => {
    const alert = await createEscalatingAlert(ctx.hospitalId, {
      encounterId: ctx.encounter.id,
      alertType: 'code_blue',
      level: 3,
      message: 'Code blue',
      window: 'nurse_to_doctor',
      startRole: 'manager_on_duty',
    });
    await prisma.alert.update({ where: { id: alert.id }, data: { ackDueAt: new Date(Date.now() - 60000) } });
    await escalateOverdueAlerts(ctx.hospitalId);
    expect((await prisma.alert.findUniqueOrThrow({ where: { id: alert.id } })).toRoleCode).toBe('manager_on_duty');
  });

  test('a start role outside the chain is addressed directly, not the first chain role', async () => {
    await ctx.makeUser('ns', 'nurse', 'nursing_superintendent');
    const alert = await createEscalatingAlert(ctx.hospitalId, {
      encounterId: ctx.encounter.id,
      alertType: 'incident_reported',
      level: 2,
      message: 'Incident',
      window: 'nurse_to_doctor',
      startRole: 'nursing_superintendent',
    });
    expect(alert.toRoleCode).toBe('nursing_superintendent');
    expect(alert.toUserId).toBe(ctx.users.ns.id);
  });

  test('hospital chain and window settings are honoured', async () => {
    await prisma.hospitalSetting.update({
      where: { hospitalId_section: { hospitalId: ctx.hospitalId, section: 'escalation' } },
      data: { value: { chain: ['charge_nurse', 'manager_on_duty'], abnormal_vitals: 3, dose_overdue: 30, nurse_to_doctor: 15, critical_lab_value: 15, critical_radiology: 15 } },
    });
    const alert = await createEscalatingAlert(ctx.hospitalId, {
      encounterId: ctx.encounter.id,
      alertType: 'vital_abnormal',
      level: 2,
      message: 'RR 30',
      window: 'abnormal_vitals',
    });
    expect(alert.toRoleCode).toBe('charge_nurse');
    expect(Math.round((alert.ackDueAt!.getTime() - alert.createdAt.getTime()) / 60000)).toBe(3);
  });
});
