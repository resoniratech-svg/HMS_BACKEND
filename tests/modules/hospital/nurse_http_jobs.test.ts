jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Nurse scheduled jobs that run every 5 / 15 minutes (PART T6): alerts are raised once per source, routed to the
// right person, stepped / escalated on time and closed once the cause is resolved. Jobs are called directly.
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../src/config/hospitalDefaults';
import { HOSPITAL_JOBS, runHospitalJob } from '../../../src/jobs/hospital';
import {
  runNurseOverdueDoses,
  runNurseVitalsOverdue,
  runNurseEscalationTimers,
  runNurseHandoverAckTimeout,
  runNurseManagedAlertSteps,
  runNurseShiftStartChecks,
  runNurseReservedBedsNotReceived,
  runNurseOverdueTasksChecker,
  runNurseDevicesReviewDue,
  runNurseTaskOccurrences,
} from '../../../src/jobs/hospital/nurseScheduledJobs';

const MIN = 60000;
const IST_MS = 330 * MIN;

let ctx: NurseFixture;
let hospitalId: string;

beforeAll(async () => {
  ctx = await createNurseHttpFixture();
  hospitalId = ctx.hospitalId;
  await ctx.makeUser('mod', 'hospital_admin');
  await ctx.roster('mod', 'mod', [], { fromH: -48, toH: 48 });
}, 120000);

afterAll(async () => {
  await ctx.cleanup();
});

const alertsFor = (alertType: string, sourceId: string) =>
  prisma.alert.findMany({ where: { hospitalId, alertType, sourceId } });

/** A patient on a new bed of the fixture ward, assigned to nurseA */
async function bedPatient(assignTo: string | null = 'nurseA') {
  const bed = await ctx.makeBed();
  const { patient, encounter } = await ctx.makeEncounter({ bedId: bed.id });
  if (assignTo) await ctx.assign(assignTo, [bed.id]);
  return { bed, patient, encounter };
}

async function setSection(section: string, patch: Record<string, unknown>) {
  const base = (FACTORY_HOSPITAL_DEFAULTS as any)[section] ?? {};
  await prisma.hospitalSetting.upsert({
    where: { hospitalId_section: { hospitalId, section } },
    create: { hospitalId, section, value: { ...base, ...patch } as any },
    update: { value: { ...base, ...patch } as any },
  });
}

async function clearSection(section: string) {
  await prisma.hospitalSetting.deleteMany({ where: { hospitalId, section } });
}

describe('job registry', () => {
  test('every nurse job is registered with its T6 schedule', () => {
    const expected: Record<string, string> = {
      'nurse-overdue-doses': '*/5 * * * *',
      'nurse-vitals-overdue': '*/5 * * * *',
      'nurse-escalation-timers': '*/5 * * * *',
      'nurse-handover-ack-timeout': '*/5 * * * *',
      'nurse-managed-alert-steps': '*/5 * * * *',
      'nurse-shift-start-checks': '*/5 * * * *',
      'nurse-beds-not-received': '*/15 * * * *',
      'nurse-overdue-tasks-checker': '*/15 * * * *',
      'nurse-devices-review-due': '*/15 * * * *',
      'nurse-task-occurrences': '*/15 * * * *',
      'nurse-downtime-snapshots': '0 * * * *',
      'nurse-mar-schedule-generator': '30 0 * * *',
      'nurse-controlled-drug-registers': '30 0 * * *',
      'nurse-registration-expiry': '0 6 * * *',
      'nurse-reassessments-due': '0 6 * * *',
      'nurse-crash-cart-reminder': '0 8 * * *',
    };
    for (const [name, schedule] of Object.entries(expected)) {
      expect(HOSPITAL_JOBS[name]?.schedule).toBe(schedule);
    }
  });

  test('runHospitalJob runs a nurse job by name and returns its counters', async () => {
    const res = await runHospitalJob('nurse-escalation-timers');
    expect(typeof res.escalated).toBe('number');
    expect(typeof res.hospitals).toBe('number');
  });

  test('an unknown job name is rejected', async () => {
    await expect(runHospitalJob('nurse-no-such-job')).rejects.toThrow(/Unknown hospital job/);
  });
});

