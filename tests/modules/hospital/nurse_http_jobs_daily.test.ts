jest.mock('../../../src/utils/mailer', () => jest.requireActual('../../helpers/mailerMock'));
// Nurse scheduled jobs that run hourly / daily (PART T6): downtime snapshots, dose schedule extension,
// controlled-drug registers, registration expiry, risk reassessments and the crash-cart reminder.
import fs from 'fs';
import path from 'path';
import { prisma } from '../../../src/db/prisma';
import { createNurseHttpFixture, NurseFixture, uniq } from '../../helpers/nurseHttpFixture';
import { toDateOnly, addDays } from '../../../src/utils/dates';
import {
  runNurseDowntimeSnapshots,
  runNurseMarScheduleGenerator,
  runNurseControlledDrugRegisters,
  runNurseRegistrationExpiry,
  runNurseReassessmentsDue,
  runNurseCrashCartReminder,
  downtimeDir,
  latestDowntimeSnapshot,
  DOWNTIME_SNAPSHOT_KEEP,
} from '../../../src/jobs/hospital/nurseScheduledJobs';

const DAY = 86400000;
const HOUR = 3600000;

let ctx: NurseFixture;
let hospitalId: string;

beforeAll(async () => {
  ctx = await createNurseHttpFixture();
  hospitalId = ctx.hospitalId;
}, 120000);

afterAll(async () => {
  fs.rmSync(path.dirname(downtimeDir(hospitalId, 'x')), { recursive: true, force: true });
  await ctx.cleanup();
});

describe('downtime snapshots (hourly)', () => {
  test('a ward with admitted patients gets a ward list and a 24 h MAR PDF', async () => {
    const res = await runNurseDowntimeSnapshots(new Date(), hospitalId);
    expect(res.wards).toBeGreaterThanOrEqual(1);
    const list = latestDowntimeSnapshot(hospitalId, ctx.ward.id, 'ward-list');
    const mar = latestDowntimeSnapshot(hospitalId, ctx.ward.id, 'mar');
    expect(list).not.toBeNull();
    expect(mar).not.toBeNull();
    expect(fs.readFileSync(list!).subarray(0, 4).toString()).toBe('%PDF');
    expect(fs.readFileSync(mar!).subarray(0, 4).toString()).toBe('%PDF');
  });

  test('files live under uploads/downtime/<hospital>/<ward>/', () => {
    const file = latestDowntimeSnapshot(hospitalId, ctx.ward.id, 'ward-list')!;
    expect(file).toContain(path.join('downtime', hospitalId, ctx.ward.id));
    expect(path.basename(file)).toMatch(/^\d{8}-\d{2}-ward-list\.pdf$/);
  });

  test('a second run in the same hour overwrites the snapshot instead of adding one', async () => {
    const at = new Date();
    await runNurseDowntimeSnapshots(at, hospitalId);
    const before = fs.readdirSync(downtimeDir(hospitalId, ctx.ward.id)).length;
    await runNurseDowntimeSnapshots(at, hospitalId);
    expect(fs.readdirSync(downtimeDir(hospitalId, ctx.ward.id)).length).toBe(before);
  });

  test('only the last 24 snapshots of each kind are kept', async () => {
    const dir = downtimeDir(hospitalId, ctx.ward.id);
    for (let i = 0; i < 30; i++) fs.writeFileSync(path.join(dir, `2000010${i % 9}-${String(i).padStart(2, '0')}-ward-list.pdf`), 'old');
    await runNurseDowntimeSnapshots(new Date(), hospitalId);
    const lists = fs.readdirSync(dir).filter((f) => f.endsWith('-ward-list.pdf'));
    expect(lists).toHaveLength(DOWNTIME_SNAPSHOT_KEEP);
    // The newest (just written) is kept
    expect(lists.sort()[lists.length - 1].startsWith('2000')).toBe(false);
  });

  test('a ward without admitted patients gets no snapshot', async () => {
    const { ward, room } = await ctx.makeWard('Empty');
    await ctx.makeBed('available', room.id);
    await runNurseDowntimeSnapshots(new Date(), hospitalId);
    expect(fs.existsSync(downtimeDir(hospitalId, ward.id))).toBe(false);
  });
});

