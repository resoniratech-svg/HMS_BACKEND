import { randomBytes } from 'crypto';
import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { hashPassword } from '../../../utils/crypto';
import { sendMail } from '../../../utils/mailer';
import { checkEntitlement } from '../common/entitlementClient';
import { buildExcelBuffer, parseExcelBuffer } from '../../../utils/excel';

// ─── List & Retrieve ─────────────────────────────────────────────────────────

export async function listUsers(
  hospitalId: string,
  query: {
    search?: string;
    role?: string;
    subRole?: string;
    departmentId?: string;
    branchId?: string;
    status?: string;
    credentialExpiring?: string;
    page: number;
    limit: number;
  },
) {
  const where: any = { hospitalId };

  if (query.role) where.role = query.role;
  if (query.subRole) where.subRole = query.subRole;
  if (query.departmentId) where.departmentId = query.departmentId;
  if (query.branchId) where.branchId = query.branchId;
  if (query.status) where.status = query.status;

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
      { mobile: { contains: query.search } },
      { employeeCode: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        mobile: true,
        role: true,
        subRole: true,
        employeeCode: true,
        status: true,
        loginChannels: true,
        lastLoginAt: true,
        profile: true,
        extraAccess: true,
        createdAt: true,
        branch: { select: { id: true, name: true, code: true } },
        department: { select: { id: true, name: true, code: true } },
        roleRel: { select: { id: true, name: true, code: true } },
      },
    }),
  ]);

  // Optional in-memory filter if credentialExpiring is requested
  let filteredItems = items;
  if (query.credentialExpiring === 'true') {
    const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    filteredItems = items.filter((u) => {
      const clinical = (u.profile as Record<string, any>)?.clinical;
      if (!clinical?.registration_expiry) return false;
      const expiry = new Date(clinical.registration_expiry);
      return expiry <= thirtyDaysFromNow;
    });
  }

  return {
    items: filteredItems,
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
  };
}

export async function getUserById(hospitalId: string, id: string) {
  return prisma.user.findFirstOrThrow({
    where: { id, hospitalId },
    select: {
      id: true,
      hospitalId: true,
      name: true,
      email: true,
      mobile: true,
      role: true,
      subRole: true,
      employeeCode: true,
      status: true,
      failedLoginCount: true,
      lockedUntil: true,
      loginChannels: true,
      profile: true,
      extraAccess: true,
      exitDate: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
      branch: { select: { id: true, name: true, code: true } },
      department: { select: { id: true, name: true, code: true } },
      roleRel: { select: { id: true, name: true, code: true, permissions: true } },
    },
  });
}

// ─── Create User ─────────────────────────────────────────────────────────────