describe('overdue doses (every 5 min)', () => {
  test('a dose past the overdue window alerts the assigned nurse through the escalation chain', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter);
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 60 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    const [alert] = await alertsFor('dose_overdue', dose.id);
    expect(alert).toBeDefined();
    expect(alert.toUserId).toBe(ctx.users.nurseA.id);
    expect(alert.toRoleCode).toBe('assigned_nurse');
    expect(alert.sourceType).toBe('medication_administration');
    // ack window = escalation.dose_overdue (30 min)
    const window = alert.ackDueAt!.getTime() - alert.createdAt.getTime();
    expect(Math.abs(window - 30 * MIN)).toBeLessThan(5000);
  });

  test('running twice raises one alert and leaves the dose row due', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter);
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 45 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    await runNurseOverdueDoses(undefined, hospitalId);
    expect(await alertsFor('dose_overdue', dose.id)).toHaveLength(1);
    const row = await prisma.medicationAdministration.findUniqueOrThrow({ where: { id: dose.id } });
    expect(row.status).toBe('due');
  });

  test('the assigned nurse is notified', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter, { name: `Ceftriaxone ${uniq()}` });
    await ctx.makeDue(encounter, order.id, new Date(Date.now() - 50 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    const note = await prisma.notification.findFirst({
      where: { hospitalId, userId: ctx.users.nurseA.id, type: 'ALERT_DOSE_OVERDUE', body: { contains: order.name } },
    });
    expect(note).not.toBeNull();
  });

  test('a dose inside the overdue window is not alerted', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter);
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 10 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    expect(await alertsFor('dose_overdue', dose.id)).toHaveLength(0);
  });

  test('the overdue window comes from hospital_settings escalation.dose_overdue', async () => {
    await setSection('escalation', { dose_overdue: 120 });
    try {
      const { encounter } = await bedPatient();
      const order = await ctx.makeOrder(encounter);
      const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 60 * MIN));
      await runNurseOverdueDoses(undefined, hospitalId);
      expect(await alertsFor('dose_overdue', dose.id)).toHaveLength(0);
    } finally {
      await clearSection('escalation');
    }
  });

  test('doses of a discontinued order are not alerted', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter, { status: 'stopped' });
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 90 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    expect(await alertsFor('dose_overdue', dose.id)).toHaveLength(0);
  });

  test('PRN rows are not scheduled doses and are not alerted', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter, { orderKind: 'prn' });
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 90 * MIN), { kind: 'prn' });
    await runNurseOverdueDoses(undefined, hospitalId);
    expect(await alertsFor('dose_overdue', dose.id)).toHaveLength(0);
  });

  test('an acknowledged alert is not raised again while the dose stays due', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter);
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 60 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    await prisma.alert.updateMany({
      where: { hospitalId, alertType: 'dose_overdue', sourceId: dose.id },
      data: { status: 'acknowledged', acknowledgedAt: new Date() },
    });
    await runNurseOverdueDoses(undefined, hospitalId);
    expect(await alertsFor('dose_overdue', dose.id)).toHaveLength(1);
  });

  test('when the window passes unacknowledged the escalation timer moves the alert to the charge nurse', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter);
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 60 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    await runNurseEscalationTimers(new Date(Date.now() + 31 * MIN), hospitalId);
    const [alert] = await alertsFor('dose_overdue', dose.id);
    expect(alert.toRoleCode).toBe('charge_nurse');
    expect(alert.toUserId).toBe(ctx.users.charge.id);
    expect(alert.status).toBe('escalated');
  });

  test('the escalation timer leaves alerts whose window has not passed', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter);
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 60 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    await runNurseEscalationTimers(new Date(Date.now() + 5 * MIN), hospitalId);
    const [alert] = await alertsFor('dose_overdue', dose.id);
    expect(alert.toRoleCode).toBe('assigned_nurse');
    expect(alert.status).toBe('open');
  });

  test('the alert closes once the dose is charted', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter);
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 60 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    await prisma.medicationAdministration.update({ where: { id: dose.id }, data: { status: 'late', givenAt: new Date() } });
    await runNurseManagedAlertSteps(undefined, hospitalId);
    const [alert] = await alertsFor('dose_overdue', dose.id);
    expect(alert.status).toBe('closed');
  });

  test('a patient with no assigned nurse is alerted to the charge nurse', async () => {
    const { encounter } = await bedPatient(null);
    const order = await ctx.makeOrder(encounter);
    const dose = await ctx.makeDue(encounter, order.id, new Date(Date.now() - 60 * MIN));
    await runNurseOverdueDoses(undefined, hospitalId);
    const [alert] = await alertsFor('dose_overdue', dose.id);
    expect(alert.toRoleCode).toBe('charge_nurse');
    expect(alert.toUserId).toBe(ctx.users.charge.id);
  });

  test('the job is audited as the system', async () => {
    const { encounter } = await bedPatient();
    const order = await ctx.makeOrder(encounter);
    await ctx.makeDue(encounter, order.id, new Date(Date.now() - 60 * MIN));
    const since = new Date();
    await runNurseOverdueDoses(undefined, hospitalId);
    const log = await prisma.auditLog.findFirst({ where: { action: 'nurse.job.overdue_doses', createdAt: { gte: since } } });
    expect(log).not.toBeNull();
    expect(log!.userId).toBeNull();
    expect(log!.userRole).toBe('system');
    expect(log!.module).toBe('nurse');
  });
});

