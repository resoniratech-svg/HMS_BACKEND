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
import { invalidateDashboardCache } from '../../../src/modules/hospital/mod/dashboard/dashboard.service';
import { invalidateModOnDutyCache } from '../../../src/modules/hospital/core/mod-on-duty.service';

describe('Manager on Duty (MOD) Portal - Phase 5 (Complaints, Incidents & Special Patients)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let modUser: any;
  let modToken: string;
  let nonDutyModUser: any;
  let nonDutyModToken: string;
  let nonModUser: any;
  let nonModToken: string;

  let wardLocation: any;
  let department: any;

  let patient1: any;
  let encounterMlc: any;

  let patient2: any;
  let encounterVip: any;

  let patient3: any;
  let encounterDeceased: any;

  let patient4: any;
  let encounterAbsconded: any;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr', 'mod_operations'],
    });
    hospitalId = fixture.hospital.id;

    const passwordHash = await hashPassword(PASSWORD);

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
        email: `mod5-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'MOD Officer Phase5',
        role: 'manager_on_duty',
        subRole: 'shift_mod',
        roleId: modRole?.id ?? null,
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });

    await prisma.employee.create({
      data: {
        hospitalId,
        userId: modUser.id,
        employeeCode: `EMP-MOD5-${uniq().slice(-6)}`,
        fullName: modUser.name,
        gender: 'male',
        joiningDate: new Date('2026-01-01'),
        mobile: modUser.mobile,
        status: 'active',
        job: { eligible_areas: ['mod', 'ward', 'icu'] },
      },
    });

    const modLogin = await loginHospital(modUser.email);
    modToken = modLogin.token;

    // Non-duty MOD officer (has role manager_on_duty but no active shift roster)
    nonDutyModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `nondutymod5-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Non Duty MOD Officer',
        role: 'manager_on_duty',
        subRole: 'shift_mod',
        roleId: modRole?.id ?? null,
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });
    const nonDutyModLogin = await loginHospital(nonDutyModUser.email);
    nonDutyModToken = nonDutyModLogin.token;

    // Regular doctor (without mod_operations permissions)
    nonModUser = await prisma.user.create({
      data: {
        hospitalId,
        email: `doctor5-${uniq()}@test.com`,
        mobile: randomMobile(),
        name: 'Regular Ward Doctor',
        role: 'doctor',
        status: 'active',
        mustChangePassword: false,
        passwordHash,
      },
    });
    const nonModLogin = await loginHospital(nonModUser.email);
    nonModToken = nonModLogin.token;

    // 2. Department & Ward
    department = await prisma.department.create({
      data: {
        hospitalId,
        code: `DEP5-${uniq().slice(-4)}`,
        name: 'Emergency & Trauma Dept',
        deptType: 'clinical',
        status: 'active',
      },
    });

    wardLocation = await prisma.location.create({
      data: {
        hospitalId,
        name: 'Ward 5 General',
        code: `W5-${uniq().substring(0, 5)}`,
        locationType: 'ward',
        status: 'active',
      },
    });

    // 3. Setup MOD Roster & Shift
    const now = new Date();
    const dutyDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startsAt = new Date(now.getTime() - 2 * 3600 * 1000);
    const endsAt = new Date(now.getTime() + 6 * 3600 * 1000);

    const modRoster = await prisma.dutyRoster.create({
      data: {
        hospitalId,
        userId: modUser.id,
        roleGroup: 'mod',
        shiftName: 'Night Shift',
        startsAt,
        endsAt,
        dutyDate,
        areaType: 'mod',
        dutyKind: 'shift',
        status: 'published',
        publishedAt: startsAt,
        publishedBy: modUser.id,
      },
    });

    invalidateModOnDutyCache(hospitalId);

    // Start shift via API
    await request(app)
      .post('/api/v1/hospital/mod/shift/start')
      .set('Authorization', `Bearer ${modToken}`)
      .send({ handoverNotes: 'Taking over night shift - Phase 5' })
      .expect(200);

    // 4. Patients & Encounters

    // Patient 1 & MLC Encounter
    patient1 = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-MLC-${uniq().slice(-5)}`,
        fullName: 'Rahul MLC Patient',
        gender: 'male',
        dob: new Date('1990-05-15'),
        mobile: randomMobile(),
        title: 'Mr',
        status: 'active',
      },
    });

    encounterMlc = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: patient1.id,
        encounterNo: `ENC-MLC-${uniq().slice(-5)}`,
        encounterType: 'emergency',
        departmentId: department.id,
        mlc: true,
        mlcNo: `MLC-2026-${uniq().slice(-4)}`,
        status: 'open',
        admittedAt: new Date(),
        mlcDetails: {
          police_station: 'City Central Police',
          officer: 'Inspector Verma',
        },
      },
    });

    // Patient 2 & VIP Encounter
    patient2 = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-VIP-${uniq().slice(-5)}`,
        fullName: 'Minister VIP Patient',
        gender: 'female',
        dob: new Date('1975-08-20'),
        mobile: randomMobile(),
        title: 'Mrs',
        flags: ['vip'],
        status: 'active',
      },
    });

    encounterVip = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: patient2.id,
        encounterNo: `ENC-VIP-${uniq().slice(-5)}`,
        encounterType: 'ipd',
        departmentId: department.id,
        priority: 'vip',
        status: 'admitted',
        admittedAt: new Date(),
      },
    });

    // Patient 3 & Deceased Encounter
    patient3 = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-DEC-${uniq().slice(-5)}`,
        fullName: 'Late Deceased Patient',
        gender: 'male',
        dob: new Date('1950-01-10'),
        mobile: randomMobile(),
        title: 'Mr',
        status: 'active',
      },
    });

    encounterDeceased = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: patient3.id,
        encounterNo: `ENC-DEC-${uniq().slice(-5)}`,
        encounterType: 'ipd',
        departmentId: department.id,
        status: 'expired',
        admittedAt: new Date(Date.now() - 24 * 3600 * 1000),
        discharge: {
          type: 'deceased',
          deceased_at: new Date().toISOString(),
        },
      },
    });

    // Patient 4 & Absconded Encounter
    patient4 = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `PAT-ABS-${uniq().slice(-5)}`,
        fullName: 'Absconded Patient',
        gender: 'male',
        dob: new Date('1995-11-05'),
        mobile: randomMobile(),
        title: 'Mr',
        status: 'active',
      },
    });

    encounterAbsconded = await prisma.encounter.create({
      data: {
        hospitalId,
        patientId: patient4.id,
        encounterNo: `ENC-ABS-${uniq().slice(-5)}`,
        encounterType: 'ipd',
        departmentId: department.id,
        status: 'discharged',
        admittedAt: new Date(Date.now() - 12 * 3600 * 1000),
        discharge: {
          type: 'absconded',
          discharged_at: new Date().toISOString(),
        },
      },
    });

    invalidateDashboardCache(hospitalId);
  });

  afterAll(async () => {
    try {
      await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries DISABLE TRIGGER trg_mod_log_append_only;').catch(() => {});
      await prisma.notification.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modLogEntry.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.incident.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.encounter.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.patient.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.modShift.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.dutyRoster.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.employee.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.location.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.department.deleteMany({ where: { hospitalId } }).catch(() => {});
      await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries ENABLE TRIGGER trg_mod_log_append_only;').catch(() => {});
    } catch {}
    await cleanupHospitalFixture(hospitalId);
  });

  // ==========================================
  // SECTION 1: COMPLAINTS
  // ==========================================

  describe('Complaints Management', () => {
    let createdComplaintId: string;

    it('1. POST /api/v1/hospital/mod/complaints - registers a new complaint and logs to mod_log', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/complaints')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          complainantType: 'attendant',
          complainantName: 'Mr. Ramesh Gupta',
          contact: '9876543210',
          category: 'billing',
          channel: 'desk',
          urgency: 'high',
          description: 'Attendant unhappy with insurance co-pay calculation and delayed discharge clearance',
          patientId: patient1.id,
          encounterId: encounterMlc.id,
          locationId: wardLocation.id,
          immediateAction: 'Explained discharge billing breakdown to attendant',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('id');
      expect(res.body.data.incidentType).toBe('complaint');
      createdComplaintId = res.body.data.id;

      // Verify DB record
      const dbRecord = await prisma.incident.findUnique({
        where: { id: createdComplaintId },
      });
      expect(dbRecord?.incidentType).toBe('complaint');
      expect((dbRecord?.complaint as any).category).toBe('billing');
      expect((dbRecord?.complaint as any).complainant_type).toBe('attendant');

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'complaint',
          linkedId: createdComplaintId,
        },
      });
      expect(logEntry).toBeTruthy();
      expect(logEntry?.title).toContain('Complaint Registered');
    });

    it('2. GET /api/v1/hospital/mod/complaints - lists complaints with filters', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/complaints?category=billing&status=reported')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);

      const found = res.body.data.items.find((c: any) => c.id === createdComplaintId);
      expect(found).toBeTruthy();
      expect(found.complaint_details.category).toBe('billing');
    });

    it('3. GET /api/v1/hospital/mod/complaints/:id - retrieves complaint details', async () => {
      const res = await request(app)
        .get(`/api/v1/hospital/mod/complaints/${createdComplaintId}`)
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(createdComplaintId);
      expect(res.body.data.complaint_details.complainant_type).toBe('attendant');
    });

    it('4. PATCH /api/v1/hospital/mod/complaints/:id/resolve - records resolution and logs to mod_log', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/mod/complaints/${createdComplaintId}/resolve`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          responseGiven: 'Provided revised bill with correct TPA co-pay waiver of INR 1500',
          satisfied: 'yes',
          status: 'resolved',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('resolved');
      expect(res.body.data.complaint.satisfied).toBe('yes');
      expect(res.body.data.complaint.resolved_at).toBeTruthy();

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'complaint',
          linkedId: createdComplaintId,
          title: { contains: 'Complaint Resolved' },
        },
      });
      expect(logEntry).toBeTruthy();
    });

    it('5. POST /api/v1/hospital/mod/complaints/:id/escalate - escalates complaint to quality or admin', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/complaints/${createdComplaintId}/escalate`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          escalateTo: 'quality',
          reason: 'Escalated to Quality Department for process review of billing communication',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.escalatedTo).toBe('quality');

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'complaint',
          linkedId: createdComplaintId,
          title: { contains: 'Complaint Escalated' },
        },
      });
      expect(logEntry).toBeTruthy();
    });
  });

  // ==========================================
  // SECTION 2: OPERATIONAL INCIDENTS
  // ==========================================

  describe('Incidents Management', () => {
    let createdIncidentId: string;

    it('6. POST /api/v1/hospital/mod/incidents - reports operational incident and logs to mod_log', async () => {
      const res = await request(app)
        .post('/api/v1/hospital/mod/incidents')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          incidentType: 'security',
          harmLevel: 'minor',
          description: 'Trespassing by unauthorized individual in ICU sterile area',
          locationId: wardLocation.id,
          departmentId: department.id,
          immediateAction: 'Security escorted individual out; door access code changed immediately',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('id');
      expect(res.body.data.incidentType).toBe('security');
      createdIncidentId = res.body.data.id;

      // Verify DB record
      const dbRecord = await prisma.incident.findUnique({
        where: { id: createdIncidentId },
      });
      expect(dbRecord?.incidentType).toBe('security');
      expect(dbRecord?.harmLevel).toBe('minor');

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'incident',
          linkedId: createdIncidentId,
        },
      });
      expect(logEntry).toBeTruthy();
      expect(logEntry?.title).toContain('Incident Reported: SECURITY');
    });

    it('7. GET /api/v1/hospital/mod/incidents - lists incidents excluding complaints', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/incidents')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const complaintsIncluded = res.body.data.items.filter((i: any) => i.incident_type === 'complaint');
      expect(complaintsIncluded.length).toBe(0);

      const found = res.body.data.items.find((i: any) => i.id === createdIncidentId);
      expect(found).toBeTruthy();
      expect(found.incident_type).toBe('security');
    });

    it('8. POST /api/v1/hospital/mod/incidents/:id/escalate - escalates incident to Admin', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/incidents/${createdIncidentId}/escalate`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          escalateTo: 'admin',
          reason: 'Escalated to Hospital Admin for biometric access hardware audit',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.escalatedTo).toBe('admin');
    });

    it('9. PATCH /api/v1/hospital/mod/incidents/:id/close - closes incident with review notes', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/mod/incidents/${createdIncidentId}/close`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reviewNotes: 'Door magnetic locks tested and verified functional. Guard reassigned to post.',
          preventiveAction: 'Quarterly sensor maintenance scheduled',
          status: 'closed',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('closed');
      expect((res.body.data.review as any).review_notes).toContain('Door magnetic locks tested');

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'incident',
          linkedId: createdIncidentId,
          title: { contains: 'Incident Closed' },
        },
      });
      expect(logEntry).toBeTruthy();
    });
  });

  // ==========================================
  // SECTION 3: SPECIAL PATIENTS (MLC, VIP, DEATHS, ABSCONDED)
  // ==========================================

  describe('Special Patients Management', () => {
    // 3.1 MLC
    it('10. GET /api/v1/hospital/mod/special-patients/mlc - lists active MLC encounters', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/special-patients/mlc')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((m: any) => m.encounter_id === encounterMlc.id);
      expect(found).toBeTruthy();
      expect(found.mlc_details.police_station).toBe('City Central Police');
    });

    it('11. PATCH /api/v1/hospital/mod/special-patients/mlc/:encounterId/intimation - updates police intimation details', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/mod/special-patients/mlc/${encounterMlc.id}/intimation`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          policeStation: 'City Central Police Station',
          officer: 'Inspector S. Verma',
          officerPhone: '9811223344',
          intimationMode: 'memo',
          reference: 'MEMO-2026/8941',
          copyFile: 's3://hms-docs/mlc/memo_8941.pdf',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.mlcDetails.reference).toBe('MEMO-2026/8941');
      expect(res.body.data.mlcDetails.officer).toBe('Inspector S. Verma');

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'police_mlc',
          linkedId: encounterMlc.id,
          title: { contains: 'Police Intimation Recorded' },
        },
      });
      expect(logEntry).toBeTruthy();
    });

    it('12. POST /api/v1/hospital/mod/special-patients/mlc/:encounterId/police-visit - records police visit', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/mlc/${encounterMlc.id}/police-visit`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          officer: 'Sub-Inspector Kumar',
          station: 'City Central Police Station',
          purpose: 'Recorded dying declaration / patient statement in presence of attending CMO',
          notes: 'Statement signed by CMO Dr. Singh',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.mlcDetails.visits.length).toBeGreaterThanOrEqual(1);

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'police_mlc',
          linkedId: encounterMlc.id,
          title: { contains: 'Police Visit Logged' },
        },
      });
      expect(logEntry).toBeTruthy();
    });

    it('13. PATCH /api/v1/hospital/mod/special-patients/mlc/:encounterId/status - updates belongings and injury cert status', async () => {
      const res = await request(app)
        .patch(`/api/v1/hospital/mod/special-patients/mlc/${encounterMlc.id}/status`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          belongingsRegisterStatus: 'in_safe',
          injuryCertificateStatus: 'drafted',
          notes: 'Belongings deposited in MOD safe #4',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.mlcDetails.belongings_register_status).toBe('in_safe');
      expect(res.body.data.mlcDetails.injury_certificate_status).toBe('drafted');
    });

    // 3.2 VIP
    it('14. GET /api/v1/hospital/mod/special-patients/vip - lists active VIP encounters', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/special-patients/vip')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((v: any) => v.encounter_id === encounterVip.id);
      expect(found).toBeTruthy();
    });

    it('15. POST /api/v1/hospital/mod/special-patients/vip/:encounterId/note - logs VIP security / operational note', async () => {
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/vip/${encounterVip.id}/note`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          note: 'Heightened security posted: 2 personal security officers at door; discreet dietary service arranged',
          securityLevel: 'heightened',
        })
        .expect(200);

      expect(res.body.success).toBe(true);

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'special_patient',
          linkedId: encounterVip.id,
          title: { contains: 'VIP Patient Note' },
        },
      });
      expect(logEntry).toBeTruthy();
    });

    // 3.3 Deaths & Mortuary Checklist
    it('16. GET /api/v1/hospital/mod/special-patients/deaths - lists in-hospital deaths', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/special-patients/deaths')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((d: any) => d.encounter_id === encounterDeceased.id);
      expect(found).toBeTruthy();
    });

    it('17. POST /api/v1/hospital/mod/special-patients/deaths/:encounterId/checklist - updates mortuary checklist', async () => {
      const now = new Date().toISOString();
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/deaths/${encounterDeceased.id}/checklist`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          deathSlipIssued: true,
          bodySentToMortuaryAt: now,
          bodyReleasedTo: 'Amit Kumar',
          relationship: 'Son',
          idVerified: true,
          releasedAt: now,
          mlcClearanceObtained: true,
          notes: 'Body released to next of kin after Aadhaar verification and mortuary register entry',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      const checklist = (res.body.data.discharge as any).mortuary_checklist;
      expect(checklist.death_slip_issued).toBe(true);
      expect(checklist.body_released_to).toBe('Amit Kumar');
      expect(checklist.id_verified).toBe(true);

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'special_patient',
          linkedId: encounterDeceased.id,
          title: { contains: 'Death / Mortuary Checklist Updated' },
        },
      });
      expect(logEntry).toBeTruthy();
    });

    // 3.4 LAMA / Absconded
    it('18. GET /api/v1/hospital/mod/special-patients/absconded - lists absconded encounters', async () => {
      const res = await request(app)
        .get('/api/v1/hospital/mod/special-patients/absconded')
        .set('Authorization', `Bearer ${modToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('items');
      const found = res.body.data.items.find((a: any) => a.encounter_id === encounterAbsconded.id);
      expect(found).toBeTruthy();
    });

    it('19. POST /api/v1/hospital/mod/special-patients/absconded/:encounterId/police-intimation - records police intimation for absconded patient', async () => {
      const now = new Date().toISOString();
      const res = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/absconded/${encounterAbsconded.id}/police-intimation`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          policeInformedAt: now,
          reference: 'POL-ABS-99128',
          officer: 'Duty Officer Sub-Inspector Rao',
          station: 'City Central Police Station',
          notes: 'Patient missing from bed since 21:00; bag and personal belongings gone; police DD entry #41 recorded',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      const report = (res.body.data.discharge as any).absconded_report;
      expect(report.reference).toBe('POL-ABS-99128');
      expect(report.station).toBe('City Central Police Station');

      // Verify MOD Log Entry
      const logEntry = await prisma.modLogEntry.findFirst({
        where: {
          hospitalId,
          entryType: 'police_mlc',
          linkedId: encounterAbsconded.id,
          title: { contains: 'Absconded Patient Police Intimated' },
        },
      });
      expect(logEntry).toBeTruthy();
    });
  });

  // ==========================================
  // SECTION 4: ACCESS CONTROL & ROUTE ALIASES
  // ==========================================

  describe('Access Control & Route Aliases', () => {
    it('20. Enforces 403 NOT_MOD_ON_DUTY on complaints write endpoints when caller is not on duty, and FORBIDDEN for non-MOD role', async () => {
      // Non-duty MOD -> NOT_MOD_ON_DUTY
      const resNonDuty = await request(app)
        .post('/api/v1/hospital/mod/complaints')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({
          complainantType: 'attendant',
          complainantName: 'Unauthorized Attendant',
          category: 'care',
          description: 'Non-duty complaint attempt',
        });
      expect(resNonDuty.status).toBe(403);
      expect(resNonDuty.body.code).toBe('NOT_MOD_ON_DUTY');

      // Doctor without MOD permission -> FORBIDDEN
      const resForbidden = await request(app)
        .post('/api/v1/hospital/mod/complaints')
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({
          complainantType: 'attendant',
          complainantName: 'Doctor Attendant',
          category: 'care',
          description: 'Doctor complaint attempt',
        });
      expect(resForbidden.status).toBe(403);
      expect(resForbidden.body.code).toBe('FORBIDDEN');
    });

    it('21. Enforces 403 NOT_MOD_ON_DUTY on incidents write endpoints when caller is not on duty, and FORBIDDEN for non-MOD role', async () => {
      const resNonDuty = await request(app)
        .post('/api/v1/hospital/mod/incidents')
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({
          incidentType: 'security',
          description: 'Non-duty incident attempt',
        });
      expect(resNonDuty.status).toBe(403);
      expect(resNonDuty.body.code).toBe('NOT_MOD_ON_DUTY');

      const resForbidden = await request(app)
        .post('/api/v1/hospital/mod/incidents')
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({
          incidentType: 'security',
          description: 'Doctor incident attempt',
        });
      expect(resForbidden.status).toBe(403);
      expect(resForbidden.body.code).toBe('FORBIDDEN');
    });

    it('22. Enforces 403 NOT_MOD_ON_DUTY on special patients write endpoints when caller is not on duty, and FORBIDDEN for non-MOD role', async () => {
      const resNonDuty = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/vip/${encounterVip.id}/note`)
        .set('Authorization', `Bearer ${nonDutyModToken}`)
        .send({
          note: 'Non-duty note attempt',
          securityLevel: 'standard',
        });
      expect(resNonDuty.status).toBe(403);
      expect(resNonDuty.body.code).toBe('NOT_MOD_ON_DUTY');

      const resForbidden = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/vip/${encounterVip.id}/note`)
        .set('Authorization', `Bearer ${nonModToken}`)
        .send({
          note: 'Doctor note attempt',
          securityLevel: 'standard',
        });
      expect(resForbidden.status).toBe(403);
      expect(resForbidden.body.code).toBe('FORBIDDEN');
    });

    it('23. Verifies POST aliases for complaint resolve, incident close/review, and MLC intimation/status', async () => {
      // 1. Complaint registration & POST resolve
      const cRes = await request(app)
        .post('/api/v1/hospital/mod/complaints')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          complainantType: 'patient',
          complainantName: 'Alias Test Patient',
          category: 'food',
          description: 'Food was delivered cold to the room',
        });
      expect(cRes.status).toBe(200);

      const resolveRes = await request(app)
        .post(`/api/v1/hospital/mod/complaints/${cRes.body.data.id}/resolve`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          responseGiven: 'Fresh hot meal delivered immediately with apology',
          satisfied: 'yes',
          status: 'resolved',
        });
      expect(resolveRes.status).toBe(200);
      expect(resolveRes.body.data.status).toBe('resolved');

      // 2. Incident report & POST /review alias
      const incRes = await request(app)
        .post('/api/v1/hospital/mod/incidents')
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          incidentType: 'equipment_failure',
          description: 'Suction apparatus malfunction in Ward 5',
          harmLevel: 'none',
        });
      expect(incRes.status).toBe(200);

      const reviewRes = await request(app)
        .post(`/api/v1/hospital/mod/incidents/${incRes.body.data.id}/review`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          reviewNotes: 'Biomedical engineering replaced pump; tested and certified working',
          status: 'resolved',
        });
      expect(reviewRes.status).toBe(200);
      expect(reviewRes.body.data.status).toBe('resolved');

      // 3. Special Patients MLC POST /intimation and POST /status aliases
      const intimationRes = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/mlc/${encounterMlc.id}/intimation`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          policeStation: 'City South Police Post',
          officer: 'ASI Sharma',
          intimationMode: 'phone',
        });
      expect(intimationRes.status).toBe(200);
      expect(intimationRes.body.data.mlcDetails.police_station).toBe('City South Police Post');

      const statusRes = await request(app)
        .post(`/api/v1/hospital/mod/special-patients/mlc/${encounterMlc.id}/status`)
        .set('Authorization', `Bearer ${modToken}`)
        .send({
          belongingsRegisterStatus: 'handed_to_police',
          injuryCertificateStatus: 'issued_to_police',
        });
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.data.mlcDetails.belongings_register_status).toBe('handed_to_police');
    });
  });
});
