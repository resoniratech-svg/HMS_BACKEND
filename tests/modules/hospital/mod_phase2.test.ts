import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  loginHospital,
  randomMobile,
  PASSWORD,
  uniq,
} from '../../helpers/hospitalTestHelper';
import { hashPassword } from '../../../src/utils/crypto';
import { invalidateModOnDutyCache } from '../../../src/modules/hospital/core/mod-on-duty.service';
import { invalidateDashboardCache } from '../../../src/modules/hospital/mod/dashboard/dashboard.service';
import {
  createEscalatingAlert,
  escalateOverdueAlerts,
  resolveEscalationRecipient,
} from '../../../src/modules/hospital/clinical/escalation/escalation.service';

describe('Manager on Duty (MOD) Portal - Phase 2 (Dashboard & Escalations)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminUserId: string;
  let adminToken: string;
  let modUser: any;
  let modToken: string;
  let nonModUser: any;
  let nonModToken: string;
  let wardLocation: any;
  let bedLocation: any;
  let department: any;
  let deptHeadUser: any;
  let dutyDocUser: any;
  let chargeNurseUser: any;
  let consultantUser: any;
  let testPatient: any;
  let testEncounter: any;
  let activeShift: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'mod_operations'],
    });
    hospitalId = fixture.hospital.id;
    adminUserId = fixture.adminUser.id;
    const adminLogin = await loginHospital(fixture.adminUser.email);
    adminToken = adminLogin.token;

    const passwordHash = await hashPassword(PASSWORD);

    // Retrieve MOD role
    const modRole = await prisma.role.findFirst({
      where: {
        hospitalId,
        OR: [{ code: 'ROLE_MANAGER_ON_DUTY' }, { code: 'manager_on_duty' }],
      },
    });

    // 1. Create MOD Officer user
    modUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `mod-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'MOD Officer Live',
        role: 'manager_on_duty',
        subRole: 'shift_mod',
        roleId: modRole?.id ?? null,
        passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    const modLogin = await loginHospital(modUser.email);
    modToken = modLogin.token;

    await prisma.employee.create({
      data: {
        hospitalId,
        userId: modUser.id,
        employeeCode: `EMP-${uniq().slice(-6)}`,
        fullName: modUser.name,
        gender: 'female',
        joiningDate: new Date('2026-01-01'),
        mobile: modUser.mobile,
        status: 'active',
        job: { eligible_areas: ['mod', 'ward', 'icu'] },
      },
    });

    // 2. Create Non-duty user with MOD view access
    nonModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nonmod-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Non Duty Observer',
        role: 'manager_on_duty',
        subRole: 'shift_mod',
        roleId: modRole?.id ?? null,
        passwordHash,
        mustChangePassword: false,
        status: 'active',
      },
    });
    const nonModLogin = await loginHospital(nonModUser.email);
    nonModToken = nonModLogin.token;

    // 3. Create Department & Staff for Contact Directory tests
    deptHeadUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `head-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Dr. Dept Head',
        role: 'doctor',
        subRole: 'hod',
        passwordHash,
        status: 'active',
      },
    });

    department = await prisma.department.create({
      data: {
        hospitalId,
        code: `MED-${uniq().slice(-4)}`,
        name: 'Internal Medicine',
        deptType: 'clinical',
        specialityCode: 'INTERNAL_MED',
        headUserId: deptHeadUser.id,
        status: 'active',
      },
    });

    dutyDocUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doc-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Dr. Ward Resident',
        role: 'doctor',
        subRole: 'duty_doctor',
        passwordHash,
        status: 'active',
      },
    });

    chargeNurseUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nurse-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Sister Mary Incharge',
        role: 'nurse',
        subRole: 'charge_nurse',
        passwordHash,
        status: 'active',
      },
    });

    consultantUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `consultant-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Dr. OnCall Consultant',
        role: 'doctor',
        subRole: 'consultant',
        passwordHash,
        status: 'active',
      },
    });

    // 4. Create Locations: Ward and Bed
    wardLocation = await prisma.location.create({
      data: {
        hospitalId,
        code: `WARD-${uniq().slice(-4)}`,
        name: 'Medical Ward A',
        locationType: 'ward',
        status: 'active',
        attributes: { ward_type: 'ward' },
      },
    });

    bedLocation = await prisma.location.create({
      data: {
        hospitalId,
        parentId: wardLocation.id,
        code: `BED-${uniq().slice(-4)}`,
        name: 'Bed-101',
        locationType: 'bed',
        bedStatus: 'occupied',
        status: 'active',
        attributes: { ward_type: 'ward' },
      },
    });

    // 5. Create Patient & Encounter
    testPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-${uniq().slice(-6)}`,
        title: 'Mr',
        fullName: 'Emergency Inpatient Test',
        gender: 'male',
        dob: new Date('1985-05-15'),
        mobile: randomMobile(),
        status: 'active',
      },
    });

    testEncounter = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: testPatient.id,
        encounterType: 'ipd',
        encounterNo: `ENC-${uniq().slice(-6)}`,
        departmentId: department.id,
        doctorUserId: dutyDocUser.id,
        currentBedId: bedLocation.id,
        status: 'admitted',
        admittedAt: new Date(Date.now() + 5000), // Ensure admitted during/after shift start
      },
    });

    // 6. Setup Duty Roster for current window
    const now = new Date();
    const startsAt = new Date(now.getTime() - 2 * 3600 * 1000);
    const endsAt = new Date(now.getTime() + 6 * 3600 * 1000);

    // MOD Roster
    await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: modUser.id,
        roleGroup: 'mod',
        areaType: 'mod',
        dutyDate: now,
        shiftName: 'Day MOD Shift',
        startsAt,
        endsAt,
        status: 'published',
        absent: false,
      },
    });

    // Duty Doctor Roster for this ward
    await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: dutyDocUser.id,
        roleGroup: 'duty_doctor',
        areaType: 'ward',
        wardIds: [wardLocation.id],
        dutyDate: now,
        shiftName: 'Ward Duty',
        startsAt,
        endsAt,
        status: 'published',
        absent: false,
      },
    });

    // Charge Nurse Roster for this ward
    await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: chargeNurseUser.id,
        roleGroup: 'charge_nurse',
        areaType: 'ward',
        wardIds: [wardLocation.id],
        dutyDate: now,
        shiftName: 'Ward Nursing',
        startsAt,
        endsAt,
        status: 'published',
        absent: false,
      },
    });

    // On-Call Consultant Roster
    await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: consultantUser.id,
        roleGroup: 'doctor',
        areaType: 'ward',
        specialityCode: 'INTERNAL_MED',
        onCall: true,
        dutyDate: now,
        shiftName: 'Medicine On-Call',
        startsAt,
        endsAt,
        status: 'published',
        absent: false,
      },
    });

    invalidateModOnDutyCache(hospitalId);

    // Start shift for MOD user
    const startRes = await request(app)
      .post('/api/v1/hospital/mod/shift/start')
      .set('Authorization', `Bearer ${modToken}`)
      .send({ note: 'Starting Day Shift' });
    expect(startRes.status).toBe(200);
    activeShift = startRes.body.data;
  });

  afterAll(async () => {
    try {
      // Disable trigger to delete mod_log_entries referencing patients
      await prisma.$executeRawUnsafe(`ALTER TABLE mod_log_entries DISABLE TRIGGER trg_mod_log_append_only;`);
      await prisma.modLogEntry.deleteMany({ where: { hospitalId } });
      await prisma.$executeRawUnsafe(`ALTER TABLE mod_log_entries ENABLE TRIGGER trg_mod_log_append_only;`);

      await prisma.alert.deleteMany({ where: { hospitalId } });
      await prisma.modShift.deleteMany({ where: { hospitalId } });
      await prisma.dutyRoster.deleteMany({ where: { hospitalId } });
      await prisma.encounter.deleteMany({ where: { hospitalId } });
      await prisma.patient.deleteMany({ where: { hospitalId } });
      await prisma.location.deleteMany({ where: { hospitalId } });
      await prisma.department.deleteMany({ where: { hospitalId } });
      await prisma.notification.deleteMany({ where: { hospitalId } });
      await prisma.employee.deleteMany({ where: { hospitalId } });
      await prisma.user.deleteMany({
        where: {
          id: {
            in: [
              modUser.id,
              nonModUser.id,
              deptHeadUser.id,
              dutyDocUser.id,
              chargeNurseUser.id,
              consultantUser.id,
            ],
          },
        },
      });
      await cleanupHospitalFixture(hospitalId);
    } catch (err) {
      console.warn('Error in afterAll teardown:', err);
    }
  });

  describe('1. Live Dashboard & Polling Updates', () => {
    it('GET /api/v1/hospital/mod/dashboard returns all operational blocks', async () => {
      invalidateDashboardCache(hospitalId);
      const res = await request(app)
        .get('/api/v1/hospital/mod/dashboard')
        .set('Authorization', `Bearer ${modToken}`);

      if (res.status !== 200) {
        console.error('DASHBOARD 500 BODY:', res.body);
      }
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const d = res.body.data;
      // 1. Shift header
      expect(d.shift_header).toBeDefined();
      expect(d.shift_header.shift_id).toBe(activeShift.id);
      expect(d.shift_header.mod_user.id).toBe(modUser.id);
      expect(d.shift_header.is_acting).toBe(false);

      // 2. Hospital modes
      expect(d.hospital_modes).toBeDefined();

      // 3. Census & flow
      expect(d.census_flow).toBeDefined();
      expect(d.census_flow.total_in_house).toBeGreaterThanOrEqual(1);
      expect(d.census_flow.admissions_this_shift).toBeGreaterThanOrEqual(1);
      expect(d.census_flow.emergency).toBeDefined();
      expect(d.census_flow.ot).toBeDefined();

      // 4. Bed status
      expect(d.bed_status).toBeDefined();
      expect(d.bed_status.occupied).toBeGreaterThanOrEqual(1);

      // 5. Escalations
      expect(d.escalations).toBeDefined();
      expect(typeof d.escalations.open_count).toBe('number');

      // 6. Discharges stuck
      expect(d.discharges_stuck).toBeDefined();

      // 7. Staffing out of hours
      expect(d.staffing_out_of_hours).toBeDefined();

      // 8. Pending approvals
      expect(d.pending_approvals).toBeDefined();

      // 9. Complaints and incidents
      expect(d.complaints_and_incidents).toBeDefined();

      // 10. Special patients
      expect(d.special_patients).toBeDefined();

      // 11. Operations downtime
      expect(d.operations_downtime).toBeDefined();

      // 12. Threshold indicators & links
      expect(d.threshold_indicators).toBeDefined();
      expect(['green', 'amber', 'red']).toContain(d.threshold_indicators.status);
      expect(d.links).toBeDefined();
      expect(d.links.escalations).toBe('/api/v1/hospital/mod/escalations');
    });

    it('GET /api/v1/hospital/mod/dashboard serves cached data within TTL', async () => {
      const res1 = await request(app)
        .get('/api/v1/hospital/mod/dashboard')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res1.status).toBe(200);

      const res2 = await request(app)
        .get('/api/v1/hospital/mod/dashboard')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res2.status).toBe(200);
      expect(res2.body.data.shift_header.shift_id).toBe(res1.body.data.shift_header.shift_id);
    });

    it('GET /api/v1/hospital/mod/updates returns polling delta', async () => {
      const since = new Date(Date.now() - 60 * 1000).toISOString();
      const res = await request(app)
        .get(`/api/v1/hospital/mod/updates?since=${since}`)
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('new_escalations');
      expect(res.body.data).toHaveProperty('new_approvals');
      expect(res.body.data).toHaveProperty('new_complaints');
      expect(res.body.data).toHaveProperty('new_incidents');
      expect(res.body.data).toHaveProperty('hospital_mode_changed');
      expect(res.body.data).toHaveProperty('red_threshold_breaches');
      expect(res.body.data).toHaveProperty('last_log_sequence');
    });
  });

  describe('2. Shared Alerts Escalation Integration', () => {
    let createdAlertId: string;

    it('createEscalatingAlert with manager_on_duty resolves active MOD on duty and stamps shift info', async () => {
      const alert = await createEscalatingAlert(hospitalId, {
        encounterId: testEncounter.id,
        patientId: testPatient.id,
        alertType: 'critical_lab_value',
        level: 3,
        message: 'Critical Potassium 6.8 mmol/L - immediate attention needed',
        window: 'critical_lab_value',
        startRole: 'manager_on_duty',
      });

      expect(alert).toBeDefined();
      expect(alert.toUserId).toBe(modUser.id);
      expect(alert.toRoleCode).toBe('manager_on_duty');
      expect(alert.modLevelAt).toBeDefined();
      expect(alert.modShiftId).toBe(activeShift.id);
      createdAlertId = alert.id;
    });

    it('fallback chain resolves to hospital_settings.mod.fallback_users when no MOD is on duty', async () => {
      // Configure fallback users in hospital settings
      await prisma.hospitalSetting.upsert({
        where: { hospitalId_section: { hospitalId, section: 'mod' } },
        create: {
          hospitalId,
          section: 'mod',
          value: {
            fallback_users: [adminUserId],
          },
        },
        update: {
          value: {
            fallback_users: [adminUserId],
          },
        },
      });

      invalidateModOnDutyCache(hospitalId);
      // Query recipient at a future time when no one is rostered
      const futureTime = new Date(Date.now() + 30 * 24 * 3600 * 1000);
      const recipient = await resolveEscalationRecipient(
        hospitalId,
        'manager_on_duty',
        testEncounter,
        futureTime,
      );

      expect(recipient).toBe(adminUserId);
      invalidateModOnDutyCache(hospitalId);
    });

    it('escalateOverdueAlerts promotes overdue alert to manager_on_duty with modLevelAt and sound urgent', async () => {
      // Create an alert targeted at charge nurse with ackDueAt in the past
      const pastTime = new Date(Date.now() - 30 * 60000);
      const overdueAlert = await prisma.alert.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          alertType: 'abnormal_vitals',
          level: 2,
          message: 'Severe hypotension systolic BP 65',
          toUserId: chargeNurseUser.id,
          toRoleCode: 'charge_nurse',
          ackDueAt: pastTime,
          escalations: [
            {
              role: 'charge_nurse',
              userId: chargeNurseUser.id,
              at: pastTime.toISOString(),
              window: 'abnormal_vitals',
            },
          ] as any,
          status: 'open',
        },
      });

      // Configure escalation chain to end at manager_on_duty
      await prisma.hospitalSetting.upsert({
        where: { hospitalId_section: { hospitalId, section: 'escalation' } },
        create: {
          hospitalId,
          section: 'escalation',
          value: {
            chain: ['charge_nurse', 'manager_on_duty'],
            windows: { abnormal_vitals: 10 },
          },
        },
        update: {
          value: {
            chain: ['charge_nurse', 'manager_on_duty'],
            windows: { abnormal_vitals: 10 },
          },
        },
      });

      const res = await escalateOverdueAlerts(hospitalId, new Date());
      expect(res.escalated).toBeGreaterThanOrEqual(1);

      const updated = await prisma.alert.findUnique({ where: { id: overdueAlert.id } });
      expect(updated?.toRoleCode).toBe('manager_on_duty');
      expect(updated?.toUserId).toBe(modUser.id);
      expect(updated?.modLevelAt).toBeDefined();
      expect(updated?.modShiftId).toBe(activeShift.id);
      expect(updated?.status).toBe('escalated');
    });

    it('escalateOverdueAlerts renotifies MOD after 15m and alerts fallback users after 30m unacknowledged', async () => {
      // Create an alert reached MOD 20 mins ago
      const reachMod16m = new Date(Date.now() - 16 * 60000);
      const modAlert16m = await prisma.alert.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          alertType: 'critical_lab_value',
          level: 3,
          message: 'Potassium 7.1 unacknowledged at MOD level',
          toUserId: modUser.id,
          toRoleCode: 'manager_on_duty',
          modLevelAt: reachMod16m,
          modShiftId: activeShift.id,
          status: 'open',
          ackDueAt: new Date(reachMod16m.getTime() + 10 * 60000),
          escalations: [
            { role: 'manager_on_duty', userId: modUser.id, at: reachMod16m.toISOString(), window: 'critical_lab_value' },
          ] as any,
        },
      });

      // Run escalation job at now (16m since reach)
      await escalateOverdueAlerts(hospitalId, new Date());

      const renotified = await prisma.alert.findUnique({ where: { id: modAlert16m.id } });
      const esc1 = (renotified?.escalations as any[]) || [];
      expect(esc1.some((e) => e.role === 'mod_renotify')).toBe(true);

      // Now simulate 35m passed since reach
      const reachMod35m = new Date(Date.now() - 35 * 60000);
      await prisma.alert.update({
        where: { id: modAlert16m.id },
        data: { modLevelAt: reachMod35m },
      });

      // Run escalation job at now (35m since reach)
      await escalateOverdueAlerts(hospitalId, new Date());

      const fallbackNotified = await prisma.alert.findUnique({ where: { id: modAlert16m.id } });
      const esc2 = (fallbackNotified?.escalations as any[]) || [];
      expect(esc2.some((e) => e.role === 'mod_fallback')).toBe(true);
    });
  });

  describe('3. Escalations Endpoints & Dynamic Contact Directory', () => {
    let testAlertId: string;

    beforeAll(async () => {
      const alert = await prisma.alert.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          alertType: 'critical_lab_value',
          level: 3,
          message: 'Critical blood culture report',
          toUserId: modUser.id,
          toRoleCode: 'manager_on_duty',
          modLevelAt: new Date(),
          modShiftId: activeShift.id,
          status: 'open',
          escalations: [
            { role: 'duty_doctor', userId: dutyDocUser.id, at: new Date(Date.now() - 3600000).toISOString() },
            { role: 'manager_on_duty', userId: modUser.id, at: new Date().toISOString() },
          ] as any,
        },
      });
      testAlertId = alert.id;
    });

    it('GET /api/v1/hospital/mod/escalations lists open escalations at MOD level', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/escalations')
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.escalations)).toBe(true);

      const found = res.body.data.escalations.find((e: any) => e.id === testAlertId);
      expect(found).toBeDefined();
      expect(found.patient.name).toBe(testPatient.fullName);
      expect(found.patient.bed).toBe('Bed-101');
      expect(found.patient.ward).toBe('Medical Ward A');
    });

    it('GET /api/v1/hospital/mod/escalations?area=ward filters by area successfully', async () => {
      const wardRes = await request(app)
        .get('/api/v1/hospital/mod/escalations?area=ward')
        .set('Authorization', `Bearer ${modToken}`);

      expect(wardRes.status).toBe(200);
      expect(wardRes.body.data.escalations.some((e: any) => e.id === testAlertId)).toBe(true);

      const erRes = await request(app)
        .get('/api/v1/hospital/mod/escalations?area=er')
        .set('Authorization', `Bearer ${modToken}`);

      expect(erRes.status).toBe(200);
      expect(erRes.body.data.escalations.some((e: any) => e.id === testAlertId)).toBe(false);
    });

    it('GET /api/v1/hospital/mod/escalations/:alertId dynamically resolves Contact Directory', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/escalations/${testAlertId}`)
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const d = res.body.data;
      expect(d.alert.id).toBe(testAlertId);
      expect(d.patient_summary.name).toBe(testPatient.fullName);
      expect(d.encounter_summary.encounter_no).toBe(testEncounter.encounterNo);
      expect(Array.isArray(d.alert_chain)).toBe(true);
      expect(d.alert_chain.length).toBe(2);

      // Verify dynamically resolved Contact Directory from duty_roster
      const contacts = d.contact_directory;
      expect(Array.isArray(contacts)).toBe(true);

      const dutyDocContact = contacts.find((c: any) => c.role.includes('Duty Doctor'));
      expect(dutyDocContact).toBeDefined();
      expect(dutyDocContact.userId).toBe(dutyDocUser.id);
      expect(dutyDocContact.name).toBe(dutyDocUser.name);

      const chargeNurseContact = contacts.find((c: any) => c.role.includes('Charge Nurse'));
      expect(chargeNurseContact).toBeDefined();
      expect(chargeNurseContact.userId).toBe(chargeNurseUser.id);

      const consultantContact = contacts.find((c: any) => c.role.includes('Consultant'));
      expect(consultantContact).toBeDefined();
      expect(consultantContact.userId).toBe(consultantUser.id);
      expect(consultantContact.onCall).toBe(true);

      const hodContact = contacts.find((c: any) => c.role.includes('Department Head'));
      expect(hodContact).toBeDefined();
      expect(hodContact.userId).toBe(deptHeadUser.id);
    });

    it('POST /api/v1/hospital/mod/escalations/:alertId/acknowledge sets status and writes to mod_log_entries', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${testAlertId}/acknowledge`)
        .set('Authorization', `Bearer ${modToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const updated = await prisma.alert.findUnique({ where: { id: testAlertId } });
      expect(updated?.status).toBe('acknowledged');
      expect(updated?.acknowledgedBy).toBe(modUser.id);
      expect(updated?.acknowledgedAt).toBeDefined();

      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, linkedId: testAlertId, entryType: 'escalation' },
        orderBy: { id: 'desc' },
      });
      expect(log).toBeDefined();
      expect(log?.title).toContain('acknowledged');
    });

    it('POST /api/v1/hospital/mod/escalations/:alertId/call writes entry_type call to mod_log_entries', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${testAlertId}/call`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          phoneNumber: '+919876543210',
          recipientName: 'Dr. Ward Resident',
          purpose: 'Immediate stat potassium order review',
          result: 'Resident confirmed bedside IV calcium gluconate given',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, linkedId: testAlertId, entryType: 'call' },
        orderBy: { id: 'desc' },
      });
      expect(log).toBeDefined();
      expect(log?.title).toContain('Dr. Ward Resident');
      expect(log?.outcome).toContain('calcium gluconate');
    });

    it('POST /api/v1/hospital/mod/escalations/:alertId/assign reassigns alert and writes to mod_log_entries', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${testAlertId}/assign`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          userId: dutyDocUser.id,
          note: 'Please recheck repeat serum electrolytes in 1 hour',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const updated = await prisma.alert.findUnique({ where: { id: testAlertId } });
      expect(updated?.assignedToId).toBe(dutyDocUser.id);

      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, linkedId: testAlertId, entryType: 'escalation', title: { contains: 'assigned' } },
        orderBy: { id: 'desc' },
      });
      expect(log).toBeDefined();
      expect(log?.description).toContain('repeat serum electrolytes');
    });

    it('POST /api/v1/hospital/mod/escalations/:alertId/action appends action note and writes to mod_log_entries', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${testAlertId}/action`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          note: 'Consultant Dr. OnCall consulted via tele-order; telemetry connected',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const updated = await prisma.alert.findUnique({ where: { id: testAlertId } });
      expect(updated?.actionNote).toContain('tele-order');

      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, linkedId: testAlertId, entryType: 'escalation', title: { contains: 'Action recorded' } },
        orderBy: { id: 'desc' },
      });
      expect(log).toBeDefined();
    });

    it('POST /api/v1/hospital/mod/escalations/:alertId/close fails without actionNote (validation & DB check)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${testAlertId}/close`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({ actionNote: '' });

      expect(res.status).toBe(400);
    });

    it('POST /api/v1/hospital/mod/escalations/:alertId/close succeeds with actionNote and writes to mod_log_entries', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${testAlertId}/close`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          actionNote: 'Patient stabilized, potassium normalized to 4.5 mmol/L, telemetry normal',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const updated = await prisma.alert.findUnique({ where: { id: testAlertId } });
      expect(updated?.status).toBe('closed');
      expect(updated?.closedById).toBe(modUser.id);
      expect(updated?.closedAt).toBeDefined();
      expect(updated?.actionNote).toContain('Patient stabilized');

      const log = await prisma.modLogEntry.findFirst({
        where: { hospitalId, linkedId: testAlertId, entryType: 'escalation', title: { contains: 'closed' } },
        orderBy: { id: 'desc' },
      });
      expect(log).toBeDefined();
      expect(log?.status).toBe('done');
    });

    it('Enforces 403 NOT_MOD_ON_DUTY when non-duty user attempts write actions', async () => {
      const anotherAlert = await prisma.alert.create({
        data: {
          hospitalId,
          patientId: testPatient.id,
          encounterId: testEncounter.id,
          alertType: 'critical_lab_value',
          level: 3,
          message: 'Another critical lab',
          toRoleCode: 'manager_on_duty',
          modLevelAt: new Date(),
          status: 'open',
        },
      });

      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${anotherAlert.id}/acknowledge`)
        .set('Authorization', `Bearer ${nonModToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('NOT_MOD_ON_DUTY');
    });
  });
});