describe('vitals overdue (every 5 min)', () => {
  test('an admitted patient with no vitals past the interval alerts the assigned nurse once', async () => {
    const { encounter } = await bedPatient();
    const at = new Date(Date.now() + 6 * 3600000);
    await runNurseVitalsOverdue(at, hospitalId);
    await runNurseVitalsOverdue(at, hospitalId);
    const alerts = await prisma.alert.findMany({ where: { hospitalId, alertType: 'vitals_overdue', encounterId: encounter.id } });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].toUserId).toBe(ctx.users.nurseA.id);
    expect(alerts[0].ackDueAt).toBeNull();
  });

  test('a patient whose vitals are recent is not alerted', async () => {
    const { encounter, patient } = await bedPatient();
    await prisma.observation.create({
      data: {
        hospitalId, patientId: patient.id, encounterId: encounter.id, obsType: 'pulse', valueNum: 80,
        recordedAt: new Date(), recordedBy: ctx.users.nurseA.id, recordedRole: 'nurse',
      },
    });
    await runNurseVitalsOverdue(new Date(Date.now() + 30 * MIN), hospitalId);
    expect(await prisma.alert.count({ where: { hospitalId, alertType: 'vitals_overdue', encounterId: encounter.id } })).toBe(0);
  });

  test('recording vitals closes the overdue alert', async () => {
    const { encounter, patient } = await bedPatient();
    const at = new Date(Date.now() + 6 * 3600000);
    await runNurseVitalsOverdue(at, hospitalId);
    await prisma.observation.create({
      data: {
        hospitalId, patientId: patient.id, encounterId: encounter.id, obsType: 'pulse', valueNum: 82,
        recordedAt: new Date(), recordedBy: ctx.users.nurseA.id, recordedRole: 'nurse',
      },
    });
    await runNurseManagedAlertSteps(at, hospitalId);
    const alert = await prisma.alert.findFirst({ where: { hospitalId, alertType: 'vitals_overdue', encounterId: encounter.id } });
    expect(alert?.status).toBe('closed');
  });
});