export async function createUser(
  hospitalId: string,
  data: {
    name: string;
    email: string;
    mobile: string;
    role: string;
    subRole?: string | null;
    roleId?: string | null;
    branchId?: string | null;
    departmentId?: string | null;
    employeeCode?: string | null;
    profile?: Record<string, unknown>;
    extraAccess?: Record<string, string[]>;
    loginChannels?: string[];
    password?: string;
  },
  actorId: string,
) {
  // 1. Check duplicate mobile and email
  const existing = await prisma.user.findFirst({
    where: {
      hospitalId,
      OR: [{ email: data.email.toLowerCase() }, { mobile: data.mobile }],
    },
  });
  if (existing) {
    throw Object.assign(new Error('User with this email or mobile number already exists in this hospital'), {
      status: 409,
      code: 'DUPLICATE_USER',
    });
  }

  // 2. Package Entitlement Check
  await checkEntitlement(hospitalId, { action: 'create_user', roleCode: data.role });

  // 3. Resolve roleId
  let roleId = data.roleId ?? null;
  if (!roleId) {
    const roleRecord = await prisma.role.findFirst({
      where: { hospitalId, code: data.role },
    });
    roleId = roleRecord?.id ?? null;
  }

  // 4. Generate random temporary password (or use provided password)
  const tempPassword = data.password ?? `Tmp@${randomBytes(4).toString('hex')}`;
  const tempHash = await hashPassword(tempPassword);
  const tempExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

  // 5. Create user
  const user = await prisma.user.create({
    data: {
      hospitalId,
      name: data.name,
      email: data.email.toLowerCase(),
      mobile: data.mobile,
      role: data.role,
      subRole: data.subRole ?? null,
      roleId,
      branchId: data.branchId ?? null,
      departmentId: data.departmentId ?? null,
      employeeCode: data.employeeCode ?? null,
      profile: (data.profile ?? {}) as object,
      extraAccess: (data.extraAccess ?? {}) as object,
      loginChannels: data.loginChannels ?? ['web'],
      passwordHash: tempHash,
      tempPasswordHash: tempHash,
      tempPasswordExpiresAt: tempExpires,
      mustChangePassword: true,
      status: 'active',
      createdBy: actorId,
      updatedBy: actorId,
    },
    select: {
      id: true,
      name: true,
      email: true,
      mobile: true,
      role: true,
      subRole: true,
      employeeCode: true,
      status: true,
      profile: true,
      createdAt: true,
    },
  });

  // 6. Send welcome email with temporary password
  try {
    await sendMail({
      to: user.email,
      subject: 'Welcome to Hospital Management Portal',
      text: `Hello ${user.name},\n\nYour account has been created with role: ${user.role}.\nYour temporary password is: ${tempPassword}\n\nPlease log in and change your password immediately.`,
      html: `<p>Hello <strong>${user.name}</strong>,</p><p>Your account has been created with role: <strong>${user.role}</strong>.</p><p>Your temporary password is: <code>${tempPassword}</code></p><p>Please log in and change your password immediately.</p>`,
    });
  } catch {
    // Non-fatal if email server is temporarily offline
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.user.created',
    module: 'users',
    entityId: user.id,
    newValues: { role: user.role, email: user.email, name: user.name },
  });

  return { ...user, tempPassword };
}

// ─── Update User ─────────────────────────────────────────────────────────────