describe('dose schedule extension (daily 00:30)', () => {
  test('a new TDS order gets scheduled doses up to 48 hours ahead', async () => {
    const bed = await ctx.makeBed();
    const { encounter } = await ctx.makeEncounter({ bedId: bed.id });
    await ctx.makeOrder(encounter);
    await runNurseMarScheduleGenerator(hospitalId);
    const doses = await prisma.medicationAdministration.findMany({ where: { hospitalId, encounterId: encounter.id, kind: 'scheduled' } });
    expect(doses.length).toBeGreaterThanOrEqual(5);
    const latest = Math.max(...doses.map((d) => d.dueAt!.getTime()));
    expect(latest).toBeLessThanOrEqual(Date.now() + 48 * HOUR + 60000);
  });

  test('running again creates no duplicate doses', async () => {
    const bed = await ctx.makeBed();
    const { encounter } = await ctx.makeEncounter({ bedId: bed.id });
    await ctx.makeOrder(encounter);
    await runNurseMarScheduleGenerator(hospitalId);
    const first = await prisma.medicationAdministration.count({ where: { hospitalId, encounterId: encounter.id } });
    await runNurseMarScheduleGenerator(hospitalId);
    expect(await prisma.medicationAdministration.count({ where: { hospitalId, encounterId: encounter.id } })).toBe(first);
  });
});

describe('controlled-drug registers (daily 00:30)', () => {
  async function drug() {
    return prisma.item.create({
      data: { hospitalId, itemType: 'drug', code: `MOR-${uniq()}`, name: `Morphine 10mg ${uniq()}`, category: 'narcotic', unit: 'amp', status: 'active' },
    });
  }
  const today = () => toDateOnly(new Date());

  test("yesterday's register rows are opened for today with the closing balance carried forward", async () => {
    const item = await drug();
    await prisma.controlledDrugRegister.create({
      data: { hospitalId, wardId: ctx.ward.id, itemId: item.id, shiftDate: addDays(today(), -1), shiftName: 'Night', openingBalance: 10, given: 2, closingBalance: 8, status: 'closed' },
    });
    await runNurseControlledDrugRegisters(undefined, hospitalId);
    const row = await prisma.controlledDrugRegister.findFirst({ where: { hospitalId, itemId: item.id, shiftDate: today(), shiftName: 'Night' } });
    expect(row).not.toBeNull();
    expect(Number(row!.openingBalance)).toBe(8);
    expect(row!.status).toBe('open');
  });

  test('running twice opens one row', async () => {
    const item = await drug();
    await prisma.controlledDrugRegister.create({
      data: { hospitalId, wardId: ctx.ward.id, itemId: item.id, shiftDate: addDays(today(), -1), shiftName: 'Morning', openingBalance: 5, closingBalance: 5, status: 'closed' },
    });
    await runNurseControlledDrugRegisters(undefined, hospitalId);
    await runNurseControlledDrugRegisters(undefined, hospitalId);
    expect(await prisma.controlledDrugRegister.count({ where: { hospitalId, itemId: item.id, shiftDate: today() } })).toBe(1);
  });

  test('a drug without a register yesterday gets none today', async () => {
    const item = await drug();
    await runNurseControlledDrugRegisters(undefined, hospitalId);
    expect(await prisma.controlledDrugRegister.count({ where: { hospitalId, itemId: item.id } })).toBe(0);
  });

  test("a register already opened today is left as it is", async () => {
    const item = await drug();
    await prisma.controlledDrugRegister.create({
      data: { hospitalId, wardId: ctx.ward.id, itemId: item.id, shiftDate: addDays(today(), -1), shiftName: 'Evening', openingBalance: 4, closingBalance: 4, status: 'closed' },
    });
    const existing = await prisma.controlledDrugRegister.create({
      data: { hospitalId, wardId: ctx.ward.id, itemId: item.id, shiftDate: today(), shiftName: 'Evening', openingBalance: 4, received: 3 },
    });
    await runNurseControlledDrugRegisters(undefined, hospitalId);
    const rows = await prisma.controlledDrugRegister.findMany({ where: { hospitalId, itemId: item.id, shiftDate: today() } });
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(existing.id);
    expect(Number(rows[0].received)).toBe(3);
  });
});

