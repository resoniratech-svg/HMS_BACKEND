import { PrismaClient } from '@prisma/client';
import { hashPassword, hashRefreshToken } from '../src/utils/crypto';

const prisma = new PrismaClient();

export const MOD_TEST_IDS = {
  HOSPITAL_ID: 'c0000000-0000-4000-8000-000000000000',
  BRANCH_ID: 'c0000000-0000-4000-8000-000000000800',

  // Users
  USER_MOD: 'c0000000-0000-4000-8000-000000000111',
  USER_ADMIN: 'c0000000-0000-4000-8000-000000000112',
  USER_RECEPTION: 'c0000000-0000-4000-8000-000000000113',
  DUTY_DOC: 'c0000000-0000-4000-8000-000000000201',
  CONSULTANT: 'c0000000-0000-4000-8000-000000000202',
  CHARGE_NURSE: 'c0000000-0000-4000-8000-000000000203',
  ACTING_MOD: 'c0000000-0000-4000-8000-000000000204',
  PREV_MOD: 'c0000000-0000-4000-8000-000000000205',
  USER_NURSE_REPLACE: 'c0000000-0000-4000-8000-000000000711',
  USER_NURSE_MOVE: 'c0000000-0000-4000-8000-000000000712',
  USER_MARKETING_EXEC: 'c0000000-0000-4000-8000-000000000114',
  USER_MARKETING_MGR: 'c0000000-0000-4000-8000-000000000115',

  // Shifts & Handovers
  SHIFT: 'c0000000-0000-4000-8000-000000000001',
  HANDOVER_IN: 'c0000000-0000-4000-8000-000000000c01',
  HANDOVER_OUT: 'c0000000-0000-4000-8000-000000000c02',

  // Alerts
  ALERT: 'c0000000-0000-4000-8000-000000000101',
  ALERT2: 'c0000000-0000-4000-8000-000000000102',

  // Locations / Wards
  WARD3: 'c0000000-0000-4000-8000-000000000801',
  WARD2: 'c0000000-0000-4000-8000-000000000802',
  ICU: 'c0000000-0000-4000-8000-000000000803',
  EMERGENCY: 'c0000000-0000-4000-8000-000000000804',

  // Beds
  BED: 'c0000000-0000-4000-8000-000000000301',
  BED_BLOCKED: 'c0000000-0000-4000-8000-000000000302',
  SURGE1: 'c0000000-0000-4000-8000-000000000303',
  SURGE2: 'c0000000-0000-4000-8000-000000000304',
  BED_REPAIR: 'c0000000-0000-4000-8000-000000000305',
  BED_ICU: 'c0000000-0000-4000-8000-000000000306',
  BED_RESERVED: 'c0000000-0000-4000-8000-000000000307',

  // Encounters
  ENC_ICU: 'c0000000-0000-4000-8000-000000000401',
  ENC_MLC: 'c0000000-0000-4000-8000-000000000402',
  ENC_VIP: 'c0000000-0000-4000-8000-000000000403',
  ENC_DEATH: 'c0000000-0000-4000-8000-000000000404',
  ENC_ABSC: 'c0000000-0000-4000-8000-000000000405',
  ENC_DISCH: 'c0000000-0000-4000-8000-000000000406',

  // Patients
  PAT_VIP: 'c0000000-0000-4000-8000-000000000501',
  PAT_MLC: 'c0000000-0000-4000-8000-000000000502',
  PAT_DEATH: 'c0000000-0000-4000-8000-000000000503',
  PAT_ABSC: 'c0000000-0000-4000-8000-000000000504',
  PAT_DISCH: 'c0000000-0000-4000-8000-000000000505',
  PAT_ICU: 'c0000000-0000-4000-8000-000000000506',

  // Rosters
  ROSTER_MOD: 'c0000000-0000-4000-8000-000000000600',
  ROSTER: 'c0000000-0000-4000-8000-000000000601',
  ROSTER_DOC: 'c0000000-0000-4000-8000-000000000602',
  ROSTER_CONSULTANT: 'c0000000-0000-4000-8000-000000000603',
  ROSTER_MOVE: 'c0000000-0000-4000-8000-000000000604',
  ROSTER_ALIAS: 'c0000000-0000-4000-8000-000000000605',
  ROSTER_MOVE_ALIAS: 'c0000000-0000-4000-8000-000000000606',

  // Employees
  EMP_REPLACE: 'c0000000-0000-4000-8000-000000000701',
  EMP_MOVE: 'c0000000-0000-4000-8000-000000000702',
  EMP_REPLACE_ALIAS: 'c0000000-0000-4000-8000-000000000703',
  EMP_MOVE_ALIAS: 'c0000000-0000-4000-8000-000000000704',

  // Department
  DEPT: 'c0000000-0000-4000-8000-000000000901',

  // Approvals
  APPROVAL: 'c0000000-0000-4000-8000-000000000a01',
  APPROVAL2: 'c0000000-0000-4000-8000-000000000a02',
  APPROVAL3: 'c0000000-0000-4000-8000-000000000a03',
  APPROVAL4: 'c0000000-0000-4000-8000-000000000a04',

  // Complaints & Incidents
  COMPLAINT: 'c0000000-0000-4000-8000-000000000b01',
  INCIDENT: 'c0000000-0000-4000-8000-000000000b02',

  // Log Entries
  CODE_ENTRY: 1201n,
  DIVERSION_ENTRY: 1202n,
  EMODE_ENTRY: 1203n,
};