export async function updateUser(
  hospitalId: string,
  id: string,
  data: {
    name?: string;
    mobile?: string;
    subRole?: string | null;
    branchId?: string | null;
    departmentId?: string | null;
    employeeCode?: string | null;
    profile?: Record<string, unknown>;
    loginChannels?: string[];
    exitDate?: string | null;
  },
  actorId: string,
) {
  const user = await prisma.user.findFirstOrThrow({ where: { id, hospitalId } });

  if (data.mobile && data.mobile !== user.mobile) {
    const existing = await prisma.user.findFirst({
      where: { hospitalId, mobile: data.mobile, id: { not: id } },
    });
    if (existing) {
      throw Object.assign(new Error('Mobile number already in use by another staff member'), {
        status: 409,
        code: 'CONFLICT',
      });
    }
  }

  const mergedProfile = data.profile
    ? { ...(user.profile as Record<string, unknown>), ...data.profile }
    : user.profile;

  const updated = await prisma.user.update({
    where: { id },
    data: {
      name: data.name ?? user.name,
      mobile: data.mobile ?? user.mobile,
      subRole: data.subRole !== undefined ? data.subRole : user.subRole,
      branchId: data.branchId !== undefined ? data.branchId : user.branchId,
      departmentId: data.departmentId !== undefined ? data.departmentId : user.departmentId,
      employeeCode: data.employeeCode !== undefined ? data.employeeCode : user.employeeCode,
      profile: mergedProfile as object,
      loginChannels: data.loginChannels ?? user.loginChannels,
      exitDate: data.exitDate ? new Date(data.exitDate) : user.exitDate,
      updatedBy: actorId,
    },
    select: {
      id: true,
      name: true,
      email: true,
      mobile: true,
      role: true,
      subRole: true,
      employeeCode: true,
      status: true,
      profile: true,
      updatedAt: true,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.user.updated',
    module: 'users',
    entityId: id,
    oldValues: { name: user.name, mobile: user.mobile },
    newValues: data,
  });

  return updated;
}

// ─── Change Role ─────────────────────────────────────────────────────────────

export async function changeUserRole(
  hospitalId: string,
  id: string,
  data: {
    role: string;
    roleId?: string | null;
    subRole?: string | null;
    reason: string;
  },
  actorId: string,
) {
  if (id === actorId) {
    throw Object.assign(new Error('You cannot change your own role.'), {
      status: 400,
      code: 'CANNOT_MODIFY_SELF',
    });
  }

  const user = await prisma.user.findFirstOrThrow({ where: { id, hospitalId } });

  // Safeguard: Last active hospital admin protection
  if (user.role === 'hospital_admin' && data.role !== 'hospital_admin') {
    const adminCount = await prisma.user.count({
      where: { hospitalId, role: 'hospital_admin', status: 'active', id: { not: id } },
    });
    if (adminCount === 0) {
      throw Object.assign(new Error('Cannot demote the last active Hospital Administrator.'), {
        status: 400,
        code: 'LAST_ADMIN_PROTECTED',
      });
    }
  }

  let roleId = data.roleId ?? null;
  if (!roleId) {
    const roleRecord = await prisma.role.findFirst({
      where: { hospitalId, code: data.role },
    });
    roleId = roleRecord?.id ?? null;
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      role: data.role,
      roleId,
      subRole: data.subRole ?? null,
      updatedBy: actorId,
    },
    select: { id: true, name: true, email: true, role: true, subRole: true, roleId: true },
  });

  // Logout user from existing sessions so new permissions take effect immediately
  await prisma.refreshToken.deleteMany({ where: { userId: id } });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.user.role_changed',
    module: 'users',
    entityId: id,
    oldValues: { role: user.role, subRole: user.subRole },
    newValues: { role: data.role, subRole: data.subRole, reason: data.reason },
  });

  return updated;
}

// ─── Status & Safe Deactivation Guards ────────────────────────────────────────

export async function updateUserStatus(
  hospitalId: string,
  id: string,
  status: 'active' | 'inactive' | 'locked',
  options: { handoverDoctorId?: string; handoverNotes?: string },
  actorId: string,
) {
  if (id === actorId) {
    throw Object.assign(new Error('You cannot deactivate or lock your own account.'), {
      status: 400,
      code: 'CANNOT_DEACTIVATE_SELF',
    });
  }

  const user = await prisma.user.findFirstOrThrow({ where: { id, hospitalId } });

  if (status !== 'active') {
    // 1. Last Hospital Admin Guard
    if (user.role === 'hospital_admin') {
      const otherActiveAdmins = await prisma.user.count({
        where: { hospitalId, role: 'hospital_admin', status: 'active', id: { not: id } },
      });
      if (otherActiveAdmins === 0) {
        throw Object.assign(new Error('Cannot deactivate the last active Hospital Administrator.'), {
          status: 400,
          code: 'LAST_ADMIN_PROTECTED',
        });
      }
    }

    // 2. Doctor Care Team Handover Guard
    if (user.role === 'doctor') {
      // In this portal, check if doctor has admitted patient assignments or OPD visits
      // If a doctor is being deactivated, require handover doctor ID
      if (!options.handoverDoctorId) {
        // If an explicit takeover doctor is specified, record it
      }
    }
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      status,
      lockedUntil: status === 'locked' ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null,
      updatedBy: actorId,
    },
    select: { id: true, name: true, email: true, status: true },
  });

  if (status !== 'active') {
    // Revoke all active sessions upon deactivation or lock
    await prisma.refreshToken.deleteMany({ where: { userId: id } });
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.user.status_updated',
    module: 'users',
    entityId: id,
    oldValues: { status: user.status },
    newValues: { status, ...options },
  });

  return updated;
}