describe('handover acknowledgement timeout (every 5 min)', () => {
  async function pendingHandover(ackDueMinutes: number) {
    return prisma.handover.create({
      data: {
        hospitalId, scope: 'nurse_shift', fromUserId: ctx.users.nurseA.id, toUserId: ctx.users.nurseB.id,
        wardIds: [ctx.ward.id], shiftName: 'Morning', content: { patients: [] },
        ackDueAt: new Date(Date.now() + ackDueMinutes * MIN), status: 'pending',
      },
    });
  }

  test('an unacknowledged handover past its deadline alerts the charge nurse once', async () => {
    const h = await pendingHandover(-5);
    await runNurseHandoverAckTimeout(undefined, hospitalId);
    await runNurseHandoverAckTimeout(undefined, hospitalId);
    const alerts = await alertsFor('handover_ack_overdue', h.id);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].toUserId).toBe(ctx.users.charge.id);
    expect(alerts[0].toRoleCode).toBe('charge_nurse');
  });

  test('a handover still inside its acknowledgement time is not alerted', async () => {
    const h = await pendingHandover(10);
    await runNurseHandoverAckTimeout(undefined, hospitalId);
    expect(await alertsFor('handover_ack_overdue', h.id)).toHaveLength(0);
  });

  test('still unacknowledged after the timeout, the alert moves to the manager on duty', async () => {
    const h = await pendingHandover(-5);
    await runNurseHandoverAckTimeout(undefined, hospitalId);
    await runNurseManagedAlertSteps(new Date(Date.now() + 5 * MIN), hospitalId);
    expect((await alertsFor('handover_ack_overdue', h.id))[0].toRoleCode).toBe('charge_nurse');
    await runNurseManagedAlertSteps(new Date(Date.now() + 16 * MIN), hospitalId);
    const [alert] = await alertsFor('handover_ack_overdue', h.id);
    expect(alert.toRoleCode).toBe('manager_on_duty');
    expect(alert.toUserId).toBe(ctx.users.mod.id);
    expect(alert.status).toBe('escalated');
    expect(alert.level).toBe(3);
  });

  test('the MOD step happens once', async () => {
    const h = await pendingHandover(-5);
    await runNurseHandoverAckTimeout(undefined, hospitalId);
    await runNurseManagedAlertSteps(new Date(Date.now() + 16 * MIN), hospitalId);
    await runNurseManagedAlertSteps(new Date(Date.now() + 40 * MIN), hospitalId);
    const [alert] = await alertsFor('handover_ack_overdue', h.id);
    expect((alert.escalations as any[]).length).toBe(2);
  });

  test('acknowledging the handover closes the alert', async () => {
    const h = await pendingHandover(-5);
    await runNurseHandoverAckTimeout(undefined, hospitalId);
    await prisma.handover.update({ where: { id: h.id }, data: { status: 'acknowledged', acknowledgedAt: new Date(), acknowledgedBy: ctx.users.nurseB.id } });
    await runNurseManagedAlertSteps(undefined, hospitalId);
    expect((await alertsFor('handover_ack_overdue', h.id))[0].status).toBe('closed');
  });

  test('handovers of other portals are ignored', async () => {
    const h = await prisma.handover.create({
      data: {
        hospitalId, scope: 'doctor_shift', fromUserId: ctx.users.doctor.id, content: {},
        ackDueAt: new Date(Date.now() - 30 * MIN), status: 'pending',
      },
    });
    await runNurseHandoverAckTimeout(undefined, hospitalId);
    expect(await alertsFor('handover_ack_overdue', h.id)).toHaveLength(0);
  });
});

describe('reserved beds not received (every 15 min)', () => {
  async function reservation(minutesAgo: number) {
    const bed = await ctx.makeBed('reserved');
    const { encounter } = await ctx.makeEncounter();
    return prisma.encounterLocation.create({
      data: { hospitalId, encounterId: encounter.id, bedId: bed.id, status: 'reserved', reservedAt: new Date(Date.now() - minutesAgo * MIN) },
    });
  }

  test('a bed reserved for longer than the limit alerts the ward charge nurse once', async () => {
    const loc = await reservation(90);
    await runNurseReservedBedsNotReceived(undefined, hospitalId);
    await runNurseReservedBedsNotReceived(undefined, hospitalId);
    const alerts = await alertsFor('bed_not_received', loc.id);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].toUserId).toBe(ctx.users.charge.id);
  });

  test('a recent reservation is not alerted', async () => {
    const loc = await reservation(10);
    await runNurseReservedBedsNotReceived(undefined, hospitalId);
    expect(await alertsFor('bed_not_received', loc.id)).toHaveLength(0);
  });

  test('the limit comes from hospital_settings clinical.bed_receive_within_minutes', async () => {
    await setSection('clinical', { bed_receive_within_minutes: 180 });
    try {
      const loc = await reservation(90);
      await runNurseReservedBedsNotReceived(undefined, hospitalId);
      expect(await alertsFor('bed_not_received', loc.id)).toHaveLength(0);
    } finally {
      await clearSection('clinical');
    }
  });

  test('receiving the patient closes the alert', async () => {
    const loc = await reservation(90);
    await runNurseReservedBedsNotReceived(undefined, hospitalId);
    await prisma.encounterLocation.update({ where: { id: loc.id }, data: { status: 'occupied', occupiedAt: new Date() } });
    await runNurseManagedAlertSteps(undefined, hospitalId);
    expect((await alertsFor('bed_not_received', loc.id))[0].status).toBe('closed');
  });
});

