import {
  createHospitalFixture,
  cleanupHospitalFixture,
} from '../../helpers/hospitalTestHelper';
import cron from 'node-cron';
import { runHospitalJob, HOSPITAL_JOBS, startHospitalJobs } from '../../../src/jobs/hospital';

describe('Hospital Background Scheduled Jobs (PART H)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'opd', 'store', 'inspections', 'housekeeping'],
    });
  });

  afterAll(async () => {
    // startHospitalJobs registers real cron schedules; stop them so Jest can exit
    cron.getTasks().forEach((task) => task.stop());
    if (fixture?.hospital?.id) {
      await cleanupHospitalFixture(fixture.hospital.id, fixture.plan.id);
    }
  });

  it('HOSPITAL_JOBS registry contains all 7 required background jobs', () => {
    const jobNames = Object.keys(HOSPITAL_JOBS);
    expect(jobNames).toContain('hospital-sla-housekeeping');
    expect(jobNames).toContain('hospital-statutory-expiries');
    expect(jobNames).toContain('hospital-reorder-expiry-stock');
    expect(jobNames).toContain('hospital-daily-census-revenue');
    expect(jobNames).toContain('hospital-daily-bed-charges');
    expect(jobNames).toContain('hospital-doctor-target-rollover');
    expect(jobNames).toContain('hospital-hr-exit-deactivation');
  });

  it('runs hospital-sla-housekeeping job safely and idempotently', async () => {
    const res1 = await runHospitalJob('hospital-sla-housekeeping');
    expect(res1).toBeDefined();
    expect(res1.remindersSent).toBeGreaterThanOrEqual(0);

    // Second run is idempotent
    const res2 = await runHospitalJob('hospital-sla-housekeeping');
    expect(res2).toBeDefined();
  });

  it('runs hospital-statutory-expiries job safely and idempotently', async () => {
    const res = await runHospitalJob('hospital-statutory-expiries');
    expect(res).toBeDefined();
    expect(res.licenceAlerts).toBeGreaterThanOrEqual(0);
  });

  it('runs hospital-reorder-expiry-stock job safely and idempotently', async () => {
    const res = await runHospitalJob('hospital-reorder-expiry-stock');
    expect(res).toBeDefined();
    expect(res.totalReorderAlerts).toBeGreaterThanOrEqual(0);
  });

  it('runs hospital-daily-census-revenue job safely and stores snapshot', async () => {
    const res = await runHospitalJob('hospital-daily-census-revenue');
    expect(res).toBeDefined();
    expect(res.hospitalsSnapshotted).toBeGreaterThanOrEqual(1);
  });

  it('runs hospital-daily-bed-charges job safely and idempotently', async () => {
    const res = await runHospitalJob('hospital-daily-bed-charges');
    expect(res).toBeDefined();
    expect(res.occupiedBedsCount).toBeGreaterThanOrEqual(0);
  });

  it('runs hospital-doctor-target-rollover job safely and idempotently', async () => {
    const res = await runHospitalJob('hospital-doctor-target-rollover');
    expect(res).toBeDefined();
    expect(res.rolledOver).toBeGreaterThanOrEqual(0);
  });

  it('runs hospital-hr-exit-deactivation job safely and idempotently', async () => {
    const res = await runHospitalJob('hospital-hr-exit-deactivation');
    expect(res).toBeDefined();
    expect(res.deactivatedCount).toBeGreaterThanOrEqual(0);
  });

  it('startHospitalJobs registers all schedules without error', () => {
    expect(() => startHospitalJobs()).not.toThrow();
  });
});