describe('nurse registration expiry (daily 06:00)', () => {
  beforeAll(async () => {
    await ctx.makeUser('superintendent', 'nurse', 'nursing_superintendent');
    await ctx.makeUser('hr', 'hr');
  });
  const expiryNotes = (nurseId: string) =>
    prisma.notification.findMany({ where: { hospitalId, type: 'NURSE_REGISTRATION_EXPIRY', data: { path: ['nurseUserId'], equals: nurseId } } });

  test('a registration expiring within 30 days notifies the nurse, the superintendent and HR', async () => {
    const nurse = await ctx.makeUser('expiring', 'nurse', 'staff_nurse_ward', { credentialDays: 10 });
    await runNurseRegistrationExpiry(undefined, hospitalId);
    const notes = await expiryNotes(nurse.id);
    expect(new Set(notes.map((n) => n.userId))).toEqual(new Set([nurse.id, ctx.users.superintendent.id, ctx.users.hr.id]));
    expect(notes[0].title).toBe('Nursing registration expiring');
  });

  test('running again the same day sends nothing new', async () => {
    const nurse = await ctx.makeUser('expiring2', 'nurse', 'staff_nurse_ward', { credentialDays: 5 });
    await runNurseRegistrationExpiry(undefined, hospitalId);
    await runNurseRegistrationExpiry(undefined, hospitalId);
    expect(await expiryNotes(nurse.id)).toHaveLength(3);
  });

  test('an expired registration says charting is suspended', async () => {
    const nurse = await ctx.makeUser('expired', 'nurse', 'staff_nurse_ward', { credentialDays: -3 });
    await runNurseRegistrationExpiry(undefined, hospitalId);
    const [note] = (await expiryNotes(nurse.id)).filter((n) => n.userId === nurse.id);
    expect(note.title).toBe('Nursing registration expired');
    expect(note.body).toMatch(/suspended/);
    expect((note.data as any).expired).toBe(true);
  });

  test('a registration valid for more than 30 days is not notified', async () => {
    const nurse = await ctx.makeUser('valid', 'nurse', 'staff_nurse_ward', { credentialDays: 90 });
    await runNurseRegistrationExpiry(undefined, hospitalId);
    expect(await expiryNotes(nurse.id)).toHaveLength(0);
  });

  test('inactive nurses are not notified', async () => {
    const nurse = await ctx.makeUser('inactive', 'nurse', 'staff_nurse_ward', { credentialDays: 3 });
    await prisma.user.update({ where: { id: nurse.id }, data: { status: 'inactive' } });
    await runNurseRegistrationExpiry(undefined, hospitalId);
    expect(await expiryNotes(nurse.id)).toHaveLength(0);
  });
});

describe('fall / pressure-sore reassessments (daily 06:00)', () => {
  async function admittedHoursAgo(hours: number) {
    const bed = await ctx.makeBed();
    const { encounter, patient } = await ctx.makeEncounter({ bedId: bed.id, extra: { admittedAt: new Date(Date.now() - hours * HOUR) } });
    await ctx.assign('nurseA', [bed.id]);
    return { encounter, patient };
  }
  const reassessTasks = (encounterId: string) =>
    prisma.task.findMany({ where: { hospitalId, encounterId, sourceType: { startsWith: 'reassess_' } } });

  test('a patient never assessed since admission over 24 h ago gets both reassessment tasks for the assigned nurse', async () => {
    const { encounter } = await admittedHoursAgo(30);
    await runNurseReassessmentsDue(undefined, hospitalId);
    const tasks = await reassessTasks(encounter.id);
    expect(tasks.map((t) => t.sourceType).sort()).toEqual(['reassess_fall_risk', 'reassess_pressure_sore']);
    for (const t of tasks) {
      expect(t.assignedUserId).toBe(ctx.users.nurseA.id);
      expect(t.taskType).toBe('nursing');
      expect(t.taskNo).toBeTruthy();
    }
  });

  test('running again does not add tasks while they are open', async () => {
    const { encounter } = await admittedHoursAgo(30);
    await runNurseReassessmentsDue(undefined, hospitalId);
    await runNurseReassessmentsDue(undefined, hospitalId);
    expect(await reassessTasks(encounter.id)).toHaveLength(2);
  });

  test('a recent fall-risk assessment leaves only the pressure-sore task', async () => {
    const { encounter, patient } = await admittedHoursAgo(30);
    await prisma.clinicalNote.create({
      data: {
        hospitalId, patientId: patient.id, encounterId: encounter.id, noteType: 'risk_assessment', authorId: ctx.users.nurseA.id,
        authorRole: 'nurse', status: 'signed', content: { assessmentType: 'fall_risk', riskLevel: 'low' }, appliesAt: new Date(Date.now() - 2 * HOUR),
      },
    });
    await runNurseReassessmentsDue(undefined, hospitalId);
    expect((await reassessTasks(encounter.id)).map((t) => t.sourceType)).toEqual(['reassess_pressure_sore']);
  });

  test('a patient admitted recently gets no task', async () => {
    const { encounter } = await admittedHoursAgo(3);
    await runNurseReassessmentsDue(undefined, hospitalId);
    expect(await reassessTasks(encounter.id)).toHaveLength(0);
  });

  test('the interval comes from hospital_settings clinical.reassessment_interval_hours', async () => {
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'clinical' } },
      create: { hospitalId, section: 'clinical', value: { reassessment_interval_hours: { fall_risk: 72, pressure_sore: 12 } } },
      update: { value: { reassessment_interval_hours: { fall_risk: 72, pressure_sore: 12 } } },
    });
    try {
      const { encounter } = await admittedHoursAgo(30);
      await runNurseReassessmentsDue(undefined, hospitalId);
      expect((await reassessTasks(encounter.id)).map((t) => t.sourceType)).toEqual(['reassess_pressure_sore']);
    } finally {
      await prisma.hospitalSetting.deleteMany({ where: { hospitalId, section: 'clinical' } });
    }
  });
});

