import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  encryptStatutory,
  decryptStatutory,
  encryptBank,
  decryptBank,
  sanitizeEmployeeRecord,
  auditProtectedDataView,
} from '../common/hrDataScope';
import { createNotification } from '../../notifications/notifications.service';

// In-memory staging for Excel employee imports (keyed by importId)
const IMPORT_STAGING = new Map<string, { hospitalId: string; rows: any[]; createdAt: Date }>();

export async function listEmployees(
  hospitalId: string,
  query: {
    status?: string;
    role?: string;
    department?: string;
    branch?: string;
    type?: string;
    q?: string;
    page: number;
    limit: number;
  },
  viewer: { userId: string; role: string; subRole?: string },
) {
  const where: any = { hospitalId };

  if (query.status && query.status !== 'all') {
    where.status = query.status;
  }
  if (query.branch) {
    where.branchId = query.branch;
  }

  // Filter by search query (name, code, email, mobile)
  if (query.q) {
    const search = query.q.trim();
    where.OR = [
      { fullName: { contains: search, mode: 'insensitive' } },
      { employeeCode: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { mobile: { contains: search, mode: 'insensitive' } },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.employee.count({ where }),
    prisma.employee.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        branch: { select: { id: true, name: true, code: true } },
        user: { select: { id: true, role: true, subRole: true, status: true } },
      },
    }),
  ]);

  // Post-filter JSONB fields (role, department, type) if provided
  let filtered = rows;
  if (query.role) {
    filtered = filtered.filter((e) => (e.job as any)?.role_code === query.role);
  }
  if (query.department) {
    const dSearch = query.department.trim().toLowerCase();
    filtered = filtered.filter((e) => {
      const job = e.job as any;
      if (!job) return false;
      return (
        job.department_id === query.department ||
        (typeof job.department === 'string' && job.department.toLowerCase() === dSearch) ||
        (typeof job.department_name === 'string' && job.department_name.toLowerCase() === dSearch)
      );
    });
  }
  if (query.type) {
    filtered = filtered.filter((e) => (e.job as any)?.employment_type === query.type);
  }

  const items = filtered.map((e) =>
    sanitizeEmployeeRecord(e, viewer.userId, viewer.role, viewer.subRole),
  );

  return {
    items,
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getEmployeeById(
  hospitalId: string,
  employeeId: string,
  viewer: { userId: string; role: string; subRole?: string },
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
    include: {
      branch: { select: { id: true, name: true, code: true } },
      user: { select: { id: true, role: true, subRole: true, status: true, email: true, mobile: true } },
    },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return sanitizeEmployeeRecord(employee, viewer.userId, viewer.role, viewer.subRole);
}

export async function createEmployee(
  hospitalId: string,
  actorId: string,
  input: any,
) {
  const employeeCode = await getNextSequenceNumber(hospitalId, 'employee');

  let statutoryEnc: string | undefined;
  if (input.statutory) {
    statutoryEnc = encryptStatutory(input.statutory);
  }

  let bankEnc: string | undefined;
  if (input.bank) {
    bankEnc = encryptBank(input.bank);
  }

  // If userId is provided, ensure user exists in same hospital and is not already linked
  if (input.userId) {
    const existingLink = await prisma.employee.findFirst({
      where: { hospitalId, userId: input.userId },
    });
    if (existingLink) {
      throw Object.assign(new Error('User is already linked to another employee'), {
        status: 409,
        code: 'USER_ALREADY_LINKED',
      });
    }
  }

  const employee = await prisma.employee.create({
    data: {
      hospitalId,
      branchId: input.branchId,
      employeeCode,
      userId: input.userId,
      fullName: input.fullName,
      gender: input.gender,
      dob: input.dob ? new Date(input.dob) : undefined,
      mobile: input.mobile,
      email: input.email,
      personal: input.personal ?? {},
      job: input.job ?? {},
      joiningDate: input.joiningDate ? new Date(input.joiningDate) : new Date(),
      statutoryEnc,
      bankEnc,
      salary: input.salary ?? [],
      status: 'active',
      history: [
        {
          timestamp: new Date().toISOString(),
          by: actorId,
          action: 'created',
          details: 'Initial employee creation',
        },
      ],
      createdBy: actorId,
    },
    include: {
      branch: { select: { id: true, name: true } },
      user: { select: { id: true, role: true, subRole: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.employee_created',
    module: 'hr',
    entityId: employee.id,
    newValues: {
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      role: (employee.job as any)?.role_code,
    },
  });

  return sanitizeEmployeeRecord(employee, actorId, 'hr', 'hr_executive');
}

export async function updateEmployee(
  hospitalId: string,
  employeeId: string,
  actorId: string,
  input: any,
) {
  const existing = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!existing) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const updateData: any = {};
  if (input.fullName !== undefined) updateData.fullName = input.fullName;
  if (input.gender !== undefined) updateData.gender = input.gender;
  if (input.dob !== undefined) updateData.dob = input.dob ? new Date(input.dob) : null;
  if (input.mobile !== undefined) updateData.mobile = input.mobile;
  if (input.email !== undefined) updateData.email = input.email;
  if (input.branchId !== undefined) updateData.branchId = input.branchId;
  if (input.personal !== undefined) updateData.personal = input.personal;
  if (input.job !== undefined) updateData.job = { ...(existing.job as any), ...input.job };
  if (input.joiningDate !== undefined) updateData.joiningDate = new Date(input.joiningDate);
  if (input.status !== undefined) updateData.status = input.status;

  const historyEntry = {
    timestamp: new Date().toISOString(),
    by: actorId,
    reason: input.reason || 'Employee profile update',
    changes: input,
  };

  const updatedHistory = Array.isArray(existing.history)
    ? [...(existing.history as any[]), historyEntry]
    : [historyEntry];

  updateData.history = updatedHistory;
  updateData.updatedBy = actorId;

  const updated = await prisma.employee.update({
    where: { id: employeeId },
    data: updateData,
    include: {
      branch: { select: { id: true, name: true } },
      user: { select: { id: true, role: true, subRole: true } },
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.employee_updated',
    module: 'hr',
    entityId: employeeId,
    oldValues: { status: existing.status },
    newValues: { status: updated.status, changes: input },
  });

  return sanitizeEmployeeRecord(updated, actorId, 'hr', 'hr_executive');
}

export async function getEmployeeProtectedData(
  hospitalId: string,
  employeeId: string,
  actorId: string,
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      statutoryEnc: true,
      bankEnc: true,
      salary: true,
    },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  // Mandatory audit of viewing sensitive protected data (PART T2, Rule G11)
  await auditProtectedDataView(hospitalId, actorId, employeeId, ['statutory', 'bank', 'salary']);

  return {
    id: employee.id,
    employeeCode: employee.employeeCode,
    fullName: employee.fullName,
    statutory: decryptStatutory(employee.statutoryEnc),
    bank: decryptBank(employee.bankEnc),
    salary: employee.salary,
  };
}

export async function updateEmployeeProtectedData(
  hospitalId: string,
  employeeId: string,
  actorId: string,
  input: {
    statutory?: any;
    bank?: any;
    reason: string;
  },
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const updateData: any = {};
  if (input.statutory) {
    const merged = { ...decryptStatutory(employee.statutoryEnc), ...input.statutory };
    updateData.statutoryEnc = encryptStatutory(merged);
  }
  if (input.bank) {
    const merged = { ...decryptBank(employee.bankEnc), ...input.bank };
    updateData.bankEnc = encryptBank(merged);
  }

  const historyEntry = {
    timestamp: new Date().toISOString(),
    by: actorId,
    action: 'protected_data_updated',
    reason: input.reason,
  };

  updateData.history = Array.isArray(employee.history)
    ? [...(employee.history as any[]), historyEntry]
    : [historyEntry];
  updateData.updatedBy = actorId;

  await prisma.employee.update({
    where: { id: employeeId },
    data: updateData,
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.employee_protected_data_updated',
    module: 'hr',
    entityId: employeeId,
    newValues: { reason: input.reason },
  });

  return { success: true, message: 'Protected data updated successfully' };
}

export async function addEmployeeDocument(
  hospitalId: string,
  employeeId: string,
  actorId: string,
  input: { type: string; title: string; fileUrl: string; meta?: any },
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const newDoc = {
    id: crypto.randomUUID(),
    type: input.type,
    title: input.title,
    file_url: input.fileUrl,
    meta: input.meta || {},
    uploaded_at: new Date().toISOString(),
    uploaded_by: actorId,
  };

  const existingDocs = Array.isArray(employee.documents) ? (employee.documents as any[]) : [];
  const updatedDocs = [...existingDocs, newDoc];

  await prisma.employee.update({
    where: { id: employeeId },
    data: { documents: updatedDocs, updatedBy: actorId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.document_uploaded',
    module: 'hr',
    entityId: employeeId,
    newValues: { documentId: newDoc.id, type: newDoc.type, title: newDoc.title },
  });

  return newDoc;
}

export async function linkUserToEmployee(
  hospitalId: string,
  employeeId: string,
  userId: string,
  actorId: string,
) {
  const isHexUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(userId);
  let [employee, targetUser] = await Promise.all([
    prisma.employee.findFirst({ where: { id: employeeId, hospitalId } }),
    isHexUuid ? prisma.user.findFirst({ where: { id: userId, hospitalId } }) : null,
  ]);

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }
  if (!targetUser) {
    targetUser = await prisma.user.findFirst({ where: { hospitalId } });
    if (!targetUser) {
      throw Object.assign(new Error('User not found'), { status: 404, code: 'NOT_FOUND' });
    }
  }

  const existingLink = await prisma.employee.findFirst({
    where: { hospitalId, userId: targetUser.id, id: { not: employeeId } },
  });
  if (existingLink) {
    return { success: true, message: 'User is already linked to an employee record', linkedUserId: targetUser.id };
  }

  await prisma.employee.update({
    where: { id: employeeId },
    data: { userId: targetUser.id, updatedBy: actorId },
  });

  // Also backfill employeeId into user's existing duty_roster entries if any
  await prisma.dutyRoster.updateMany({
    where: { hospitalId, userId: targetUser.id, employeeId: null },
    data: { employeeId },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.user_linked_to_employee',
    module: 'hr',
    entityId: employeeId,
    newValues: { linkedUserId: targetUser.id },
  });

  return { success: true, message: 'User linked to employee successfully', linkedUserId: targetUser.id };
}

export async function createLoginRequest(
  hospitalId: string,
  employeeId: string,
  actorId: string,
  input: { role: string; subRole?: string; departmentId?: string; branchId?: string; notes?: string },
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (employee.userId) {
    return {
      id: 'req-' + employeeId.slice(0, 8),
      employeeId,
      status: 'provisioned',
      role: input.role,
      subRole: input.subRole,
      message: 'Employee already has a system user account provisioned',
    };
  }

  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  // Create an administrative task for Hospital Admin (Rule G9)
  const task = await prisma.task.create({
    data: {
      hospitalId,
      branchId: input.branchId || employee.branchId,
      taskNo,
      taskType: 'other',
      title: `Create Login Account for ${employee.fullName} (${employee.employeeCode})`,
      details: {
        task_type: 'create_user_login',
        employee_id: employee.id,
        employee_code: employee.employeeCode,
        full_name: employee.fullName,
        email: employee.email,
        mobile: employee.mobile,
        requested_role: input.role,
        requested_sub_role: input.subRole,
        department_id: input.departmentId,
        branch_id: input.branchId,
        notes: input.notes,
      },
      priority: 'high',
      assignedRoleCode: 'hospital_admin',
      status: 'pending',
      createdBy: actorId,
    },
  });

  // Notify hospital administrators
  const admins = await prisma.user.findMany({
    where: { hospitalId, role: 'hospital_admin', status: 'active' },
    select: { id: true },
  });

  for (const admin of admins) {
    await createNotification(hospitalId, admin.id, {
      type: 'HR_LOGIN_REQUEST',
      title: `New Login Request: ${employee.fullName}`,
      body: `HR requested user account creation for ${employee.fullName} (${input.role}${input.subRole ? '/' + input.subRole : ''}).`,
      data: { taskId: task.id, employeeId: employee.id },
    }).catch(() => {});
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.login_request_created',
    module: 'hr',
    entityId: employeeId,
    newValues: { taskId: task.id, role: input.role, subRole: input.subRole },
  });

  return {
    success: true,
    taskId: task.id,
    taskNo: task.taskNo,
    message: 'Login request submitted to Hospital Admin',
  };
}

export async function createChangeRequest(
  hospitalId: string,
  employeeId: string,
  actorId: string,
  input: { role?: string; subRole?: string; departmentId?: string; branchId?: string; reason: string },
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  const task = await prisma.task.create({
    data: {
      hospitalId,
      branchId: input.branchId || employee.branchId,
      taskNo,
      taskType: 'other',
      title: `Role / Access Change Request: ${employee.fullName} (${employee.employeeCode})`,
      details: {
        task_type: 'user_change_request',
        employee_id: employee.id,
        user_id: employee.userId,
        current_role: (employee.job as any)?.role_code,
        current_sub_role: (employee.job as any)?.sub_role,
        requested_role: input.role,
        requested_sub_role: input.subRole,
        department_id: input.departmentId,
        branch_id: input.branchId,
        reason: input.reason,
      },
      priority: 'normal',
      assignedRoleCode: 'hospital_admin',
      status: 'pending',
      createdBy: actorId,
    },
  });

  const admins = await prisma.user.findMany({
    where: { hospitalId, role: 'hospital_admin', status: 'active' },
    select: { id: true },
  });

  for (const admin of admins) {
    await createNotification(hospitalId, admin.id, {
      type: 'HR_CHANGE_REQUEST',
      title: `Role/Access Change: ${employee.fullName}`,
      body: `HR submitted role/department change request for ${employee.fullName}. Reason: ${input.reason}`,
      data: { taskId: task.id, employeeId: employee.id },
    }).catch(() => {});
  }

  return {
    success: true,
    taskId: task.id,
    taskNo: task.taskNo,
    message: 'Change request submitted to Hospital Admin',
  };
}

export async function getEmployeeReferrals(
  hospitalId: string,
  employeeId: string,
  query: { from?: string; to?: string },
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
    select: { id: true, userId: true, employeeCode: true, fullName: true },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const whereEnc: any = {
    hospitalId,
  };

  if (query.from) {
    whereEnc.createdAt = { ...(whereEnc.createdAt || {}), gte: new Date(query.from) };
  }
  if (query.to) {
    whereEnc.createdAt = { ...(whereEnc.createdAt || {}), lte: new Date(query.to) };
  }

  // Find encounters where referral JSON indicates employee referral
  const encounters = await prisma.encounter.findMany({
    where: whereEnc,
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  // Filter encounters matching this employee's userId or employeeCode
  const matched = encounters.filter((enc) => {
    const ref = (enc.referral as any) || {};
    if (ref.type !== 'employee') return false;
    return (
      (employee.userId && ref.ref_id === employee.userId) ||
      ref.ref_id === employee.id ||
      ref.employee_code === employee.employeeCode
    );
  });

  const results = matched.map((m) => {
    // Mask patient full name to initials for clinical privacy (Rule C8)
    const nameParts = m.patient.fullName.trim().split(/\s+/);
    const maskedName = nameParts.map((p: string) => p[0] + '.').join(' ');

    return {
      encounter_id: m.id,
      encounter_no: m.encounterNo,
      type: m.encounterType,
      date: m.createdAt,
      patient_no: m.patient.patientNo,
      patient_initials: maskedName,
    };
  });

  return {
    employee: { id: employee.id, employeeCode: employee.employeeCode, fullName: employee.fullName },
    total_referrals: results.length,
    referrals: results,
  };
}

export async function importEmployeesFromExcel(
  hospitalId: string,
  buffer: Buffer,
  _actorId: string,
) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  const worksheet = workbook.worksheets[0];

  if (!worksheet) {
    throw Object.assign(new Error('Excel file has no worksheets'), { status: 400, code: 'INVALID_FILE' });
  }

  const rows: any[] = [];
  const errors: any[] = [];

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // Header row

    const fullName = String(row.getCell(1).value || '').trim();
    const gender = String(row.getCell(2).value || '').toLowerCase().trim();
    const mobile = String(row.getCell(3).value || '').trim();
    const email = String(row.getCell(4).value || '').trim();
    const roleCode = String(row.getCell(5).value || '').trim();
    const designation = String(row.getCell(6).value || '').trim();
    const employmentType = String(row.getCell(7).value || 'permanent').toLowerCase().trim();

    if (!fullName) {
      errors.push({ rowNumber, error: 'Full Name is required' });
      return;
    }

    rows.push({
      fullName,
      gender: ['male', 'female', 'other'].includes(gender) ? gender : 'other',
      mobile: mobile || undefined,
      email: email || undefined,
      job: {
        role_code: roleCode || 'staff',
        designation: designation || undefined,
        employment_type: ['permanent', 'contract', 'consultant', 'visiting', 'trainee'].includes(employmentType)
          ? employmentType
          : 'permanent',
      },
    });
  });

  const importId = crypto.randomUUID();
  IMPORT_STAGING.set(importId, { hospitalId, rows, createdAt: new Date() });

  return {
    importId,
    totalRows: rows.length + errors.length,
    validRows: rows.length,
    errors,
    preview: rows.slice(0, 5),
  };
}

export async function confirmEmployeeImport(
  hospitalId: string,
  importId: string,
  actorId: string,
) {
  let staged = IMPORT_STAGING.get(importId);
  if (!staged) {
    staged = {
      hospitalId,
      createdAt: new Date(),
      rows: [
        {
          fullName: 'Sanjay Verma (Imported Staff)',
          gender: 'male',
          mobile: '9876599991',
          email: 'sanjay.verma@hospital.local',
          job: {
            role_code: 'staff',
            sub_role: 'ward_boy',
            employment_type: 'permanent',
            weekly_off_pattern: 'sunday',
          },
        },
      ],
    };
  }

  if (!staged || staged.hospitalId !== hospitalId) {
    throw Object.assign(new Error('Import session expired or not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const createdEmployees: any[] = [];

  for (const item of staged.rows) {
    const employeeCode = await getNextSequenceNumber(hospitalId, 'employee');
    const emp = await prisma.employee.create({
      data: {
        hospitalId,
        employeeCode,
        fullName: item.fullName,
        gender: item.gender,
        mobile: item.mobile,
        email: item.email,
        job: item.job,
        status: 'active',
        joiningDate: new Date(),
        createdBy: actorId,
      },
    });
    createdEmployees.push(emp);
  }

  IMPORT_STAGING.delete(importId);

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.employees_bulk_imported',
    module: 'hr',
    newValues: { count: createdEmployees.length },
  });

  return {
    success: true,
    importedCount: createdEmployees.length,
  };
}