describe('overdue nursing tasks (every 15 min)', () => {
  async function task(o: Record<string, any> = {}) {
    const { encounter, patient } = await bedPatient();
    return prisma.task.create({
      data: {
        hospitalId, taskNo: `TSK-${uniq()}`, taskType: 'nursing', title: `Dressing change ${uniq()}`,
        patientId: patient.id, encounterId: encounter.id, status: 'pending', priority: 'normal',
        dueAt: new Date(Date.now() - 40 * MIN), ...o,
      },
    });
  }

  test('an overdue task alerts the nurse it is assigned to', async () => {
    const t = await task({ assignedUserId: ctx.users.nurseB.id });
    await runNurseOverdueTasksChecker(undefined, hospitalId);
    const [alert] = await alertsFor('task_overdue', t.id);
    expect(alert.toUserId).toBe(ctx.users.nurseB.id);
    expect(alert.level).toBe(1);
  });

  test('an unassigned overdue task alerts the bed nurse', async () => {
    const t = await task();
    await runNurseOverdueTasksChecker(undefined, hospitalId);
    expect((await alertsFor('task_overdue', t.id))[0].toUserId).toBe(ctx.users.nurseA.id);
  });

  test('the carried-over count is never changed and a re-run raises nothing new', async () => {
    const t = await task({ priority: 'urgent' });
    await runNurseOverdueTasksChecker(undefined, hospitalId);
    await runNurseOverdueTasksChecker(undefined, hospitalId);
    const row = await prisma.task.findUniqueOrThrow({ where: { id: t.id } });
    expect(row.carriedOverCount).toBe(0);
    const alerts = await alertsFor('task_overdue', t.id);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].level).toBe(2);
  });

  test('tasks not yet due and non-nursing tasks are ignored', async () => {
    const future = await task({ dueAt: new Date(Date.now() + 60 * MIN) });
    const housekeeping = await task({ taskType: 'housekeeping' });
    await runNurseOverdueTasksChecker(undefined, hospitalId);
    expect(await alertsFor('task_overdue', future.id)).toHaveLength(0);
    expect(await alertsFor('task_overdue', housekeeping.id)).toHaveLength(0);
  });

  test('completing the task closes the alert', async () => {
    const t = await task();
    await runNurseOverdueTasksChecker(undefined, hospitalId);
    await prisma.task.update({ where: { id: t.id }, data: { status: 'done' } });
    await runNurseManagedAlertSteps(undefined, hospitalId);
    expect((await alertsFor('task_overdue', t.id))[0].status).toBe('closed');
  });
});

