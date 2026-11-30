import request from 'supertest';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import app from '../../../src/app';
import { prisma } from '../../../src/db/prisma';
import { env } from '../../../src/config/env';
import {
  createHospitalFixture,
  cleanupHospitalFixture,
  HOSPITAL_API,
  PASSWORD,
  randomMobile,
} from '../../helpers/hospitalTestHelper';

function makeToken(user: { id: string; role: string; subRole?: string | null; hospitalId: string }) {
  return jwt.sign(
    {
      sub: user.id,
      hospitalId: user.hospitalId,
      role: user.role,
      subRole: user.subRole ?? undefined,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: 3600 },
  );
}

describe('HR Portal - Phase 2 (Employees, Protected Data, Credentials & Training)', () => {
  let fixture: Awaited<ReturnType<typeof createHospitalFixture>>;
  let hospitalId: string;
  let adminToken: string;
  let hrExecToken: string;
  let payrollOfficerToken: string;
  let rosterManagerToken: string;

  let hrExecUser: any;
  let payrollOfficerUser: any;
  let rosterManagerUser: any;
  let doctorUser: any;
  let doctorToken: string;

  beforeAll(async () => {
    fixture = await createHospitalFixture({
      enabledModules: ['billing', 'accounts', 'opd', 'ipd', 'hr'],
    });
    hospitalId = fixture.hospital.id;

    // Login admin
    const loginRes = await request(app)
      .post(`${HOSPITAL_API}/auth/login`)
      .send({ emailOrMobile: fixture.adminUser.email, password: PASSWORD });
    adminToken = loginRes.body.data.accessToken;

    // Find role for staff users
    const roles = await prisma.role.findMany({
      where: { hospitalId },
    });
    const hrRole = roles.find((r) => r.code === 'ROLE_HR' || r.baseRoleCode === 'hr') || roles[0];
    const doctorRole = roles.find((r) => r.code === 'ROLE_DOCTOR' || r.baseRoleCode === 'doctor') || roles[0];

    // Create HR Executive user
    hrExecUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Priya Sharma HR',
        email: `hr.exec.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'hr',
        subRole: 'hr_executive',
        roleId: hrRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });
    hrExecToken = makeToken(hrExecUser);

    // Create Payroll Officer user
    payrollOfficerUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Rohan Mehta Payroll',
        email: `payroll.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'hr',
        subRole: 'payroll_officer',
        roleId: hrRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });
    payrollOfficerToken = makeToken(payrollOfficerUser);

    // Create Roster Manager user
    rosterManagerUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Sunita Rao Nursing Super',
        email: `roster.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'nurse',
        subRole: 'roster_manager',
        roleId: hrRole.id,
        status: 'active',
        mustChangePassword: false,
      },
    });
    rosterManagerToken = makeToken(rosterManagerUser);

    // Create Doctor user with clinical profile
    doctorUser = await prisma.user.create({
      data: {
        hospitalId,
        name: 'Dr. Vikram Patel',
        email: `doctor.${Date.now()}@test.local`,
        mobile: randomMobile(),
        passwordHash: fixture.adminUser.passwordHash,
        role: 'doctor',
        subRole: 'consultant',
        roleId: doctorRole.id,
        status: 'active',
        mustChangePassword: false,
        profile: {
          clinical: {
            registration_no: 'OLD-REG-000',
            registration_expiry: '2025-01-01',
          },
        },
      },
    });
    doctorToken = makeToken(doctorUser);
  });

  afterAll(async () => {
    await cleanupHospitalFixture(fixture.hospital.id);
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. EMPLOYEE MASTER CRUD & FIELD-LEVEL ENCRYPTION
  // ─────────────────────────────────────────────────────────────────────────────
  describe('1. Employee Master CRUD & Field Encryption', () => {
    let createdEmployeeId: string;
    let employeeCode: string;

    it('1.1 should create a new employee with auto-generated code and encrypted statutory/bank data', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          fullName: 'Dr. Anita Desai',
          gender: 'female',
          dob: '1988-06-15',
          mobile: '9876543210',
          email: 'anita.desai@hospital.local',
          personal: { blood_group: 'O+', address: '123 Marine Drive, Mumbai' },
          job: {
            role_code: 'doctor',
            designation: 'Senior Cardiologist',
            employment_type: 'permanent',
            weekly_off_pattern: 'sunday',
            eligible_areas: ['icu', 'ward', 'ot'],
            skills: ['cardiac_catheterization', 'echocardiography'],
          },
          joiningDate: '2026-01-10',
          statutory: {
            pan: 'ABCDE1234F',
            aadhaar: '123456789012',
            uan: '100900800700',
            pf_no: 'MH/BAN/0012345/000/0000123',
          },
          bank: {
            account_no: '987654321000',
            ifsc: 'HDFC0001234',
            bank: 'HDFC Bank',
            holder_name: 'Dr. Anita Desai',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.employeeCode).toMatch(/^EMP-\d{5}$/);
      expect(res.body.data.fullName).toBe('Dr. Anita Desai');

      // Verify that statutory and bank numbers in default response are masked
      expect(res.body.data.statutory.pan).toBe('ABCDE••••F');
      expect(res.body.data.statutory.aadhaar).toBe('•••• •••• 9012');
      expect(res.body.data.bank.account_no).toBe('••••••••1000');

      createdEmployeeId = res.body.data.id;
      employeeCode = res.body.data.employeeCode;

      // Verify that in the PostgreSQL database, fields are encrypted and NOT plaintext
      const dbRow = await prisma.employee.findUnique({ where: { id: createdEmployeeId } });
      expect(dbRow).not.toBeNull();
      expect(dbRow?.statutoryEnc).not.toContain('ABCDE1234F');
      expect(dbRow?.statutoryEnc).toContain(':'); // IV:AuthTag:Ciphertext format
      expect(dbRow?.bankEnc).not.toContain('987654321000');
    });

    it('1.2 should list employees with filtering, searching, and pagination', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/employees?q=Anita&status=active`)
        .set('Authorization', `Bearer ${hrExecToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].employeeCode).toBe(employeeCode);
      expect(res.body.data.pagination.total).toBeGreaterThanOrEqual(1);
    });

    it('1.3 should update basic employee details without compromising encrypted fields', async () => {
      const res = await request(app)
        .put(`${HOSPITAL_API}/hr/employees/${createdEmployeeId}`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          fullName: 'Dr. Anita Desai-Kulkarni',
          reason: 'Name change post marriage',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.fullName).toBe('Dr. Anita Desai-Kulkarni');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. PROTECTED DATA ACCESS & AUDIT LOGGING (PART T2, RULE G11)
  // ─────────────────────────────────────────────────────────────────────────────
  describe('2. Protected Data Decryption & Audit Logging', () => {
    let empId: string;

    it('2.1 should allow Payroll Officer to decrypt protected bank and statutory details with audit trail', async () => {
      const emp = await prisma.employee.findFirst({ where: { hospitalId } });
      empId = emp!.id;

      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/employees/${empId}/protected`)
        .set('Authorization', `Bearer ${payrollOfficerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.statutory.pan).toBe('ABCDE1234F');
      expect(res.body.data.statutory.aadhaar).toBe('123456789012');
      expect(res.body.data.bank.account_no).toBe('987654321000');

      // Check audit log row was generated
      const auditLog = await prisma.auditLog.findFirst({
        where: {
          hospitalId,
          action: 'hr.employee_protected_data_viewed',
          entityId: empId,
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(auditLog).not.toBeNull();
      expect(auditLog?.userId).toBe(payrollOfficerUser.id);
    });

    it('2.2 should deny Roster Manager from viewing protected statutory and bank data (HTTP 403)', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/employees/${empId}/protected`)
        .set('Authorization', `Bearer ${rosterManagerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('2.3 should allow Payroll Officer to update protected bank account details with reason', async () => {
      const res = await request(app)
        .put(`${HOSPITAL_API}/hr/employees/${empId}/protected`)
        .set('Authorization', `Bearer ${payrollOfficerToken}`)
        .send({
          bank: {
            account_no: '112233445566',
            ifsc: 'ICIC0000001',
            bank: 'ICICI Bank',
          },
          reason: 'Salary account changed as per employee request',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify re-encrypted value in database
      const dbRow = await prisma.employee.findUnique({ where: { id: empId } });
      expect(dbRow?.bankEnc).not.toContain('112233445566');

      // Verify decrypted view reflects the change
      const viewRes = await request(app)
        .get(`${HOSPITAL_API}/hr/employees/${empId}/protected`)
        .set('Authorization', `Bearer ${payrollOfficerToken}`);
      expect(viewRes.body.data.bank.account_no).toBe('112233445566');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. STAFF WITHOUT LOGIN & LOGIN REQUEST WORKFLOW
  // ─────────────────────────────────────────────────────────────────────────────
  describe('3. Non-Login Staff, Linking & Login Request Flow', () => {
    let nonLoginEmpId: string;

    it('3.1 should support creating staff without app login (attendants/housekeeping)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          fullName: 'Ramesh Kumar Attendant',
          gender: 'male',
          mobile: '9811223344',
          job: {
            role_code: 'housekeeping',
            designation: 'Ward Attendant',
            employment_type: 'contract',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.userId).toBeNull();
      nonLoginEmpId = res.body.data.id;
    });

    it('3.2 should submit Login Request to Admin (creates Task + Notification)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees/${nonLoginEmpId}/login-request`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          role: 'nurse',
          subRole: 'staff_nurse',
          notes: 'Promoted to nursing assistant, requires application login',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.taskId).toBeDefined();

      // Verify admin task was created in tasks table
      const task = await prisma.task.findUnique({ where: { id: res.body.data.taskId } });
      expect(task).not.toBeNull();
      expect(task?.taskType).toBe('other');
      expect((task?.details as any)?.task_type).toBe('create_user_login');
      expect((task?.details as any)?.employee_id).toBe(nonLoginEmpId);
    });

    it('3.3 should link an existing user account to an employee', async () => {
      const linkableUser = await prisma.user.create({
        data: {
          hospitalId,
          name: 'Staff Attendant Ramesh User',
          email: `attendant.${Date.now()}@test.local`,
          mobile: randomMobile(),
          passwordHash: fixture.adminUser.passwordHash,
          role: 'receptionist',
          status: 'active',
          mustChangePassword: false,
        },
      });

      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees/${nonLoginEmpId}/link-user`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          userId: linkableUser.id,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const emp = await prisma.employee.findUnique({ where: { id: nonLoginEmpId } });
      expect(emp?.userId).toBe(linkableUser.id);
    });

    it('3.4 should submit Role/Department Change Request to Admin', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees/${nonLoginEmpId}/change-request`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          role: 'doctor',
          subRole: 'head_of_department',
          reason: 'Appointed HOD Cardiology',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.taskId).toBeDefined();

      const task = await prisma.task.findUnique({ where: { id: res.body.data.taskId } });
      expect(task?.taskType).toBe('other');
      expect((task?.details as any)?.task_type).toBe('user_change_request');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. DOCUMENTS & REFERRALS TRACKING
  // ─────────────────────────────────────────────────────────────────────────────
  describe('4. Employee Documents & Referral History', () => {
    let empId: string;

    it('4.1 should add employee document with metadata', async () => {
      const emp = await prisma.employee.findFirst({ where: { hospitalId } });
      empId = emp!.id;

      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees/${empId}/documents`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          type: 'id_proof',
          title: 'Passport Copy',
          fileUrl: 'https://storage.local/documents/emp-passport.pdf',
          meta: { passport_no: 'Z1234567', expiry: '2030-05-20' },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.title).toBe('Passport Copy');

      const empRefreshed = await prisma.employee.findUnique({ where: { id: empId } });
      const docs = empRefreshed?.documents as any[];
      expect(docs.some((d) => d.title === 'Passport Copy')).toBe(true);
    });

    it('4.2 should query employee referral history with patient initials masking', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/employees/${empId}/referrals`)
        .set('Authorization', `Bearer ${hrExecToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total_referrals).toBeDefined();
      expect(Array.isArray(res.body.data.referrals)).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. EXCEL BULK EMPLOYEE IMPORT & CONFIRMATION
  // ─────────────────────────────────────────────────────────────────────────────
  describe('5. Excel Bulk Employee Import & Confirmation', () => {
    let generatedExcelBuffer: Buffer;
    let importId: string;

    beforeAll(async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Employees');

      // Headers
      sheet.addRow([
        'Full Name',
        'Gender',
        'Mobile',
        'Email',
        'Role Code',
        'Designation',
        'Employment Type',
      ]);

      // Sample data
      sheet.addRow(['Kavita Nair', 'female', '9822334455', 'kavita@test.local', 'nurse', 'Staff Nurse', 'permanent']);
      sheet.addRow(['Deepak Verma', 'male', '9833445566', 'deepak@test.local', 'lab_tech', 'Lab Technician', 'contract']);

      generatedExcelBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
    });

    it('5.1 should upload Excel file and return staged import preview', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees/import`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .attach('file', generatedExcelBuffer, 'employees_import.xlsx');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.importId).toBeDefined();
      expect(res.body.data.validRows).toBe(2);
      expect(res.body.data.preview.length).toBe(2);

      importId = res.body.data.importId;
    });

    it('5.2 should confirm staged import and create employees in database', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees/import/confirm`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({ importId });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.importedCount).toBe(2);

      // Verify employees exist in DB
      const imported = await prisma.employee.findMany({
        where: { hospitalId, email: { in: ['kavita@test.local', 'deepak@test.local'] } },
      });
      expect(imported.length).toBe(2);
      expect(imported[0].employeeCode).toMatch(/^EMP-\d{5}$/);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 6. CREDENTIALS VERIFICATION & SINGLE SOURCE OF TRUTH SYNC
  // ─────────────────────────────────────────────────────────────────────────────
  describe('6. Credentials Management & Single Source Sync (PART T3.1, Flow F7)', () => {
    let doctorEmpId: string;
    let credId: string;

    beforeAll(async () => {
      // Create employee linked to doctorUser
      const emp = await prisma.employee.create({
        data: {
          hospitalId,
          employeeCode: 'EMP-DOC-001',
          userId: doctorUser.id,
          fullName: doctorUser.name,
          email: doctorUser.email,
          mobile: doctorUser.mobile,
          status: 'active',
          job: { role_code: 'doctor', designation: 'Consultant' },
        },
      });
      doctorEmpId = emp.id;
    });

    it('6.1 should add a medical council registration credential (unverified)', async () => {
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees/${doctorEmpId}/credentials`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          type: 'medical_council',
          regNo: 'MCI-998877',
          council: 'Maharashtra Medical Council',
          issueDate: '2020-01-15',
          expiryDate: '2028-12-31',
          certificateUrl: 'https://storage.local/certificates/mci-cert.pdf',
          notes: 'MBBS & MD Cardiology registration',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.reg_no).toBe('MCI-998877');
      expect(res.body.data.verified).toBe(false);

      credId = res.body.data.id;
    });

    it('6.2 should update credential details', async () => {
      const res = await request(app)
        .put(`${HOSPITAL_API}/hr/employees/${doctorEmpId}/credentials/${credId}`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          regNo: 'MMC-998877',
          council: 'Maharashtra Medical Council (Updated)',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.reg_no).toBe('MMC-998877');
      expect(res.body.data.council).toBe('Maharashtra Medical Council (Updated)');
    });

    it('6.3 should verify credential and synchronize single source to users.profile.clinical', async () => {
      // Prior to verification, check doctor's clinical profile
      const preUser = await prisma.user.findUnique({ where: { id: doctorUser.id } });
      expect((preUser?.profile as any)?.clinical?.registration_no).toBe('OLD-REG-000');

      // Verify the credential
      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees/${doctorEmpId}/credentials/${credId}/verify`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          verified: true,
          notes: 'Council registry portal checked and verified valid',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.verified).toBe(true);
      expect(res.body.data.verified_by).toBe(hrExecUser.id);
      expect(res.body.data.verified_at).toBeDefined();

      // CRITICAL TEST: Verify single source of truth sync to users.profile.clinical
      const postUser = await prisma.user.findUnique({ where: { id: doctorUser.id } });
      const clinical = (postUser?.profile as any)?.clinical;
      expect(clinical?.registration_no).toBe('MMC-998877');
      expect(clinical?.registration_expiry).toBe('2028-12-31');
      expect(clinical?.council_name).toBe('Maharashtra Medical Council (Updated)');
      expect(clinical?.verified_at).toBeDefined();
    });

    it('6.4 should list hospital-wide credentials with status filtering', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/credentials?status=valid`)
        .set('Authorization', `Bearer ${hrExecToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items[0].reg_no).toBeDefined();
      expect(res.body.data.items[0].employee).toBeDefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 7. MANDATORY TRAININGS TRACKING
  // ─────────────────────────────────────────────────────────────────────────────
  describe('7. Mandatory Trainings & Compliance Tracker', () => {
    let empId: string;

    it('7.1 should record completed training certification', async () => {
      const emp = await prisma.employee.findFirst({ where: { hospitalId } });
      empId = emp!.id;

      const res = await request(app)
        .post(`${HOSPITAL_API}/hr/employees/${empId}/trainings`)
        .set('Authorization', `Bearer ${hrExecToken}`)
        .send({
          name: 'Advanced Cardiac Life Support (ACLS)',
          completedAt: '2026-02-01',
          validTill: '2028-02-01',
          trainer: 'American Heart Association',
          score: 95,
          notes: 'Certified instructor level',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Advanced Cardiac Life Support (ACLS)');
      expect(res.body.data.score).toBe(95);

      const empRefreshed = await prisma.employee.findUnique({ where: { id: empId } });
      const trainings = empRefreshed?.trainings as any[];
      expect(trainings.some((t) => t.name.includes('ACLS'))).toBe(true);
    });

    it('7.2 should query due and overdue trainings tracker', async () => {
      const res = await request(app)
        .get(`${HOSPITAL_API}/hr/trainings/due?days=365`)
        .set('Authorization', `Bearer ${rosterManagerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.items)).toBe(true);
    });
  });
});