describe('crash-cart reminder (daily 08:00)', () => {
  async function area(code: string, name = `Area ${uniq()}`) {
    return prisma.location.create({ data: { hospitalId, locationType: 'ward', code, name, status: 'active' } });
  }
  const reminders = (locationId: string) =>
    prisma.alert.findMany({ where: { hospitalId, alertType: 'crash_cart_inspection_due', sourceId: locationId } });

  test('a location whose code is a crash-cart code gets one reminder per day', async () => {
    const icu = await area('ICU', 'Medical ICU');
    await runNurseCrashCartReminder(undefined, hospitalId);
    await runNurseCrashCartReminder(undefined, hospitalId);
    const list = await reminders(icu.id);
    expect(list).toHaveLength(1);
    expect(list[0].toRoleCode).toBe('charge_nurse');
  });

  test('a ward whose name merely contains "ER" or "ICU" is not a crash-cart location', async () => {
    const general = await area(`GEN-${uniq()}`, 'General ward near ICU and ER');
    await runNurseCrashCartReminder(undefined, hospitalId);
    expect(await reminders(general.id)).toHaveLength(0);
  });

  test("today's CRASH_CART_DAILY inspection for the area stops the reminder", async () => {
    const er = await area('ER', 'Emergency');
    await prisma.complianceRecord.create({
      data: { hospitalId, recordType: 'inspection', recordNo: `CC-${uniq().slice(0, 8)}`, area: 'ER', title: 'Daily Crash Cart Inspection', checklistCode: 'CRASH_CART_DAILY' },
    });
    await runNurseCrashCartReminder(undefined, hospitalId);
    expect(await reminders(er.id)).toHaveLength(0);
  });

  test("yesterday's inspection does not count for today", async () => {
    const ot = await area('OT', 'Operation theatre');
    await prisma.complianceRecord.create({
      data: {
        hospitalId, recordType: 'inspection', recordNo: `CC-${uniq().slice(0, 8)}`, area: 'OT', title: 'Daily Crash Cart Inspection',
        checklistCode: 'CRASH_CART_DAILY', createdAt: new Date(Date.now() - DAY - HOUR),
      },
    });
    await runNurseCrashCartReminder(undefined, hospitalId);
    expect(await reminders(ot.id)).toHaveLength(1);
  });

  test('hospital_settings clinical.crash_cart_location_codes replaces the default codes', async () => {
    const hdu = await area('HDU', 'High dependency unit');
    const ccu = await area('CCU', 'Coronary care');
    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'clinical' } },
      create: { hospitalId, section: 'clinical', value: { crash_cart_location_codes: ['HDU'] } },
      update: { value: { crash_cart_location_codes: ['HDU'] } },
    });
    try {
      await runNurseCrashCartReminder(undefined, hospitalId);
      expect(await reminders(hdu.id)).toHaveLength(1);
      expect(await reminders(ccu.id)).toHaveLength(0);
    } finally {
      await prisma.hospitalSetting.deleteMany({ where: { hospitalId, section: 'clinical' } });
    }
  });
});