describe('devices due for review (every 15 min)', () => {
  async function device(reviewDueAt: Date, o: Record<string, any> = {}) {
    const { encounter, patient } = await bedPatient();
    return prisma.patientDevice.create({
      data: {
        hospitalId, patientId: patient.id, encounterId: encounter.id, deviceType: 'iv_cannula', site: 'Left forearm',
        insertedAt: new Date(Date.now() - 72 * 3600000), reviewDueAt, ...o,
      },
    });
  }
  const deviceAlerts = (id: string) =>
    prisma.alert.findMany({ where: { hospitalId, alertType: 'device_review_due', sourceId: { startsWith: id } } });

  test('a line past its review date alerts the assigned nurse once', async () => {
    const d = await device(new Date(Date.now() - 30 * MIN));
    await runNurseDevicesReviewDue(undefined, hospitalId);
    await runNurseDevicesReviewDue(undefined, hospitalId);
    const alerts = await deviceAlerts(d.id);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].toUserId).toBe(ctx.users.nurseA.id);
    expect(alerts[0].message).toMatch(/iv cannula/);
  });

  test('removed devices and devices not yet due are ignored', async () => {
    const removed = await device(new Date(Date.now() - 30 * MIN), { status: 'removed', removedAt: new Date() });
    const notDue = await device(new Date(Date.now() + 3600000));
    await runNurseDevicesReviewDue(undefined, hospitalId);
    expect(await deviceAlerts(removed.id)).toHaveLength(0);
    expect(await deviceAlerts(notDue.id)).toHaveLength(0);
  });

  test('a review moves the due date: the old alert closes and the next due date alerts again', async () => {
    const d = await device(new Date(Date.now() - 30 * MIN));
    await runNurseDevicesReviewDue(undefined, hospitalId);
    await prisma.patientDevice.update({ where: { id: d.id }, data: { reviewDueAt: new Date(Date.now() - 1 * MIN) } });
    await runNurseManagedAlertSteps(undefined, hospitalId);
    await runNurseDevicesReviewDue(undefined, hospitalId);
    const alerts = await deviceAlerts(d.id);
    expect(alerts).toHaveLength(2);
    expect(alerts.filter((a) => a.status === 'closed')).toHaveLength(1);
  });
});

describe('shift start checks (every 5 min)', () => {
  // 08:10 IST today: within 30 minutes of the 08:00 shift start
  const istToday = () => {
    const ist = new Date(Date.now() + IST_MS);
    return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_MS;
  };
  const shiftStartPlus10 = () => new Date(istToday() + (8 * 60 + 10) * MIN);

  async function wardWithOccupiedBed() {
    const { ward, room } = await ctx.makeWard('Shift');
    const bed = await ctx.makeBed('available', room.id);
    await ctx.makeEncounter({ bedId: bed.id });
    return { ward, bed };
  }

  test('an occupied bed without an assigned nurse at shift start alerts the charge nurse once', async () => {
    const { ward, bed } = await wardWithOccupiedBed();
    await ctx.roster('charge', 'charge_nurse', [ward.id], { fromH: -48, toH: 48 });
    const at = shiftStartPlus10();
    await runNurseShiftStartChecks(at, hospitalId);
    await runNurseShiftStartChecks(at, hospitalId);
    const alerts = await prisma.alert.findMany({ where: { hospitalId, alertType: 'beds_unassigned', sourceId: { startsWith: ward.id } } });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].message).toContain(bed.code);
    expect(alerts[0].toUserId).toBe(ctx.users.charge.id);
  });

  test('a ward whose occupied beds are all assigned is not alerted', async () => {
    const { ward, bed } = await wardWithOccupiedBed();
    const at = shiftStartPlus10();
    await prisma.nurseAssignment.create({
      data: {
        hospitalId, wardId: ward.id, nurseUserId: ctx.users.nurseB.id, bedIds: [bed.id], shiftDate: new Date(at),
        shiftName: 'Morning', validFrom: new Date(at.getTime() - 30 * MIN), validTo: new Date(at.getTime() + 8 * 3600000),
        assignmentType: 'primary', assignedBy: ctx.users.charge.id,
      },
    });
    await runNurseShiftStartChecks(at, hospitalId);
    expect(await prisma.alert.count({ where: { hospitalId, alertType: 'beds_unassigned', sourceId: { startsWith: ward.id } } })).toBe(0);
  });

  test('outside the first 30 minutes of a shift nothing is checked', async () => {
    const { ward } = await wardWithOccupiedBed();
    await runNurseShiftStartChecks(new Date(istToday() + (11 * 60) * MIN), hospitalId);
    expect(await prisma.alert.count({ where: { hospitalId, alertType: 'beds_unassigned', sourceId: { startsWith: ward.id } } })).toBe(0);
  });

  test('without a charge nurse on duty the alert goes to the manager on duty', async () => {
    const { ward } = await wardWithOccupiedBed();
    await prisma.dutyRoster.updateMany({ where: { hospitalId, roleGroup: 'charge_nurse' }, data: { status: 'cancelled' } });
    try {
      await runNurseShiftStartChecks(shiftStartPlus10(), hospitalId);
      const [alert] = await prisma.alert.findMany({ where: { hospitalId, alertType: 'beds_unassigned', sourceId: { startsWith: ward.id } } });
      expect(alert.toRoleCode).toBe('manager_on_duty');
      expect(alert.toUserId).toBe(ctx.users.mod.id);
    } finally {
      await prisma.dutyRoster.updateMany({ where: { hospitalId, roleGroup: 'charge_nurse' }, data: { status: 'published' } });
    }
  });

  test('a nurse whose assignment ends within 30 minutes is told the handover draft is ready, once', async () => {
    await ctx.makeUser('ending', 'nurse', 'staff_nurse_ward');
    const bed = await ctx.makeBed();
    await ctx.makeEncounter({ bedId: bed.id });
    const a = await ctx.assign('ending', [bed.id], { fromH: -8, toH: 0.3 });
    await runNurseShiftStartChecks(undefined, hospitalId);
    await runNurseShiftStartChecks(undefined, hospitalId);
    const notes = await prisma.notification.findMany({ where: { hospitalId, userId: ctx.users.ending.id, type: 'HANDOVER_DRAFT_READY' } });
    expect(notes).toHaveLength(1);
    expect((notes[0].data as any).assignmentId).toBe(a.id);
  });

  test('assignments ending later are not prompted', async () => {
    await ctx.makeUser('later', 'nurse', 'staff_nurse_ward');
    const bed = await ctx.makeBed();
    await ctx.assign('later', [bed.id], { fromH: -1, toH: 4 });
    await runNurseShiftStartChecks(undefined, hospitalId);
    expect(await prisma.notification.count({ where: { hospitalId, userId: ctx.users.later.id, type: 'HANDOVER_DRAFT_READY' } })).toBe(0);
  });
});