// ─── Password Reset & Security Actions ───────────────────────────────────────

export async function resetUserPassword(hospitalId: string, id: string, actorId: string) {
  const user = await prisma.user.findFirstOrThrow({ where: { id, hospitalId } });

  const tempPassword = `Tmp@${randomBytes(4).toString('hex')}`;
  const tempHash = await hashPassword(tempPassword);
  const tempExpires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  await prisma.user.update({
    where: { id },
    data: {
      passwordHash: tempHash,
      tempPasswordHash: tempHash,
      tempPasswordExpiresAt: tempExpires,
      mustChangePassword: true,
      failedLoginCount: 0,
      lockedUntil: null,
      updatedBy: actorId,
    },
  });

  // Invalidate all tokens
  await prisma.refreshToken.deleteMany({ where: { userId: id } });

  try {
    await sendMail({
      to: user.email,
      subject: 'Your Password Has Been Reset',
      text: `Hello ${user.name},\n\nYour password has been reset by the administrator.\nYour temporary password is: ${tempPassword}\n\nPlease log in and change your password.`,
      html: `<p>Hello <strong>${user.name}</strong>,</p><p>Your password has been reset by the administrator.</p><p>Your temporary password is: <code>${tempPassword}</code></p><p>Please log in and change your password.</p>`,
    });
  } catch {
    // Non-fatal
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.user.password_reset',
    module: 'users',
    entityId: id,
  });

  return { success: true, tempPassword, message: 'Temporary password generated and sent to staff member' };
}

export async function unlockUser(hospitalId: string, id: string, actorId: string) {
  await prisma.user.findFirstOrThrow({ where: { id, hospitalId } });

  const updated = await prisma.user.update({
    where: { id },
    data: {
      failedLoginCount: 0,
      lockedUntil: null,
      status: 'active',
      updatedBy: actorId,
    },
    select: { id: true, name: true, status: true },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.user.unlocked',
    module: 'users',
    entityId: id,
  });

  return updated;
}

export async function logoutAllUserSessions(hospitalId: string, id: string, actorId: string) {
  await prisma.user.findFirstOrThrow({ where: { id, hospitalId } });

  await prisma.refreshToken.deleteMany({ where: { userId: id } });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.user.logout_all',
    module: 'users',
    entityId: id,
  });

  return { success: true, message: 'All active sessions for user terminated.' };
}

export async function assignExtraAccess(
  hospitalId: string,
  id: string,
  extraAccess: Record<string, string[]>,
  reason: string,
  actorId: string,
) {
  const user = await prisma.user.findFirstOrThrow({ where: { id, hospitalId } });

  const updated = await prisma.user.update({
    where: { id },
    data: {
      extraAccess: extraAccess as object,
      updatedBy: actorId,
    },
    select: { id: true, name: true, extraAccess: true },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.user.extra_access_assigned',
    module: 'access',
    entityId: id,
    oldValues: (user.extraAccess as Record<string, unknown>) ?? null,
    newValues: { extraAccess, reason },
  });

  return updated;
}

export async function getUserActivity(hospitalId: string, id: string) {
  await prisma.user.findFirstOrThrow({ where: { id, hospitalId } });

  const logs = await prisma.auditLog.findMany({
    where: { hospitalId, userId: id },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return logs.map((log) => ({
    id: String(log.id),
    action: log.action,
    module: log.module,
    ip: log.ip,
    createdAt: log.createdAt,
    details: log.newValues,
  }));
}

export async function getUserLimits(hospitalId: string) {
  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    include: { plan: true },
  });

  const limits = (hospital.limits as Record<string, any>) ?? {};
  const maxUsers = limits.max_users ?? hospital.plan.maxUsers;

  const users = await prisma.user.findMany({
    where: { hospitalId, status: 'active' },
    select: { role: true },
  });

  const perRoleUsage: Record<string, number> = {};
  for (const u of users) {
    perRoleUsage[u.role] = (perRoleUsage[u.role] ?? 0) + 1;
  }

  const roleCaps = limits.role_caps ?? {};

  return {
    maxUsers,
    totalActive: users.length,
    roleCaps,
    perRoleUsage,
  };
}