export async function seedModTestData() {
  console.log('🚀 Seeding MOD Postman test dataset for Sunrise Hospital...');
  const { HOSPITAL_ID, BRANCH_ID } = MOD_TEST_IDS;

  // 1. Ensure Plan exists
  let plan = await prisma.plan.findFirst({
    where: { code: 'PREMIUM' },
  });
  if (!plan) {
    plan = await prisma.plan.create({
      data: {
        name: 'Premium Hospital Plan',
        code: 'PREMIUM',
        priceMonthly: 19999,
        priceYearly: 199999,
        trialDays: 30,
        modules: [
          'dashboard', 'registration', 'opd', 'ipd', 'billing', 'pharmacy',
          'inventory', 'laboratory', 'radiology', 'ot', 'emergency', 'nursing', 'icu_nicu',
          'mrd', 'housekeeping', 'teleconsult', 'blood_bank', 'asset_management',
          'insurance', 'marketing', 'reports', 'settings', 'hr', 'hr_payroll', 'mod_operations',
        ],
        maxUsers: 500,
        maxBeds: 200,
        maxBranches: 3,
        storageGb: 250,
        smsCredits: 25000,
      },
    });
  }

  // 2. Upsert Sunrise Hospital
  await prisma.hospital.upsert({
    where: { id: HOSPITAL_ID },
    create: {
      id: HOSPITAL_ID,
      code: 'SUNRISE',
      name: 'Sunrise Super Speciality Hospital',
      legalName: 'Sunrise Super Speciality Hospital Pvt Ltd',
      hospitalType: 'multi_speciality',
      email: 'admin@sunrisehospital.in',
      phone: '9876543210',
      addressLine1: 'Road No 12, Banjara Hills',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500034',
      subdomain: 'sunrise',
      status: 'active',
      planId: plan.id,
      billingCycle: 'monthly',
      limits: {
        max_users: 500,
        max_beds: 200,
        max_branches: 3,
        storage_gb: 250,
        sms_credits: 25000,
      },
      enabledModules: [
        'dashboard', 'registration', 'opd', 'ipd', 'billing', 'pharmacy',
        'inventory', 'laboratory', 'radiology', 'ot', 'emergency', 'nursing', 'icu_nicu',
        'mrd', 'housekeeping', 'insurance', 'reports', 'settings', 'hr', 'mod_operations',
      ],
    },
    update: {
      status: 'active',
      planId: plan.id,
      billingCycle: 'monthly',
      limits: {
        max_users: 500,
        max_beds: 200,
        max_branches: 3,
        storage_gb: 250,
        sms_credits: 25000,
      },
      enabledModules: [
        'dashboard', 'registration', 'opd', 'ipd', 'billing', 'pharmacy',
        'inventory', 'laboratory', 'radiology', 'ot', 'emergency', 'nursing', 'icu_nicu',
        'mrd', 'housekeeping', 'insurance', 'reports', 'settings', 'hr', 'mod_operations',
      ],
    },
  });

  // Bootstrap default settings and roles
  const { bootstrapHospital } = await import('../src/modules/hospital/common/bootstrap');
  await bootstrapHospital(HOSPITAL_ID);

  // 3. Find or ensure Roles for Sunrise Hospital
  const findRole = async (codes: string[], fallbackBase: string) => {
    let r = await prisma.role.findFirst({
      where: {
        hospitalId: HOSPITAL_ID,
        OR: codes.map((c) => ({ code: c })),
      },
    });
    if (!r) {
      r = await prisma.role.create({
        data: {
          hospitalId: HOSPITAL_ID,
          code: codes[0],
          name: fallbackBase.replace(/_/g, ' ').toUpperCase(),
          baseRoleCode: fallbackBase,
          permissions: { [fallbackBase]: { view: true, create: true, edit: true, delete: true }, mod_operations: { view: true, create: true, edit: true, delete: true } } as any,
          status: 'active',
        },
      });
    }
    return r.id;
  };

  const modRoleId = await findRole(['ROLE_MANAGER_ON_DUTY', 'manager_on_duty'], 'manager_on_duty');
  const adminRoleId = await findRole(['ROLE_HOSPITAL_ADMIN', 'hospital_admin'], 'hospital_admin');
  const recepRoleId = await findRole(['ROLE_RECEPTIONIST', 'receptionist'], 'receptionist');
  const docRoleId = await findRole(['ROLE_DOCTOR', 'doctor'], 'doctor');
  const nurseRoleId = await findRole(['ROLE_NURSE', 'nurse'], 'nurse');

  const roles = {
    ROLE_MANAGER_ON_DUTY: modRoleId,
    ROLE_HOSPITAL_ADMIN: adminRoleId,
    ROLE_RECEPTIONIST: recepRoleId,
    ROLE_DOCTOR: docRoleId,
    ROLE_NURSE: nurseRoleId,
  };

  // 4. Idempotent cleanup of old test records in Sunrise Hospital
  console.log('🧹 Cleaning up prior test data in Sunrise Hospital...');
  await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries DISABLE TRIGGER trg_mod_log_append_only;');
  await prisma.$executeRawUnsafe(`DELETE FROM mod_log_entries WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM alerts WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM incidents WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM notifications WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM tasks WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM access_grants WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`UPDATE mod_shifts SET incoming_handover_id = NULL, outgoing_handover_id = NULL WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM mod_shifts WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM handovers WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM approvals WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM duty_roster WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM encounter_locations WHERE encounter_id IN (SELECT id FROM encounters WHERE hospital_id = '${HOSPITAL_ID}');`);
  await prisma.$executeRawUnsafe(`DELETE FROM encounters WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM patients WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM locations WHERE hospital_id = '${HOSPITAL_ID}' AND location_type = 'bed';`);
  await prisma.$executeRawUnsafe(`DELETE FROM locations WHERE hospital_id = '${HOSPITAL_ID}' AND location_type = 'room';`);
  await prisma.$executeRawUnsafe(`DELETE FROM locations WHERE hospital_id = '${HOSPITAL_ID}' AND location_type = 'ward';`);
  await prisma.$executeRawUnsafe(`DELETE FROM locations WHERE hospital_id = '${HOSPITAL_ID}' AND location_type = 'branch';`);
  await prisma.$executeRawUnsafe(`DELETE FROM departments WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM employees WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe(`DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE hospital_id = '${HOSPITAL_ID}');`);
  await prisma.$executeRawUnsafe(`DELETE FROM users WHERE hospital_id = '${HOSPITAL_ID}';`);
  await prisma.$executeRawUnsafe('ALTER TABLE mod_log_entries ENABLE TRIGGER trg_mod_log_append_only;');

  // 5. Seed Users
  console.log('👤 Seeding Users & Credentials...');
  const usersToSeed = [
    {
      id: MOD_TEST_IDS.USER_MOD,
      email: 'mod.night@sunrisehospital.in',
      name: 'Dr. Sameer Joshi (MOD)',
      mobile: '9800000001',
      role: 'manager_on_duty',
      subRole: 'shift_mod',
      roleId: roles['ROLE_MANAGER_ON_DUTY'],
      password: 'Mod@12345',
    },
    {
      id: MOD_TEST_IDS.USER_ADMIN,
      email: 'admin@sunrisehospital.in',
      name: 'Dr. Radhika Sen (Medical Director)',
      mobile: '9800000002',
      role: 'hospital_admin',
      roleId: roles['ROLE_HOSPITAL_ADMIN'],
      password: 'Admin@12345',
    },
    {
      id: MOD_TEST_IDS.USER_RECEPTION,
      email: 'reception1@sunrisehospital.in',
      name: 'Kavita Deshmukh (Front Desk)',
      mobile: '9800000003',
      role: 'receptionist',
      roleId: roles['ROLE_RECEPTIONIST'],
      password: 'Recep@12345',
    },
    {
      id: MOD_TEST_IDS.DUTY_DOC,
      email: 'duty.doc@sunrisehospital.in',
      name: 'Dr. Rohan Mehra (Duty Doctor)',
      mobile: '9800000004',
      role: 'doctor',
      subRole: 'duty_doctor',
      roleId: roles['ROLE_DOCTOR'],
      password: 'Doc@12345',
    },
    {
      id: MOD_TEST_IDS.CONSULTANT,
      email: 'consultant.surg@sunrisehospital.in',
      name: 'Dr. Vikramaditya Roy (Chief Surgeon)',
      mobile: '9800000005',
      role: 'doctor',
      subRole: 'consultant',
      roleId: roles['ROLE_DOCTOR'],
      password: 'Doc@12345',
    },
    {
      id: MOD_TEST_IDS.CHARGE_NURSE,
      email: 'charge.nurse@sunrisehospital.in',
      name: 'Sister Mary Fernandez (Charge Nurse)',
      mobile: '9800000006',
      role: 'nurse',
      subRole: 'charge_nurse',
      roleId: roles['ROLE_NURSE'],
      password: 'Nurse@12345',
    },
    {
      id: MOD_TEST_IDS.ACTING_MOD,
      email: 'acting.mod@sunrisehospital.in',
      name: 'Dr. Alok Verma (Standby MOD)',
      mobile: '9800000007',
      role: 'manager_on_duty',
      subRole: 'shift_mod',
      roleId: roles['ROLE_MANAGER_ON_DUTY'],
      password: 'Mod@12345',
    },
    {
      id: MOD_TEST_IDS.PREV_MOD,
      email: 'prev.mod@sunrisehospital.in',
      name: 'Dr. Sneha Patil (Previous Shift MOD)',
      mobile: '9800000008',
      role: 'manager_on_duty',
      subRole: 'shift_mod',
      roleId: roles['ROLE_MANAGER_ON_DUTY'],
      password: 'Mod@12345',
    },
    {
      id: MOD_TEST_IDS.USER_NURSE_REPLACE,
      email: 'nurse.priya@sunrisehospital.in',
      name: 'Nurse Priya Sharma (On-Call)',
      mobile: '9800000009',
      role: 'nurse',
      roleId: roles['ROLE_NURSE'],
      password: 'Nurse@12345',
    },
    {
      id: MOD_TEST_IDS.USER_NURSE_MOVE,
      email: 'nurse.suresh@sunrisehospital.in',
      name: 'Nurse Suresh Kumar (Ward 2)',
      mobile: '9800000010',
      role: 'nurse',
      roleId: roles['ROLE_NURSE'],
      password: 'Nurse@12345',
    },
    {
      id: MOD_TEST_IDS.USER_MARKETING_EXEC,
      email: 'marketing.exec@sunrisehospital.in',
      name: 'Anil Verma (Marketing Executive)',
      mobile: '9800000014',
      role: 'marketing',
      subRole: 'pro',
      roleId: roles['ROLE_MARKETING'],
      password: 'Password@123',
    },
    {
      id: MOD_TEST_IDS.USER_MARKETING_MGR,
      email: 'marketing.manager@sunrisehospital.in',
      name: 'Pooja Nair (Marketing Manager)',
      mobile: '9800000015',
      role: 'marketing',
      subRole: 'marketing_manager',
      roleId: roles['ROLE_MARKETING_MANAGER'],
      password: 'Password@123',
    },
  ];

  for (const u of usersToSeed) {
    const passwordHash = await hashPassword(u.password);
    await prisma.user.create({
      data: {
        id: u.id,
        hospitalId: HOSPITAL_ID,
        email: u.email,
        name: u.name,
        mobile: u.mobile,
        role: u.role,
        subRole: u.subRole ?? null,
        roleId: u.roleId ?? null,
        passwordHash,
        mustChangePassword: false,
        status: 'active',
        loginChannels: ['web', 'doctor_app'],
      },
    });
  }

  // Seed fixed refresh token for testing Action 1.3
  const fixedRefreshHash = hashRefreshToken('d0000000-0000-4000-8000-000000000001');
  await prisma.refreshToken.create({
    data: {
      userId: MOD_TEST_IDS.USER_MARKETING_EXEC,
      tokenHash: fixedRefreshHash,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ip: '127.0.0.1',
      userAgent: 'PostmanRuntime',
    },
  });

  // 6. Seed Department
  console.log('🏥 Seeding Departments & Locations...');
  await prisma.department.create({
    data: {
      id: MOD_TEST_IDS.DEPT,
      hospitalId: HOSPITAL_ID,
      code: 'GEN-SURG',
      name: 'General & Laparoscopic Surgery',
      deptType: 'clinical',
      specialityCode: 'general_surgery',
      status: 'active',
    },
  });

  // Seed Locations: Branch and Wards
  await prisma.location.create({
    data: {
      id: BRANCH_ID,
      hospitalId: HOSPITAL_ID,
      code: 'SUN-MAIN',
      name: 'Sunrise Main Campus',
      locationType: 'branch',
      status: 'active',
    },
  });

  await prisma.location.create({
    data: {
      id: MOD_TEST_IDS.WARD3,
      hospitalId: HOSPITAL_ID,
      branchId: BRANCH_ID,
      code: 'WARD-3',
      name: 'Ward 3 (Surgical Post-Op)',
      locationType: 'ward',
      status: 'active',
    },
  });

  await prisma.location.create({
    data: {
      id: MOD_TEST_IDS.WARD2,
      hospitalId: HOSPITAL_ID,
      branchId: BRANCH_ID,
      code: 'WARD-2',
      name: 'Ward 2 (Medical Step-Down)',
      locationType: 'ward',
      status: 'active',
    },
  });

  await prisma.location.create({
    data: {
      id: MOD_TEST_IDS.ICU,
      hospitalId: HOSPITAL_ID,
      branchId: BRANCH_ID,
      code: 'ICU-MAIN',
      name: 'Main Intensive Care Unit',
      locationType: 'ward',
      attributes: { ward_type: 'icu' },
      status: 'active',
    },
  });

  await prisma.location.create({
    data: {
      id: MOD_TEST_IDS.EMERGENCY,
      hospitalId: HOSPITAL_ID,
      branchId: BRANCH_ID,
      code: 'ER-MAIN',
      name: 'Emergency & Trauma Center',
      locationType: 'ward',
      status: 'active',
    },
  });

  // Seed Beds
  const threeHoursAgo = new Date(Date.now() - 3 * 3600 * 1000);
  const beds = [
    {
      id: MOD_TEST_IDS.BED,
      parentId: MOD_TEST_IDS.WARD3,
      code: 'W3-B12',
      name: 'Ward 3 Bed 12',
      bedStatus: 'cleaning',
      blockReason: null,
    },
    {
      id: MOD_TEST_IDS.BED_BLOCKED,
      parentId: MOD_TEST_IDS.WARD3,
      code: 'W3-B13',
      name: 'Ward 3 Bed 13',
      bedStatus: 'blocked',
      blockReason: 'staffing',
    },
    {
      id: MOD_TEST_IDS.SURGE1,
      parentId: MOD_TEST_IDS.WARD2,
      code: 'W2-SURGE-1',
      name: 'Ward 2 Surge Bed 1',
      bedStatus: 'blocked',
      blockReason: 'other',
    },
    {
      id: MOD_TEST_IDS.SURGE2,
      parentId: MOD_TEST_IDS.WARD2,
      code: 'W2-SURGE-2',
      name: 'Ward 2 Surge Bed 2',
      bedStatus: 'blocked',
      blockReason: 'other',
    },
    {
      id: MOD_TEST_IDS.BED_REPAIR,
      parentId: MOD_TEST_IDS.WARD3,
      code: 'W3-B14',
      name: 'Ward 3 Bed 14 (Under Repair)',
      bedStatus: 'blocked',
      blockReason: 'repair',
    },
    {
      id: MOD_TEST_IDS.BED_ICU,
      parentId: MOD_TEST_IDS.ICU,
      code: 'ICU-B01',
      name: 'ICU Bed 1',
      bedStatus: 'occupied',
      blockReason: null,
    },
    {
      id: MOD_TEST_IDS.BED_RESERVED,
      parentId: MOD_TEST_IDS.WARD3,
      code: 'W3-B15',
      name: 'Ward 3 Bed 15',
      bedStatus: 'reserved',
      bedStatusAt: threeHoursAgo,
      blockReason: null,
    },
  ];

  for (const b of beds) {
    await prisma.location.create({
      data: {
        id: b.id,
        hospitalId: HOSPITAL_ID,
        parentId: b.parentId,
        branchId: BRANCH_ID,
        code: b.code,
        name: b.name,
        locationType: 'bed',
        bedStatus: b.bedStatus,
        bedStatusAt: b.bedStatusAt ?? new Date(),
        blockReason: b.blockReason,
        status: 'active',
      },
    });
  }

  // 7. Seed Employees
  console.log('👔 Seeding Employees...');
  await prisma.employee.create({
    data: {
      id: MOD_TEST_IDS.EMP_REPLACE,
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.USER_NURSE_REPLACE,
      employeeCode: 'EMP-REP-01',
      fullName: 'Nurse Priya Sharma',
      gender: 'female',
      joiningDate: new Date('2024-03-01'),
      mobile: '9800000009',
      job: { eligible_areas: ['ward', 'icu', 'mod'] },
      status: 'active',
    },
  });

  await prisma.employee.create({
    data: {
      id: MOD_TEST_IDS.EMP_MOVE,
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.USER_NURSE_MOVE,
      employeeCode: 'EMP-MOV-02',
      fullName: 'Nurse Suresh Kumar',
      gender: 'male',
      joiningDate: new Date('2024-04-15'),
      mobile: '9800000010',
      job: { eligible_areas: ['ward', 'icu'] },
      status: 'active',
    },
  });

  await prisma.employee.create({
    data: {
      id: MOD_TEST_IDS.EMP_REPLACE_ALIAS,
      hospitalId: HOSPITAL_ID,
      userId: null,
      employeeCode: 'EMP-REP-03',
      fullName: 'Nurse Kavita Patel',
      gender: 'female',
      joiningDate: new Date('2024-05-01'),
      mobile: '9800000011',
      job: { eligible_areas: ['ward', 'icu', 'mod'] },
      status: 'active',
    },
  });

  await prisma.employee.create({
    data: {
      id: MOD_TEST_IDS.EMP_MOVE_ALIAS,
      hospitalId: HOSPITAL_ID,
      userId: null,
      employeeCode: 'EMP-MOV-04',
      fullName: 'Nurse Deepak Verma',
      gender: 'male',
      joiningDate: new Date('2024-05-15'),
      mobile: '9800000012',
      job: { eligible_areas: ['ward', 'icu'] },
      status: 'active',
    },
  });

  // Additional employee records for MOD, Duty Doctor, Consultant, Charge Nurse
  await prisma.employee.create({
    data: {
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.USER_MOD,
      employeeCode: 'EMP-MOD-01',
      fullName: 'Dr. Sameer Joshi',
      gender: 'male',
      joiningDate: new Date('2022-01-01'),
      mobile: '9800000001',
      job: { eligible_areas: ['mod', 'ward', 'icu', 'emergency'] },
      status: 'active',
    },
  });

  await prisma.employee.create({
    data: {
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.DUTY_DOC,
      employeeCode: 'EMP-DOC-01',
      fullName: 'Dr. Rohan Mehra',
      gender: 'male',
      joiningDate: new Date('2023-06-01'),
      mobile: '9800000004',
      status: 'active',
    },
  });

  await prisma.employee.create({
    data: {
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.CONSULTANT,
      employeeCode: 'EMP-SURG-01',
      fullName: 'Dr. Vikramaditya Roy',
      gender: 'male',
      joiningDate: new Date('2020-01-01'),
      mobile: '9800000005',
      status: 'active',
    },
  });

  await prisma.employee.create({
    data: {
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.CHARGE_NURSE,
      employeeCode: 'EMP-CNR-01',
      fullName: 'Sister Mary Fernandez',
      gender: 'female',
      joiningDate: new Date('2021-02-01'),
      mobile: '9800000006',
      status: 'active',
    },
  });

  // 8. Seed Duty Rosters
  console.log('📅 Seeding Duty Rosters...');
  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startsAt12hAgo = new Date(now.getTime() - 12 * 3600 * 1000);
  const endsAt12hAhead = new Date(now.getTime() + 12 * 3600 * 1000);

  // Roster covering MOD now (+- 12h)
  await prisma.dutyRoster.create({
    data: {
      id: MOD_TEST_IDS.ROSTER_MOD,
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.USER_MOD,
      roleGroup: 'mod',
      areaType: 'mod',
      shiftName: 'Night Duty',
      startsAt: startsAt12hAgo,
      endsAt: endsAt12hAhead,
      dutyDate: todayUtc,
      dutyKind: 'shift',
      status: 'published',
      publishedAt: startsAt12hAgo,
      publishedBy: MOD_TEST_IDS.USER_ADMIN,
    },
  });

  // ROSTER: night nurse Ward 3 tonight
  await prisma.dutyRoster.create({
    data: {
      id: MOD_TEST_IDS.ROSTER,
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.CHARGE_NURSE,
      roleGroup: 'nurse',
      areaType: 'ward',
      wardIds: [MOD_TEST_IDS.WARD3],
      shiftName: 'Night Duty',
      startsAt: startsAt12hAgo,
      endsAt: endsAt12hAhead,
      dutyDate: todayUtc,
      dutyKind: 'shift',
      status: 'published',
      publishedAt: startsAt12hAgo,
      publishedBy: MOD_TEST_IDS.USER_MOD,
    },
  });

  // Duty Doctor Ward 3
  await prisma.dutyRoster.create({
    data: {
      id: MOD_TEST_IDS.ROSTER_DOC,
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.DUTY_DOC,
      roleGroup: 'doctor',
      areaType: 'ward',
      wardIds: [MOD_TEST_IDS.WARD3],
      shiftName: 'Night Duty',
      startsAt: startsAt12hAgo,
      endsAt: endsAt12hAhead,
      dutyDate: todayUtc,
      dutyKind: 'shift',
      status: 'published',
      publishedAt: startsAt12hAgo,
      publishedBy: MOD_TEST_IDS.USER_ADMIN,
    },
  });

  // Consultant on-call general surgery
  await prisma.dutyRoster.create({
    data: {
      id: MOD_TEST_IDS.ROSTER_CONSULTANT,
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.CONSULTANT,
      roleGroup: 'doctor',
      areaType: 'other',
      specialityCode: 'general_surgery',
      onCall: true,
      shiftName: 'On-Call Surgical',
      startsAt: startsAt12hAgo,
      endsAt: endsAt12hAhead,
      dutyDate: todayUtc,
      dutyKind: 'shift',
      status: 'published',
      publishedAt: startsAt12hAgo,
      publishedBy: MOD_TEST_IDS.USER_ADMIN,
    },
  });

  // Nurse on duty in Ward 2 (for temp-move)
  await prisma.dutyRoster.create({
    data: {
      id: MOD_TEST_IDS.ROSTER_MOVE,
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.USER_NURSE_MOVE,
      employeeId: MOD_TEST_IDS.EMP_MOVE,
      roleGroup: 'nurse',
      areaType: 'ward',
      wardIds: [MOD_TEST_IDS.WARD2],
      shiftName: 'Night Duty',
      startsAt: startsAt12hAgo,
      endsAt: endsAt12hAhead,
      dutyDate: todayUtc,
      dutyKind: 'shift',
      status: 'published',
      publishedAt: startsAt12hAgo,
      publishedBy: MOD_TEST_IDS.USER_MOD,
    },
  });

  // Second roster for route alias replacement test
  await prisma.dutyRoster.create({
    data: {
      id: MOD_TEST_IDS.ROSTER_ALIAS,
      hospitalId: HOSPITAL_ID,
      userId: MOD_TEST_IDS.CHARGE_NURSE,
      employeeId: null,
      roleGroup: 'nurse',
      areaType: 'ward',
      wardIds: [MOD_TEST_IDS.WARD3],
      shiftName: 'Night Duty',
      startsAt: startsAt12hAgo,
      endsAt: endsAt12hAhead,
      dutyDate: todayUtc,
      dutyKind: 'shift',
      status: 'published',
      publishedAt: startsAt12hAgo,
      publishedBy: MOD_TEST_IDS.USER_MOD,
    },
  });

  // Second roster for route alias staff move test
  await prisma.dutyRoster.create({
    data: {
      id: MOD_TEST_IDS.ROSTER_MOVE_ALIAS,
      hospitalId: HOSPITAL_ID,
      userId: null,
      employeeId: MOD_TEST_IDS.EMP_MOVE_ALIAS,
      roleGroup: 'nurse',
      areaType: 'ward',
      wardIds: [MOD_TEST_IDS.WARD2],
      shiftName: 'Night Duty',
      startsAt: startsAt12hAgo,
      endsAt: endsAt12hAhead,
      dutyDate: todayUtc,
      dutyKind: 'shift',
      status: 'published',
      publishedAt: startsAt12hAgo,
      publishedBy: MOD_TEST_IDS.USER_MOD,
    },
  });

  // 9. Seed Shift and Handovers
  console.log('🔄 Seeding Shift & Handover...');
  await prisma.modShift.create({
    data: {
      id: MOD_TEST_IDS.SHIFT,
      hospitalId: HOSPITAL_ID,
      branchId: BRANCH_ID,
      shiftNo: 'SHIFT-20261125-NIGHT',
      shiftDate: todayUtc,
      shiftName: 'Night Shift',
      modUserId: MOD_TEST_IDS.USER_MOD,
      rosterId: MOD_TEST_IDS.ROSTER_MOD,
      startsAt: startsAt12hAgo,
      endsAt: endsAt12hAhead,
      startedAt: startsAt12hAgo,
      status: 'open',
      incomingHandoverId: null,
      rounds: [],
      summary: {},
    },
  });

  // HANDOVER_IN: pending ack from previous MOD
  await prisma.handover.create({
    data: {
      id: MOD_TEST_IDS.HANDOVER_IN,
      hospitalId: HOSPITAL_ID,
      scope: 'mod_shift',
      fromUserId: MOD_TEST_IDS.PREV_MOD,
      toUserId: MOD_TEST_IDS.USER_MOD,
      status: 'pending',
      shiftDate: todayUtc,
      shiftName: 'Evening Shift',
      ackDueAt: new Date(now.getTime() + 30 * 60 * 1000),
      content: {
        summary: 'Evening shift completed with 32 admissions and 1 code event stabilized.',
        criticalFollowUps: [
          'Monitor Bed 12 oxygen saturation in Ward 3',
          'Coordinate police intimation for MLC patient in Emergency',
        ],
        equipmentIssues: ['Defibrillator battery replaced in Emergency Bay 2'],
      },
    },
  });

  // 10. Seed Patients & Encounters
  console.log('🩺 Seeding Patients & Encounters...');
  // PAT_VIP
  await prisma.patient.create({
    data: {
      id: MOD_TEST_IDS.PAT_VIP,
      hospitalId: HOSPITAL_ID,
      patientNo: 'PAT-VIP-001',
      fullName: 'Shri Vikramaditya Rao (Cabinet Minister)',
      gender: 'male',
      dob: new Date('1965-04-12'),
      mobile: '9800000011',
      title: 'Mr',
      flags: ['vip', 'restricted'],
      status: 'active',
    },
  });

  // PAT_MLC
  await prisma.patient.create({
    data: {
      id: MOD_TEST_IDS.PAT_MLC,
      hospitalId: HOSPITAL_ID,
      patientNo: 'PAT-MLC-002',
      fullName: 'Arjun Verma (Road Traffic Accident)',
      gender: 'male',
      dob: new Date('1992-08-23'),
      mobile: '9800000012',
      title: 'Mr',
      status: 'active',
    },
  });

  // PAT_DEATH
  await prisma.patient.create({
    data: {
      id: MOD_TEST_IDS.PAT_DEATH,
      hospitalId: HOSPITAL_ID,
      patientNo: 'PAT-DEC-003',
      fullName: 'Rameshwar Dayal',
      gender: 'male',
      dob: new Date('1948-11-05'),
      mobile: '9800000013',
      title: 'Mr',
      status: 'active',
    },
  });

  // PAT_ABSC
  await prisma.patient.create({
    data: {
      id: MOD_TEST_IDS.PAT_ABSC,
      hospitalId: HOSPITAL_ID,
      patientNo: 'PAT-ABS-004',
      fullName: 'Kishore Kumar',
      gender: 'male',
      dob: new Date('1995-02-17'),
      mobile: '9800000014',
      title: 'Mr',
      status: 'active',
    },
  });

  // PAT_DISCH
  await prisma.patient.create({
    data: {
      id: MOD_TEST_IDS.PAT_DISCH,
      hospitalId: HOSPITAL_ID,
      patientNo: 'PAT-DSC-005',
      fullName: 'Ananya Deshmukh',
      gender: 'female',
      dob: new Date('1988-09-30'),
      mobile: '9800000015',
      title: 'Ms',
      status: 'active',
    },
  });

  // PAT_ICU
  await prisma.patient.create({
    data: {
      id: MOD_TEST_IDS.PAT_ICU,
      hospitalId: HOSPITAL_ID,
      patientNo: 'PAT-ICU-006',
      fullName: 'Mahesh Reddy (Post-Op Cardiac)',
      gender: 'male',
      dob: new Date('1970-07-14'),
      mobile: '9800000016',
      title: 'Mr',
      status: 'active',
    },
  });

  // Encounters
  await prisma.encounter.create({
    data: {
      id: MOD_TEST_IDS.ENC_ICU,
      hospitalId: HOSPITAL_ID,
      patientId: MOD_TEST_IDS.PAT_ICU,
      encounterNo: 'ENC-ICU-001',
      encounterType: 'ipd',
      currentBedId: MOD_TEST_IDS.BED_ICU,
      departmentId: MOD_TEST_IDS.DEPT,
      status: 'admitted',
      admittedAt: new Date(now.getTime() - 12 * 3600 * 1000),
    },
  });

  await prisma.encounter.create({
    data: {
      id: MOD_TEST_IDS.ENC_MLC,
      hospitalId: HOSPITAL_ID,
      patientId: MOD_TEST_IDS.PAT_MLC,
      encounterNo: 'ENC-MLC-002',
      encounterType: 'emergency',
      departmentId: MOD_TEST_IDS.DEPT,
      mlc: true,
      mlcNo: 'MLC-2026-0891',
      status: 'open',
      admittedAt: new Date(now.getTime() - 3 * 3600 * 1000),
      mlcDetails: {
        police_station: 'Banjara Hills Police Station',
        officer: 'Inspector K. Prakash',
        accident_location: 'Road No 3 Banjara Hills junction',
      },
    },
  });

  await prisma.encounter.create({
    data: {
      id: MOD_TEST_IDS.ENC_VIP,
      hospitalId: HOSPITAL_ID,
      patientId: MOD_TEST_IDS.PAT_VIP,
      encounterNo: 'ENC-VIP-003',
      encounterType: 'ipd',
      departmentId: MOD_TEST_IDS.DEPT,
      priority: 'vip',
      status: 'admitted',
      admittedAt: new Date(now.getTime() - 6 * 3600 * 1000),
    },
  });

  await prisma.encounter.create({
    data: {
      id: MOD_TEST_IDS.ENC_DEATH,
      hospitalId: HOSPITAL_ID,
      patientId: MOD_TEST_IDS.PAT_DEATH,
      encounterNo: 'ENC-DEC-004',
      encounterType: 'ipd',
      departmentId: MOD_TEST_IDS.DEPT,
      status: 'expired',
      admittedAt: new Date(now.getTime() - 24 * 3600 * 1000),
      discharge: {
        type: 'deceased',
        deceased_at: new Date(now.getTime() - 1 * 3600 * 1000).toISOString(),
        cause_of_death: 'Cardiorespiratory Arrest secondary to Septic Shock',
      },
    },
  });

  await prisma.encounter.create({
    data: {
      id: MOD_TEST_IDS.ENC_ABSC,
      hospitalId: HOSPITAL_ID,
      patientId: MOD_TEST_IDS.PAT_ABSC,
      encounterNo: 'ENC-ABS-005',
      encounterType: 'ipd',
      departmentId: MOD_TEST_IDS.DEPT,
      status: 'discharged',
      admittedAt: new Date(now.getTime() - 18 * 3600 * 1000),
      discharge: {
        type: 'absconded',
        discharged_at: new Date(now.getTime() - 2 * 3600 * 1000).toISOString(),
        remarks: 'Patient left bed without intimation or nurse clearance at 21:30',
      },
    },
  });

  await prisma.encounter.create({
    data: {
      id: MOD_TEST_IDS.ENC_DISCH,
      hospitalId: HOSPITAL_ID,
      patientId: MOD_TEST_IDS.PAT_DISCH,
      encounterNo: 'ENC-DSC-006',
      encounterType: 'ipd',
      departmentId: MOD_TEST_IDS.DEPT,
      status: 'discharge_advised',
      admittedAt: new Date(now.getTime() - 48 * 3600 * 1000),
      discharge: {
        blocker: 'insurance',
        blocker_note: 'Payer approval pending > 2 hours',
        tracker: {
          step: 'payer_approval',
          step_started_at: new Date(now.getTime() - 3 * 3600 * 1000).toISOString(),
          consultant_summary_completed: true,
          pharmacy_cleared: true,
          tpa_initiated: true,
          payer_approval_pending: true,
        },
      },
    },
  });

  // 11. Seed Alerts
  console.log('🚨 Seeding Alerts...');
  await prisma.alert.create({
    data: {
      id: MOD_TEST_IDS.ALERT,
      hospitalId: HOSPITAL_ID,
      patientId: MOD_TEST_IDS.PAT_ICU,
      encounterId: MOD_TEST_IDS.ENC_ICU,
      alertType: 'ABNORMAL_VITALS',
      level: 3,
      message: 'Ward 3 Bed 12 abnormal vitals SpO2 84%, HR 135 bpm. Critical nurse call.',
      sourceType: 'bed',
      sourceId: MOD_TEST_IDS.BED,
      status: 'open',
      toRoleCode: 'manager_on_duty',
      modShiftId: MOD_TEST_IDS.SHIFT,
      modLevelAt: new Date(now.getTime() - 60 * 60 * 1000),
    },
  });

  await prisma.alert.create({
    data: {
      id: MOD_TEST_IDS.ALERT2,
      hospitalId: HOSPITAL_ID,
      alertType: 'HANDOVER_NOT_ACKNOWLEDGED',
      level: 3,
      message: 'Ward 2 nursing shift handover pending acknowledgment exceeding 45 minutes.',
      sourceType: 'ward',
      sourceId: MOD_TEST_IDS.WARD2,
      status: 'open',
      toRoleCode: 'manager_on_duty',
      modShiftId: MOD_TEST_IDS.SHIFT,
      modLevelAt: new Date(now.getTime() - 30 * 60 * 1000),
    },
  });

  // 12. Seed Approvals
  console.log('💰 Seeding Approvals...');
  await prisma.approval.create({
    data: {
      id: MOD_TEST_IDS.APPROVAL,
      hospitalId: HOSPITAL_ID,
      approvalNo: 'APP-REF-001',
      approvalType: 'refund',
      sourceType: 'payment',
      amount: 6000.0,
      reason: 'Refund for duplicate laboratory test billing initiated by front desk',
      requestedBy: MOD_TEST_IDS.USER_RECEPTION,
      requestedRole: 'receptionist',
      status: 'pending',
    },
  });

  await prisma.approval.create({
    data: {
      id: MOD_TEST_IDS.APPROVAL2,
      hospitalId: HOSPITAL_ID,
      approvalNo: 'APP-DISC-002',
      approvalType: 'discount',
      sourceType: 'bill',
      amount: 3000.0,
      reason: 'Senior citizen compassionate discount approved on OPD surgery bill',
      requestedBy: MOD_TEST_IDS.USER_RECEPTION,
      requestedRole: 'receptionist',
      status: 'pending',
    },
  });

  await prisma.approval.create({
    data: {
      id: MOD_TEST_IDS.APPROVAL3,
      hospitalId: HOSPITAL_ID,
      approvalNo: 'APP-WROFF-003',
      approvalType: 'write_off',
      sourceType: 'bill',
      amount: 45000.0,
      reason: 'Uncollectible bad debt write-off exceeding standard delegated limit',
      requestedBy: MOD_TEST_IDS.USER_RECEPTION,
      requestedRole: 'receptionist',
      status: 'pending',
    },
  });

  await prisma.approval.create({
    data: {
      id: MOD_TEST_IDS.APPROVAL4,
      hospitalId: HOSPITAL_ID,
      approvalNo: 'APP-CRED-004',
      approvalType: 'credit_discharge',
      sourceType: 'encounter',
      amount: 8000.0,
      reason: 'Emergency patient credit discharge undertaking with corporate guarantee',
      requestedBy: MOD_TEST_IDS.USER_RECEPTION,
      requestedRole: 'receptionist',
      status: 'pending',
    },
  });

  // 13. Seed Incidents & Complaints
  console.log('⚠️ Seeding Incidents & Complaints...');
  await prisma.incident.create({
    data: {
      id: MOD_TEST_IDS.COMPLAINT,
      hospitalId: HOSPITAL_ID,
      branchId: BRANCH_ID,
      incidentNo: 'CMP-2026-001',
      incidentType: 'complaint',
      harmLevel: 'none',
      occurredAt: new Date(now.getTime() - 45 * 60 * 1000),
      description: 'Attendant complained about delay in dietary service to Ward 3 post-op patients',
      reportedBy: MOD_TEST_IDS.USER_RECEPTION,
      status: 'reported',
      complaint: {
        complainant_name: 'Rajesh Sharma',
        complainant_type: 'attendant',
        category: 'food',
        contact: '9876500001',
      },
    },
  });

  await prisma.incident.create({
    data: {
      id: MOD_TEST_IDS.INCIDENT,
      hospitalId: HOSPITAL_ID,
      branchId: BRANCH_ID,
      locationId: MOD_TEST_IDS.WARD3,
      patientId: MOD_TEST_IDS.PAT_ICU,
      encounterId: MOD_TEST_IDS.ENC_ICU,
      modShiftId: MOD_TEST_IDS.SHIFT,
      incidentNo: 'INC-2026-001',
      incidentType: 'fall',
      harmLevel: 'minor',
      occurredAt: new Date(now.getTime() - 90 * 60 * 1000),
      description: 'Patient slipped near Ward 3 corridor while walking to restroom. Assessed by duty doctor.',
      immediateAction: 'Assisted by nurse, vitals re-checked, knee cold-pack applied, x-ray ordered.',
      reportedBy: MOD_TEST_IDS.CHARGE_NURSE,
      status: 'reported',
    },
  });

  // 14. Seed ModLogEntries (Active Code, Diversion, Emergency Mode)
  console.log('📜 Seeding MOD Log Entries & Setting Sequences...');
  await prisma.modLogEntry.createMany({
    data: [
      {
        id: MOD_TEST_IDS.CODE_ENTRY,
        hospitalId: HOSPITAL_ID,
        branchId: BRANCH_ID,
        modShiftId: MOD_TEST_IDS.SHIFT,
        entryType: 'code',
        area: 'Ward 3',
        locationId: MOD_TEST_IDS.WARD3,
        title: 'Emergency Code: Code Blue Activated in Ward 3',
        description: 'Code Blue activated for cardiac resuscitation in Ward 3 Bed 12.',
        status: 'active',
        createdBy: MOD_TEST_IDS.USER_MOD,
        startedAt: new Date(now.getTime() - 30 * 60 * 1000),
        details: {
          code_type: 'blue',
          responders: [
            { name: 'Dr. Anand Mehta', role: 'Anesthetist', arrived_at: new Date(now.getTime() - 28 * 60 * 1000).toISOString() },
            { name: 'Sister Mary Fernandez', role: 'Code Nurse', arrived_at: new Date(now.getTime() - 29 * 60 * 1000).toISOString() },
          ],
        },
      },
      {
        id: MOD_TEST_IDS.DIVERSION_ENTRY,
        hospitalId: HOSPITAL_ID,
        branchId: BRANCH_ID,
        modShiftId: MOD_TEST_IDS.SHIFT,
        entryType: 'diversion',
        area: 'ICU',
        locationId: MOD_TEST_IDS.ICU,
        title: 'Ambulance Diversion Declared: ICU Saturation',
        description: 'Ambulance diversion declared for critical ICU transfers due to 100% occupancy.',
        status: 'active',
        createdBy: MOD_TEST_IDS.USER_MOD,
        startedAt: new Date(now.getTime() - 45 * 60 * 1000),
        details: {
          scope: 'icu',
          reason: 'ICU full bed capacity reached',
          duration_minutes: 180,
          declared_by: 'Dr. Sameer Joshi (MOD)',
        },
      },
      {
        id: MOD_TEST_IDS.EMODE_ENTRY,
        hospitalId: HOSPITAL_ID,
        branchId: BRANCH_ID,
        modShiftId: MOD_TEST_IDS.SHIFT,
        entryType: 'emergency_mode',
        area: 'Facility Wide',
        title: 'Emergency Mode: Mass Casualty Protocol Activated',
        description: 'Mass Casualty protocol declared following bus collision on highway.',
        status: 'active',
        createdBy: MOD_TEST_IDS.USER_MOD,
        startedAt: new Date(now.getTime() - 60 * 60 * 1000),
        details: {
          mode: 'mass_casualty',
          surge_wards: [MOD_TEST_IDS.WARD2],
          declared_by: 'Medical Superintendent & MOD',
          bulk_registration: true,
        },
      },
    ],
  });

  // Advance Postgres sequence so any subsequent inserts get id > 1203
  await prisma.$executeRawUnsafe("SELECT setval('public.mod_log_entries_id_seq', 1203, true);");

  // 15. Seed Hospital Settings for MOD
  console.log('⚙️ Seeding Hospital Settings for MOD...');
  const modSettings = {
    section: 'mod',
    limits: {
      discount: 5000.0,
      refund: 10000.0,
      credit_discharge: 50000.0,
      write_off: 15000.0,
      emergency_purchase: 25000.0,
      roster_override: 0.0,
      cash_difference: 2000.0,
      bed_release: 0.0,
    },
    out_of_hours_windows: {
      weekday_nights: {
        start: '00:00',
        end: '23:59',
      },
      weekends: true,
      holidays: true,
      allow_office_hours_if_admin_unavailable: true,
    },
    fallback_users: [MOD_TEST_IDS.USER_ADMIN],
    acknowledgement_times: {
      mod_escalation_renotify_minutes: 5,
      final_fallback_minutes: 15,
      handover_ack_minutes: 30,
    },
    dashboard_red_thresholds: {
      bed_cleaning_minutes: 45,
      discharge_stuck_minutes_per_step: 30,
      emergency_wait_minutes: {
        red: 0,
        yellow: 15,
        green: 60,
      },
      ot_delay_minutes: 30,
      stat_delay_minutes: 45,
    },
    round_checklists: [
      {
        area: 'emergency',
        items: [
          { code: 'ER_TRIAGE', text: 'Triage desk staffed and queue flowing without obstruction' },
          { code: 'ER_RESUS', text: 'Resuscitation bay crash cart checked and defibrillator functional' },
        ],
      },
      {
        area: 'icu',
        items: [
          { code: 'ICU_VENTILATORS', text: 'All operational ventilators calibrated and backup circuits in place' },
          { code: 'ICU_RATIO', text: 'Nurse-to-patient ratio strictly maintained across all beds' },
        ],
      },
      {
        area: 'wards',
        items: [
          { code: 'WARD_STAFFING', text: 'Ward nursing staffing matches published shift duty roster' },
          { code: 'WARD_HYGIENE', text: 'Ward cleanliness and hand hygiene dispensers refilled' },
        ],
      },
    ],
  };

  await prisma.hospitalSetting.upsert({
    where: { hospitalId_section: { hospitalId: HOSPITAL_ID, section: 'mod' } },
    create: {
      hospitalId: HOSPITAL_ID,
      section: 'mod',
      value: modSettings as any,
      updatedBy: MOD_TEST_IDS.USER_ADMIN,
    },
    update: {
      value: modSettings as any,
      updatedBy: MOD_TEST_IDS.USER_ADMIN,
    },
  });

  console.log('✅ MOD test dataset seeded successfully!');
}

if (require.main === module) {
  seedModTestData()
    .catch((err) => {
      console.error('❌ Error seeding MOD test data:', err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