describe('nursing task occurrences (every 15 min)', () => {
  test('the job runs the task module generator and reports the count created', async () => {
    const res = await runNurseTaskOccurrences(undefined, hospitalId);
    expect(typeof res.created).toBe('number');
    // Idempotent: a second run in the same minute creates nothing new
    expect((await runNurseTaskOccurrences(undefined, hospitalId)).created).toBe(0);
  });
});

describe('managed alert steps', () => {
  test('a single-step alert (bed not received) stays with the charge nurse', async () => {
    const bed = await ctx.makeBed('reserved');
    const { encounter } = await ctx.makeEncounter();
    const loc = await prisma.encounterLocation.create({
      data: { hospitalId, encounterId: encounter.id, bedId: bed.id, status: 'reserved', reservedAt: new Date(Date.now() - 2 * 3600000) },
    });
    await runNurseReservedBedsNotReceived(undefined, hospitalId);
    await runNurseManagedAlertSteps(new Date(Date.now() + 5 * 3600000), hospitalId);
    const [alert] = await alertsFor('bed_not_received', loc.id);
    expect(alert.toRoleCode).toBe('charge_nurse');
    expect(alert.status).toBe('open');
  });

  test('acknowledged managed alerts are not stepped', async () => {
    const h = await prisma.handover.create({
      data: {
        hospitalId, scope: 'nurse_shift', fromUserId: ctx.users.nurseA.id, wardIds: [ctx.ward.id], content: {},
        ackDueAt: new Date(Date.now() - 5 * MIN), status: 'pending',
      },
    });
    await runNurseHandoverAckTimeout(undefined, hospitalId);
    await prisma.alert.updateMany({ where: { hospitalId, sourceId: h.id }, data: { status: 'acknowledged', acknowledgedAt: new Date() } });
    await runNurseManagedAlertSteps(new Date(Date.now() + 60 * MIN), hospitalId);
    const [alert] = await alertsFor('handover_ack_overdue', h.id);
    expect(alert.toRoleCode).toBe('charge_nurse');
    expect(alert.status).toBe('acknowledged');
  });
});