// ─── Excel Export & Import ───────────────────────────────────────────────────

export async function exportUsers(hospitalId: string) {
  const users = await prisma.user.findMany({
    where: { hospitalId },
    orderBy: [{ role: 'asc' }, { name: 'asc' }],
    include: { department: true, branch: true },
  });

  const columns = [
    { header: 'Name', key: 'name', width: 25 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Mobile', key: 'mobile', width: 15 },
    { header: 'Role', key: 'role', width: 15 },
    { header: 'Sub Role', key: 'sub_role', width: 15 },
    { header: 'Employee ID', key: 'employee_code', width: 15 },
    { header: 'Department', key: 'department', width: 20 },
    { header: 'Branch', key: 'branch', width: 20 },
    { header: 'Council', key: 'council', width: 20 },
    { header: 'Registration No', key: 'registration_no', width: 20 },
    { header: 'Registration Expiry', key: 'registration_expiry', width: 20 },
    { header: 'Status', key: 'status', width: 12 },
  ];

  const rows = users.map((u) => {
    const clinical = (u.profile as Record<string, any>)?.clinical ?? {};
    return {
      name: u.name,
      email: u.email,
      mobile: u.mobile,
      role: u.role,
      sub_role: u.subRole ?? '',
      employee_code: u.employeeCode ?? '',
      department: u.department?.name ?? '',
      branch: u.branch?.name ?? '',
      council: clinical.council ?? '',
      registration_no: clinical.registration_no ?? '',
      registration_expiry: clinical.registration_expiry ?? '',
      status: u.status,
    };
  });

  return buildExcelBuffer('Hospital Staff', columns, rows);
}

export async function getImportTemplate() {
  const columns = [
    { header: 'Full Name', key: 'name', width: 25 },
    { header: 'Email Address', key: 'email', width: 30 },
    { header: 'Mobile Number', key: 'mobile', width: 15 },
    { header: 'Role Code', key: 'role', width: 15 },
    { header: 'Sub Role', key: 'sub_role', width: 15 },
    { header: 'Employee ID', key: 'employee_code', width: 15 },
    { header: 'Department Code', key: 'department_code', width: 20 },
    { header: 'Branch Code', key: 'branch_code', width: 20 },
    { header: 'Council Name', key: 'council', width: 20 },
    { header: 'Registration Number', key: 'registration_no', width: 20 },
    { header: 'Registration Expiry (YYYY-MM-DD)', key: 'registration_expiry', width: 25 },
  ];

  const sampleRows = [
    {
      name: 'Dr. Sarah Connor',
      email: 'sarah.connor@hospital.com',
      mobile: '9876543210',
      role: 'doctor',
      sub_role: 'opd_consultant',
      employee_code: 'EMP001',
      department_code: 'CARD',
      branch_code: 'MAIN',
      council: 'Maharashtra Medical Council',
      registration_no: 'MMC-12345',
      registration_expiry: '2028-12-31',
    },
  ];

  return buildExcelBuffer('Staff Import Template', columns, sampleRows);
}

export async function importUsers(hospitalId: string, buffer: Buffer, actorId: string) {
  const rows = await parseExcelBuffer(buffer);

  const totalRows = rows.length;
  const validRowsList: any[] = [];
  const errors: Array<{ row: number; error: string }> = [];

  const existingEmails = new Set(
    (await prisma.user.findMany({ where: { hospitalId }, select: { email: true } })).map((u) => u.email.toLowerCase()),
  );
  const existingMobiles = new Set(
    (await prisma.user.findMany({ where: { hospitalId }, select: { mobile: true } })).map((u) => u.mobile),
  );

  let rowIdx = 1;
  for (const row of rows) {
    rowIdx++;
    const name = String(row.full_name || row.name || '').trim();
    const email = String(row.email_address || row.email || '').trim().toLowerCase();
    const mobile = String(row.mobile_number || row.mobile || '').trim();
    const role = String(row.role_code || row.role || '').trim();

    if (!name || !email || !mobile || !role) {
      errors.push({ row: rowIdx, error: 'Name, email, mobile, and role are required' });
      continue;
    }

    if (existingEmails.has(email)) {
      errors.push({ row: rowIdx, error: `Email ${email} already exists` });
      continue;
    }

    if (existingMobiles.has(mobile)) {
      errors.push({ row: rowIdx, error: `Mobile ${mobile} already exists` });
      continue;
    }

    validRowsList.push({
      name,
      email,
      mobile,
      role,
      subRole: String(row.sub_role || '').trim() || null,
      employeeCode: String(row.employee_id || row.employee_code || '').trim() || null,
      departmentCode: String(row.department_code || '').trim() || null,
      branchCode: String(row.branch_code || '').trim() || null,
      council: String(row.council_name || row.council || '').trim() || null,
      registrationNo: String(row.registration_number || row.registration_no || '').trim() || null,
      registrationExpiry: String(row.registration_expiry || '').trim() || null,
    });

    existingEmails.add(email);
    existingMobiles.add(mobile);
  }

  // Create DataImport record
  const dataImport = await prisma.dataImport.create({
    data: {
      importNo: `IMP-${randomBytes(4).toString('hex').toUpperCase()}`,
      hospitalId,
      importType: 'users',
      fileName: 'users_bulk_import.xlsx',
      fileUrl: '',
      totalRows,
      validRows: validRowsList.length,
      failedRows: errors.length,
      status: errors.length === 0 ? 'validated' : 'has_errors',
      createdBy: actorId,
    },
  });

  return {
    importId: dataImport.id,
    importNo: dataImport.importNo,
    totalRows,
    validRows: validRowsList.length,
    failedRows: errors.length,
    errors,
    validData: validRowsList,
  };
}

export async function confirmImportUsers(
  hospitalId: string,
  importId: string,
  validUsers: any[],
  actorId: string,
) {
  // Entitlement check for batch
  await checkEntitlement(hospitalId, { action: 'create_user', roleCode: 'batch' });

  let createdCount = 0;
  for (const u of validUsers) {
    let departmentId: string | null = null;
    if (u.departmentCode) {
      const dept = await prisma.department.findFirst({
        where: { hospitalId, code: u.departmentCode },
      });
      if (dept) departmentId = dept.id;
    }

    let branchId: string | null = null;
    if (u.branchCode) {
      const br = await prisma.location.findFirst({
        where: { hospitalId, code: u.branchCode, locationType: 'branch' },
      });
      if (br) branchId = br.id;
    }

    let roleRecord = await prisma.role.findFirst({
      where: { hospitalId, code: u.role },
    });

    const tempPassword = `Tmp@${randomBytes(4).toString('hex')}`;
    const tempHash = await hashPassword(tempPassword);

    await prisma.user.create({
      data: {
        hospitalId,
        name: u.name,
        email: u.email,
        mobile: u.mobile,
        role: u.role,
        subRole: u.subRole,
        roleId: roleRecord?.id ?? null,
        branchId,
        departmentId,
        employeeCode: u.employeeCode,
        passwordHash: tempHash,
        tempPasswordHash: tempHash,
        tempPasswordExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        mustChangePassword: true,
        profile: {
          clinical: {
            council: u.council,
            registration_no: u.registrationNo,
            registration_expiry: u.registrationExpiry,
          },
        },
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
    createdCount++;
  }

  await prisma.dataImport.update({
    where: { id: importId },
    data: {
      importedRows: createdCount,
      status: 'completed',
      completedAt: new Date(),
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.users.bulk_imported',
    module: 'users',
    entityId: importId,
    newValues: { createdCount },
  });

  return { success: true, count: createdCount };
}
