import request from 'supertest';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { seedModTestData, MOD_TEST_IDS } from '../../../prisma/seed-mod-test';

describe('MOD Postman 128 Requests Automated Verification Runner', () => {
  let modToken = '';
  let adminToken = '';
  let recepToken = '';

  const {
    HOSPITAL_ID,
    BRANCH_ID,
    USER_MOD,
    USER_ADMIN,
    USER_RECEPTION,
    DUTY_DOC,
    CONSULTANT,
    CHARGE_NURSE,
    ACTING_MOD,
    PREV_MOD,
    SHIFT,
    HANDOVER_IN,
    HANDOVER_OUT,
    ALERT,
    ALERT2,
    WARD3,
    WARD2,
    ICU,
    EMERGENCY,
    BED,
    BED_BLOCKED,
    SURGE1,
    SURGE2,
    BED_REPAIR,
    BED_ICU,
    BED_RESERVED,
    ENC_ICU,
    ENC_MLC,
    ENC_VIP,
    ENC_DEATH,
    ENC_ABSC,
    ENC_DISCH,
    PAT_VIP,
    ROSTER,
    ROSTER_ALIAS,
    EMP_REPLACE,
    EMP_REPLACE_ALIAS,
    EMP_MOVE,
    EMP_MOVE_ALIAS,
    DEPT,
    APPROVAL,
    APPROVAL2,
    APPROVAL3,
    APPROVAL4,
    COMPLAINT,
    INCIDENT,
  } = MOD_TEST_IDS;

  beforeAll(async () => {
    // Seed fresh test database for Sunrise Hospital
    await seedModTestData();
  });

  afterAll(async () => {
    // Keep data seeded for Postman usage
    await prisma.$disconnect();
  });

  // ==========================================
  // MODULE 1: AUTHENTICATION
  // ==========================================
  describe('Module 1: Authentication', () => {
    it('1.1 MOD Staff Login (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/auth/login')
        .send({
          email: 'mod.night@sunrisehospital.in',
          password: 'Mod@12345',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
      modToken = res.body.data.accessToken;
    });

    it('1.2 Hospital Admin Login (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/auth/login')
        .send({
          email: 'admin@sunrisehospital.in',
          password: 'Admin@12345',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
      adminToken = res.body.data.accessToken;
    });

    it('1.3 Receptionist Login (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/auth/login')
        .send({
          email: 'reception1@sunrisehospital.in',
          password: 'Recep@12345',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
      recepToken = res.body.data.accessToken;
    });

    it('1.4 MOD Login with Invalid Password (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/auth/login')
        .send({
          email: 'mod.night@sunrisehospital.in',
          password: 'WrongPassword@123',
        });
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('1.5 Login with Non-Existent User (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/auth/login')
        .send({
          email: 'unknown@sunrisehospital.in',
          password: 'AnyPassword@123',
        });
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('1.6 Login with Empty Payload (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/auth/login')
        .send({});
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // ==========================================
  // MODULE 2: SHIFT LIFECYCLE & ACCESS CONTROL
  // ==========================================
  describe('Module 2: Shift Lifecycle & Access Control', () => {
    it('2.1 Get Current MOD Shift (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/shift/current')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('shift');
      expect(res.body.data.shift.id).toBe(SHIFT);
    });

    it('2.2 Start MOD Shift - Already Active Shift Handled (Positive/Handled)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/shift/start')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          handoverNotes: 'Taking over night operations command',
        });
      expect([200, 400]).toContain(res.status);
    });

    it('2.3 Appoint Acting MOD by Admin (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/shifts/acting')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          modUserId: ACTING_MOD,
          startsAt: new Date(Date.now() + 10 * 3600 * 1000).toISOString(),
          endsAt: new Date(Date.now() + 18 * 3600 * 1000).toISOString(),
          reason: 'Scheduled coverage rotation appointed by Medical Director',
          shiftName: 'Acting MOD Shift',
        });
      expect([200, 201]).toContain(res.status);
      expect(res.body.success).toBe(true);
    });

    it('2.4 Appoint Acting MOD without Reason (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/shifts/acting')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          actingUserId: ACTING_MOD,
        });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('2.5 Appoint Acting MOD by Unauthorized Role (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/shifts/acting')
        .set('Authorization', `Bearer ${recepToken}`)
        .send({
          actingUserId: ACTING_MOD,
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
          reason: 'Unauthorized attempt',
        });
      expect(res.status).toBe(403);
    });

    it('2.6 List MOD Shifts (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/shifts')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('2.7 Get Shift by ID (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/shifts/${SHIFT}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(SHIFT);
    });

    it('2.8 Get Non-Existent Shift by ID (Negative)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/shifts/c0000000-0000-4000-8000-999999999999')
        .set('Authorization', `Bearer ${modToken}`);
      expect([404, 400]).toContain(res.status);
    });

    it('2.9 Break-Glass Open Restricted VIP Patient (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/patients/${PAT_VIP}/open`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Urgent security protocol review and clinical status check by MOD',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.patientId).toBe(PAT_VIP);
    });

    it('2.10 Break-Glass Open Restricted Patient without Reason (Negative)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/patients/${PAT_VIP}/open`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({});
      expect(res.status).toBe(400);
    });
  });

  // ==========================================
  // MODULE 3: EXECUTIVE DASHBOARD & UPDATES
  // ==========================================
  describe('Module 3: Executive Dashboard & Updates', () => {
    it('3.1 Get Aggregated MOD Dashboard (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/dashboard')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('bed_status');
      expect(res.body.data).toHaveProperty('hospital_modes');
      expect(res.body.data).toHaveProperty('escalations');
      expect(res.body.data).toHaveProperty('shift_header');
    });

    it('3.2 Poll Live MOD Updates without Timestamp (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/updates')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('since');
      expect(res.body.data).toHaveProperty('new_escalations');
    });

    it('3.3 Poll Live MOD Updates with Timestamp (Positive)', async () => {
      const since = new Date(Date.now() - 3600 * 1000).toISOString();
      const res = await request(app)
        .get(`/api/v1/hospital/mod/updates?since=${encodeURIComponent(since)}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('3.4 Dashboard Access by Unauthorized Role (Negative)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/dashboard')
        .set('Authorization', `Bearer ${recepToken}`);
      expect(res.status).toBe(403);
    });

    it('3.5 Updates Access without Token (Negative)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/updates');
      expect(res.status).toBe(401);
    });
  });

  // ==========================================
  // MODULE 4: CORE SERVICES & DIRECTORY
  // ==========================================
  describe('Module 4: Core Services & Directory', () => {
    it('4.1 Get Shared MOD on Duty (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/core/mod-on-duty')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.userId).toBe(USER_MOD);
    });

    it('4.2 Get Shared Hospital Emergency Modes (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/core/hospital-modes')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('activeDiversion');
      expect(res.body.data).toHaveProperty('activeEmergencyMode');
    });

    it('4.3 Get Operational Staff Directory / Contacts (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/contacts')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('4.4 Get MOD Settings (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/settings')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.value).toHaveProperty('limits');
      expect(res.body.data.value.limits.discount).toBe(5000);
    });

    it('4.5 Update MOD Settings by Admin (Positive)', async () => {
      const res = await request(app)
        .put('/api/v1/hospital/mod/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          limits: {
            discount: 6000.0,
            refund: 12000.0,
            credit_discharge: 50000.0,
            write_off: 15000.0,
            emergency_purchase: 25000.0,
            roster_override: 0.0,
            cash_difference: 2000.0,
            bed_release: 0.0,
          },
          out_of_hours_windows: {
            weekday_nights: { start: '00:00', end: '23:59' },
            weekends: true,
            holidays: true,
            allow_office_hours_if_admin_unavailable: true,
          },
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('4.6 Update MOD Settings with Invalid Payload (Negative)', async () => {
      const res = await request(app)
        .put('/api/v1/hospital/mod/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ limits: { discount: 'INVALID' } });
      expect([400, 422]).toContain(res.status);
    });

    it('4.7 Update MOD Settings by Unauthorized Role (Negative)', async () => {
      const res = await request(app)
        .put('/api/v1/hospital/mod/settings')
        .set('Authorization', `Bearer ${recepToken}`)
        .send({ limits: {} });
      expect(res.status).toBe(403);
    });
  });

  // ==========================================
  // MODULE 5: ESCALATIONS & ALERT COMMAND
  // ==========================================
  describe('Module 5: Escalations & Alert Command', () => {
    it('5.1 List Active Escalations (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/escalations')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('escalations');
      const found = res.body.data.escalations.find((a: any) => a.id === ALERT);
      expect(found).toBeDefined();
    });

    it('5.2 Get Escalation Detail by ID (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/escalations/${ALERT}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.alert.id).toBe(ALERT);
    });

    it('5.3 Acknowledge Escalation (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${ALERT}/acknowledge`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({});
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('5.4 Log Telephone Call to On-Call Doctor (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${ALERT}/call`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          toUserId: DUTY_DOC,
          phoneNumber: '9800000004',
          recipientName: 'Dr. Rohan Mehra',
          purpose: 'Informed duty doctor of SpO2 drop to 84%',
          result: 'Doctor attending bedside immediately',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('5.5 Assign Escalation to Specific Responder (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${ALERT}/assign`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          userId: DUTY_DOC,
          note: 'Assigned bedside evaluation and ABG sampling to Dr. Rohan',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('5.6 Record Action Note on Escalation (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${ALERT}/action`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          note: 'Patient placed on high-flow nasal cannula at 6L/min. Vitals recovering.',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('5.7 Close Escalation without Mandatory Action Note (Negative)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${ALERT}/close`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({});
      expect(res.status).toBe(400);
    });

    it('5.8 Close Escalation with Action Note (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/escalations/${ALERT}/close`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          actionNote: 'SpO2 stabilized at 97% on HFNC. ABG normal. Alert cleared.',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('5.9 Get Non-Existent Escalation (Negative)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/escalations/c0000000-0000-4000-8000-999999999999')
        .set('Authorization', `Bearer ${modToken}`);
      expect([404, 400]).toContain(res.status);
    });
  });

  // ==========================================
  // MODULE 6: BED MANAGEMENT & CRISIS OPERATIONS
  // ==========================================
  describe('Module 6: Bed Management & Crisis Operations', () => {
    it('6.1 Get Bed Board Overview (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/beds/board')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('6.2 Get Bed Crisis Index (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/beds/crisis')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('occupancy_rate');
    });

    it('6.3 Expedite Bed Cleaning (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${BED}/priority-clean`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          priorityReason: 'Urgent post-op transfer waiting in recovery bay',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('6.4 Expedite Cleaning via Route Alias (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/beds/expedite-cleaning')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          bedId: BED,
          priorityReason: 'Urgent cleanup escalation via alias route',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('6.5 Attempt Temporary Release on Repair Bed (Negative - Bed Safety Guard)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${BED_REPAIR}/temp-release`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Emergency bed release request',
        });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('BLOCKED_REASON_NOT_MOD_RELEASABLE');
    });

    it('6.6 Temporary Release on Staffing Blocked Bed (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${BED_BLOCKED}/temp-release`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Nurse Priya Sharma called in as backup, staffing restriction lifted temporarily',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bedStatus).toBe('available');
    });

    it('6.7 Release Stale Reserved Bed (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${BED_RESERVED}/release-reserved`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Patient elective admission cancelled by surgeon, releasing bed to available pool',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('6.8 Declare Bed Crisis Level (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/beds/declare-crisis')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          level: 'amber',
          reason: 'ICU capacity reached 95%, activating contingency monitoring',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('6.9 Bed Operation by Unauthorized Receptionist (Negative)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/beds/${BED}/priority-clean`)
        .set('Authorization', `Bearer ${recepToken}`)
        .send({ priorityReason: 'Unauthorized' });
      expect(res.status).toBe(403);
    });
  });

  // ==========================================
  // MODULE 7: INPATIENT FLOW & DISCHARGES
  // ==========================================
  describe('Module 7: Inpatient Flow & Discharges', () => {
    it('7.1 Get Inpatient Discharge Flow / Tracker (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/discharges/flow')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((d: any) => d.encounter_id === ENC_DISCH);
      expect(found).toBeDefined();
    });

    it('7.2 Get Discharge Flow via Tracker Alias (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/discharges/tracker')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.3 Expedite Discharge Stage (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${ENC_DISCH}/expedite`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Expediting TPA approval with insurance desk supervisor',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.4 Expedite Discharge via Root Alias (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/discharges/expedite')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          encounterId: ENC_DISCH,
          reason: 'High priority room turnaround required for ICU step-down patient',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.5 Escalate Discharge Blocker (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${ENC_DISCH}/escalate-blocker`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          blocker: 'insurance',
          note: 'Escalated to Senior TPA Executive for urgent query response',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.6 Nudge Department for Discharge Clearance (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${ENC_DISCH}/nudge`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          stage: 'billing',
          note: 'Please finalize discharge summary invoice calculation',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.7 Request Credit Discharge within Delegated Limit (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${ENC_DISCH}/credit-discharge-request`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          amount: 8000,
          reason: 'Emergency credit discharge approved under company guarantee',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.8 Record Patient Absconded During Discharge (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/discharges/${ENC_DISCH}/record-absconded`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          policeStation: 'Central Police Station',
          officerName: 'Inspector Patil',
          reference: 'GD-2026-8942',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('7.9 Expedite Discharge for Non-Existent Encounter (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/discharges/c0000000-0000-4000-8000-999999999999/expedite')
        .set('Authorization', `Bearer ${modToken}`)
        .send({ reason: 'Non-existent test' });
      expect([404, 400]).toContain(res.status);
    });
  });

  // ==========================================
  // MODULE 8: AMBULANCE DIVERSION & EMERGENCY MODES
  // ==========================================
  describe('Module 8: Ambulance Diversion & Emergency Modes', () => {
    it('8.1 Get Ambulance Diversion Status (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/diversion/status')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('active');
    });

    it('8.2 Get Diversion Status via Ambulance Alias (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/diversion/ambulance-diversion')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('8.3 Lift Active Ambulance Diversion (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/diversion/lift')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          outcomeNote: 'Emergency beds and ICU stabilized, normal intake resumed',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('8.4 Declare Ambulance Diversion within 4-Hour Limit (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/diversion/declare')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          scope: 'trauma',
          estimatedDurationHours: 2,
          reason: 'Trauma resuscitation bays full, diverting major trauma ambulances',
          emsNotified: true,
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('8.5 Declare Diversion Exceeding 4-Hour Statutory Ceiling (Negative - Rule 10)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/diversion/declare')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          scope: 'all',
          estimatedDurationHours: 5,
          reason: 'Attempting 5-hour diversion',
        });
      expect(res.status).toBe(400);
    });

    it('8.6 Declare Diversion without Reason (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/diversion/declare')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          scope: 'all',
          durationMinutes: 60,
        });
      expect(res.status).toBe(400);
    });

    it('8.7 Lift Diversion via Ambulance Alias (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/diversion/ambulance-diversion')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          action: 'lift',
          reason: 'Trauma intake normalized',
        });
      expect([200, 400]).toContain(res.status);
    });
  });

  // ==========================================
  // MODULE 9: OUT-OF-HOURS STAFFING
  // ==========================================
  describe('Module 9: Out-of-Hours Staffing', () => {
    it('9.1 Get On-Duty Staff & Ward Ratios (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/staffing/on-duty-now')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('staff');
      expect(res.body.data).toHaveProperty('by_role_group');
      expect(res.body.data).toHaveProperty('ward_ratios');
    });

    it('9.2 Get Staffing Coverage via Coverage Alias (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/staffing/coverage')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('9.3 Get On-Call Specialist Directory (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/staffing/on-call')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('9.4 Record Unplanned Staff Absence (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/staffing/record-absence')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          dutyRosterId: ROSTER,
          reason: 'High fever and respiratory infection reported by nurse',
          reportedBy: 'Sister Mary Fernandez at 22:30',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('suggested_candidates');
    });

    it('9.5 Record Absence with Invalid Roster ID (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/staffing/record-absence')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          dutyRosterId: 'c0000000-0000-4000-8000-999999999999',
          reason: 'Sick leave',
        });
      expect([404, 400]).toContain(res.status);
    });

    it('9.6 Call In Eligible Replacement Staff (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/staffing/call-in-replacement')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          originalShiftId: ROSTER,
          replacementEmployeeId: EMP_REPLACE,
          reason: 'Emergency replacement for sick nurse in Ward 3',
          note: 'Nurse Priya confirmed telephone call from MOD',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('9.7 Call In Replacement via Route Alias (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/staffing/replacement')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          originalShiftId: ROSTER_ALIAS,
          replacementEmployeeId: EMP_REPLACE_ALIAS,
          reason: 'Verification via route alias',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('9.8 Temporary Staff Move Between Wards (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/staffing/temporary-move')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          dutyRosterId: MOD_TEST_IDS.ROSTER_MOVE,
          targetWardId: WARD3,
          reason: 'Critical nursing shortage in post-op recovery ward',
          note: 'Approved for remaining 6 hours of night duty',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.moved_shift.dutyKind).toBe('temp_move');
    });

    it('9.9 Staff Move via Route Alias (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/staffing/temp-move')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          dutyRosterId: MOD_TEST_IDS.ROSTER_MOVE_ALIAS,
          targetWardId: WARD3,
          reason: 'Move to Ward 3 via route alias',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ==========================================
  // MODULE 10: DELEGATED FINANCIAL APPROVALS
  // ==========================================
  describe('Module 10: Delegated Financial Approvals', () => {
    it('10.1 List Pending Approvals (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/approvals/pending')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((a: any) => a.id === APPROVAL);
      expect(found).toBeDefined();
    });

    it('10.2 List Approvals via Root Route Alias (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/approvals')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('10.3 Get Approval Detail by ID (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/approvals/${APPROVAL}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(APPROVAL);
    });

    it('10.4 Approve Request Within MOD Limit (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${APPROVAL}/decide`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          decision: 'approved',
          comment: 'Approved laboratory duplicate refund under delegated authority',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('10.5 Reject Request Within MOD Limit (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${APPROVAL2}/reject`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          comment: 'Discount cannot be combined with existing senior citizen tariff',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('10.6 Attempt Direct Approval Exceeding MOD Limit (Negative - Rule 4)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${APPROVAL3}/decide`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          decision: 'approved',
          comment: 'Attempting approval of Rs 45,000 write-off above limit',
        });
      expect(res.status).toBe(403);
      expect(['APPROVAL_ABOVE_MOD_LIMIT', 'APPROVAL_AMOUNT_EXCEEDS_MOD_LIMIT']).toContain(res.body.code);
    });

    it('10.7 Forward Above-Limit Approval to Hospital Admin (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/approvals/${APPROVAL3}/forward`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          forwardToRole: 'hospital_admin',
          reason: 'Amount Rs 45,000 exceeds delegated limit (Rs 15,000). Forwarded for executive approval.',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('10.8 Decide Approval on Non-Existent ID (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/approvals/c0000000-0000-4000-8000-999999999999/decide')
        .set('Authorization', `Bearer ${modToken}`)
        .send({ decision: 'approved', comment: 'Test' });
      expect([404, 400]).toContain(res.status);
    });
  });

  // ==========================================
  // MODULE 11: OPERATIONAL COMPLAINTS
  // ==========================================
  describe('Module 11: Operational Complaints', () => {
    it('11.1 List Operational Complaints (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/complaints')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((c: any) => c.id === COMPLAINT);
      expect(found).toBeDefined();
    });

    it('11.2 Get Complaint Detail by ID (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/complaints/${COMPLAINT}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(COMPLAINT);
    });

    it('11.3 Register New Operational Complaint (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/complaints')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          complainantType: 'attendant',
          complainantName: 'Sunil Gavaskar',
          contact: '9800001234',
          category: 'cleanliness',
          description: 'Spill outside Ward 3 elevator corridor',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('11.4 Register Complaint without Required Fields (Negative)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/complaints')
        .set('Authorization', `Bearer ${modToken}`)
        .send({ category: 'billing' });
      expect(res.status).toBe(400);
    });

    it('11.5 Resolve Complaint with Satisfaction Rating (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/complaints/${COMPLAINT}/resolve`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          responseGiven: 'Housekeeping team dispatched immediately and food replaced with hot meal',
          satisfied: 'yes',
          status: 'resolved',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('11.6 Escalate Complaint to Department Head (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/complaints/${COMPLAINT}/escalate`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          escalateTo: 'quality',
          reason: 'Repeat complaint regarding night kitchen delivery timing',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ==========================================
  // MODULE 12: OPERATIONAL INCIDENTS
  // ==========================================
  describe('Module 12: Operational Incidents', () => {
    it('12.1 List Facility & Clinical Incidents (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/incidents')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((i: any) => i.id === INCIDENT);
      expect(found).toBeDefined();
    });

    it('12.2 Get Incident Detail by ID (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/incidents/${INCIDENT}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(INCIDENT);
    });

    it('12.3 Log Critical Facility Incident (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/incidents')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          incidentType: 'security',
          harmLevel: 'none',
          locationId: WARD3,
          description: 'Unidentified visitor found wandering near restricted surgical ICU corridor',
          immediateAction: 'Escorted out by security team and visitor badge confiscated',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('12.4 Review Incident and Assign Root Cause (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/incidents/${INCIDENT}/review`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reviewNotes: 'Wet floor without yellow caution sign after cleaning. Mandatory caution cone policy reinforced.',
          preventiveAction: 'Mandatory caution cone placement policy reinforced with housekeeping',
          status: 'under_review',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('12.5 Escalate Incident to Quality / Admin (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/incidents/${INCIDENT}/escalate`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          escalateTo: 'quality',
          reason: 'Review patient safety incident for NABH sentinel event audit',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('12.6 Close Incident with Final Notes (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/incidents/${INCIDENT}/close`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reviewNotes: 'Incident review complete, preventive actions deployed, patient safe',
          status: 'closed',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ==========================================
  // MODULE 13: SPECIAL PATIENTS GOVERNANCE
  // ==========================================
  describe('Module 13: Special Patients Governance', () => {
    it('13.1 List Medico-Legal Cases (MLC) (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/special-patients/mlc')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((m: any) => m.encounter_id === ENC_MLC);
      expect(found).toBeDefined();
    });

    it('13.2 Get MLC Detail by Encounter ID (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/special-patients/mlc/${ENC_MLC}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.encounter_id).toBe(ENC_MLC);
    });

    it('13.3 Record Police Intimation for MLC (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/mlc/${ENC_MLC}/intimation`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          policeStation: 'Banjara Hills Police Station',
          officer: 'Inspector K. Prakash',
          intimationMode: 'memo',
          reference: 'MEMO-2026-9921',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('13.4 Record Formal Police Visit for MLC (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/mlc/${ENC_MLC}/police-visit`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          officer: 'Inspector K. Prakash',
          station: 'Banjara Hills Police Station',
          purpose: 'Formal dying declaration statement recorded',
          notes: 'Statement recorded with duty doctor endorsement',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('13.5 Update MLC Status (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/mlc/${ENC_MLC}/status`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          mlcStatus: 'intimated',
          remarks: 'Police station acknowledgment received on copy',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('13.6 List VIP Patients (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/special-patients/vip')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((v: any) => v.encounter_id === ENC_VIP);
      expect(found).toBeDefined();
    });

    it('13.7 Add Operational Note to VIP Patient (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/vip/${ENC_VIP}/note`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          note: 'Security detail stationed at door. Family requested restricted visitor badge verification.',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('13.8 List In-House Deaths During Shift (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/special-patients/deaths')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((d: any) => d.encounter_id === ENC_DEATH);
      expect(found).toBeDefined();
    });

    it('13.9 Update Death Checklist & Mortuary Transfer (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/deaths/${ENC_DEATH}/checklist`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          deathCertificateIssued: true,
          mortuaryHandover: true,
          propertyReleased: true,
          policeIntimated: false,
          notes: 'Body shifted to mortuary cold storage bay 3 pending family release',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('13.10 List Absconded & LAMA Patients (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/special-patients/absconded')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((a: any) => a.encounter_id === ENC_ABSC);
      expect(found).toBeDefined();
    });

    it('13.11 Record Police Intimation for Absconded Patient (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/absconded/${ENC_ABSC}/police-intimation`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reference: 'ABSC-MEMO-2026-12',
          station: 'Panjagutta Police Station',
          officer: 'Sub-Inspector Reddy',
          notes: 'Patient missing from bed without discharge summary; police complaint copy filed',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ==========================================
  // MODULE 14: EMERGENCY CODES & MASS CASUALTY
  // ==========================================
  describe('Module 14: Emergency Codes & Mass Casualty', () => {
    let createdCodeId = '';

    it('14.1 List Active Emergency Codes (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/codes')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
    });

    it('14.2 Activate Emergency Code Blue (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/codes/activate')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          codeType: 'blue',
          areaName: 'Ward 3 Post-Op',
          locationId: WARD3,
          details: 'Sudden cardiac arrest in Bed 12. CPR in progress.',
          priority: 'stat',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      createdCodeId = String(res.body.data.code_id || res.body.data.id);
      expect(createdCodeId).toBeDefined();
    });

    it('14.3 Activate Code via Direct POST /codes (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/codes')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          codeType: 'pink',
          areaName: 'Maternity Ward',
          details: 'Infant security breach drill',
          priority: 'urgent',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('14.4 Get Emergency Code Detail by ID (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/codes/${createdCodeId}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(createdCodeId);
    });

    it('14.5 Record Responder Arrival Times (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/codes/${createdCodeId}/responders`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          name: 'Dr. Anand Mehta',
          role: 'Anesthetist',
          arrivedAt: new Date().toISOString(),
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('14.6 Deactivate Code and Announce All-Clear (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/codes/${createdCodeId}/deactivate`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          outcome: 'resolved',
          allClearAnnounced: true,
          summary: 'ROSC achieved at 4 minutes. Patient transferred to CCU on mechanical ventilation.',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('14.7 Get Mass Casualty Mode Status (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/codes/mass-casualty/status')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('active');
    });

    it('14.8 Standdown Active Mass Casualty Mode (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/codes/mass-casualty/deactivate')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'All casualties processed and admitted, standing down disaster mode',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('14.9 Declare Mass Casualty Mode (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/codes/mass-casualty/declare')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          declaredBy: 'District Collector & Medical Superintendent',
          reason: 'Major pile-up collision on Outer Ring Road with 40 casualties incoming',
          surgeWards: [WARD2],
          activateSurgeBeds: true,
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(true);
    });

    it('14.10 Standdown Mass Casualty via Alias (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/codes/mass-casualty/standdown')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reason: 'Casualty influx handled successfully',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ==========================================
  // MODULE 15: PHYSICAL INSPECTION ROUNDS
  // ==========================================
  describe('Module 15: Physical Inspection Rounds', () => {
    let createdRoundId = '';

    it('15.1 List Inspection Rounds for Shift (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/rounds')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
    });

    it('15.2 Start MOD Night Inspection Round (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/rounds/start')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          roundType: 'night',
          title: 'Night Security, Fire Safety & ICU Round',
          areas: ['emergency', 'icu', 'wards', 'generator_oxygen'],
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      createdRoundId = res.body.data.round_id || res.body.data.id;
      expect(createdRoundId).toBeDefined();
    });

    it('15.3 Get Round Detail by ID (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/rounds/${createdRoundId}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.round_id || res.body.data.id).toBe(createdRoundId);
    });

    it('15.4 Record Checkpoint Observation in Round (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/rounds/${createdRoundId}/checkpoint`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          areaName: 'Emergency Resuscitation Bay',
          status: 'ok',
          observation: 'Defibrillator battery full, crash cart sealed and verified with charge nurse',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('15.5 Raise Urgent Maintenance Issue Task from Round (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/rounds/${createdRoundId}/issue-task`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          locationId: WARD3,
          title: 'Repair leaking oxygen pipeline valve at Bed 14',
          description: 'Hissing sound detected on oxygen secondary manifold valve at Bed 14',
          priority: 'urgent',
          assignedRoleCode: 'biomedical',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.task_id).toBeDefined();
    });

    it('15.6 Complete Round with Executive Summary (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/rounds/${createdRoundId}/complete`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          summary: 'Night round completed across all 4 zones. 1 biomedical task raised for oxygen valve.',
          recommendations: 'Ensure preventative maintenance check on manifold regulators tomorrow.',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('15.7 Start Round via Direct POST /rounds Alias (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/rounds')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          title: 'Early Morning Handover Round',
          roundType: 'handover',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ==========================================
  // MODULE 16: SHIFT HANDOVER, CHRONICLE & REPORTS
  // ==========================================
  describe('Module 16: Shift Handover, Chronicle & Reports', () => {
    it('16.1 List Operational Chronicle / Log Entries (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/log')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      expect(res.body.data.items.length).toBeGreaterThan(0);
    });

    it('16.2 Get Single Log Entry Detail by ID (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/log/1201')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe('1201');
    });

    it('16.3 Create Manual Log Note Entry (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/log/note')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          title: 'District Collector Visit Briefing',
          description: 'District Health Officer inspected hospital preparedness for monsoon outbreak',
          area: 'Administration',
        });
      expect([200, 201]).toContain(res.status);
      expect(res.body.success).toBe(true);
    });

    it('16.4 Export Operational Chronicle in CSV Format (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/log/export/csv')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text).toContain('Log ID');
    });

    it('16.5 Export Operational Chronicle in PDF Format (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/log/export/pdf')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
    });

    it('16.6 Get Shift Handover Draft (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/handover/draft')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('shift');
      expect(res.body.data).toHaveProperty('operational_snapshot');
    });

    it('16.7 Submit Shift Handover Using Reserved HANDOVER_OUT ID (Positive)', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/handover/submit')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          id: HANDOVER_OUT,
          toUserId: ACTING_MOD,
          notes: 'Night shift completed with 1 Code Blue resolved, 1 trauma diversion managed, 2 ICU admissions stabilized',
          keyIssues: ['Oxygen secondary manifold valve repair scheduled for 09:00 with Biomedical team'],
          criticalFollowups: [{ item: 'Verify police intimation receipt for Arjun Verma MLC in Emergency', priority: 'high' }],
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.handover_id || res.body.data.id).toBe(HANDOVER_OUT);
    });

    it('16.8 List Shift Handovers (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/handover')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
    });

    it('16.9 Get Shift Handover Detail by ID (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/handover/${HANDOVER_OUT}`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.handover_id || res.body.data.id).toBe(HANDOVER_OUT);
    });

    it('16.10 Download Printable Shift Handover PDF (Positive)', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/handover/${HANDOVER_OUT}/pdf`)
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
    });

    it('16.11 Acknowledge Incoming Handover (Positive)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/handover/${HANDOVER_IN}/acknowledge`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          notes: 'Handover accepted after reviewing all active ward rounds and emergency cases',
        });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('16.12 Reject Duplicate Handover Acknowledgment (Negative)', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/handover/${HANDOVER_IN}/acknowledge`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          notes: 'Attempting duplicate acknowledgment',
        });
      expect(res.status).toBe(409);
      expect(['HANDOVER_ALREADY_ACKNOWLEDGED', 'ALREADY_ACKNOWLEDGED']).toContain(res.body.code);
    });

    it('16.13 Get Morning Executive Summary Metrics (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/reports/morning-summary')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('census_and_bed_status');
      expect(res.body.data).toHaveProperty('clinical_movement');
      expect(res.body.data).toHaveProperty('emergencies_and_modes');
      expect(res.body.data).toHaveProperty('operational_governance');
    });

    it('16.14 Download Printable Morning Executive Summary PDF (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/reports/morning-summary/pdf')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
    });

    it('16.15 Get Morning Summary via Alias Route (Positive)', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/reports/morning')
        .set('Authorization', `Bearer ${modToken}`);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});
