import crypto from 'crypto';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';

export interface CredentialItem {
  id: string;
  type: string;
  reg_no: string;
  council: string;
  issue_date?: string;
  expiry_date: string;
  certificate_url?: string;
  verified: boolean;
  verified_by?: string | null;
  verified_at?: string | null;
  notes?: string;
}

export interface TrainingItem {
  id: string;
  name: string;
  completed_at: string;
  valid_till: string;
  certificate_url?: string;
  trainer?: string;
  score?: number | string;
  notes?: string;
}

function getTodayString(): string {
  const now = new Date();
  return now.toISOString().split('T')[0];
}

function addDaysToString(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

export async function listCredentials(
  hospitalId: string,
  query: {
    status?: string;
    type?: string;
    department?: string;
    page: number;
    limit: number;
  },
) {
  const employees = await prisma.employee.findMany({
    where: {
      hospitalId,
      status: 'active',
    },
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      job: true,
      credentials: true,
      user: {
        select: {
          id: true,
          role: true,
          subRole: true,
          status: true,
        },
      },
    },
  });

  const today = getTodayString();
  const next7Days = addDaysToString(today, 7);
  const next30Days = addDaysToString(today, 30);

  const flatList: any[] = [];

  for (const emp of employees) {
    // If department filter specified
    if (query.department && (emp.job as any)?.department_id !== query.department) {
      continue;
    }

    const creds = (emp.credentials as unknown as CredentialItem[]) || [];
    for (const cred of creds) {
      if (query.type && cred.type.toLowerCase() !== query.type.toLowerCase()) {
        continue;
      }

      const expiry = cred.expiry_date;
      const isExpired = expiry < today;
      const isExpiring7 = !isExpired && expiry <= next7Days;
      const isExpiring30 = !isExpired && expiry <= next30Days;
      const isValid = !isExpired;

      if (query.status === 'expired' && !isExpired) continue;
      if (query.status === 'expiring7' && !isExpiring7) continue;
      if (query.status === 'expiring30' && !isExpiring30) continue;
      if (query.status === 'valid' && !isValid) continue;
      if (query.status === 'unverified' && cred.verified) continue;

      flatList.push({
        ...cred,
        employee: {
          id: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          department_id: (emp.job as any)?.department_id,
          role_code: (emp.job as any)?.role_code,
          designation: (emp.job as any)?.designation,
          user: emp.user,
        },
        status_label: isExpired ? 'expired' : isExpiring7 ? 'expiring_7d' : isExpiring30 ? 'expiring_30d' : 'valid',
      });
    }
  }

  // Sort flat list: expired first, then expiring soonest
  flatList.sort((a, b) => (a.expiry_date || '').localeCompare(b.expiry_date || ''));

  const total = flatList.length;
  const skip = (query.page - 1) * query.limit;
  const items = flatList.slice(skip, skip + query.limit);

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

export async function addCredential(
  hospitalId: string,
  employeeId: string,
  data: {
    type: string;
    regNo: string;
    council: string;
    issueDate?: string;
    expiryDate: string;
    certificateUrl?: string;
    notes?: string;
  },
  actorId: string,
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const credentials = (employee.credentials as unknown as CredentialItem[]) || [];

  const newCred: CredentialItem = {
    id: crypto.randomUUID(),
    type: data.type,
    reg_no: data.regNo,
    council: data.council,
    issue_date: data.issueDate,
    expiry_date: data.expiryDate,
    certificate_url: data.certificateUrl,
    verified: false,
    verified_by: null,
    verified_at: null,
    notes: data.notes,
  };

  const updatedCredentials = [...credentials, newCred];

  await prisma.employee.update({
    where: { id: employee.id },
    data: {
      credentials: updatedCredentials as any,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.credential_added',
    module: 'hr',
    entityId: employee.id,
    newValues: { credentialId: newCred.id, type: newCred.type, reg_no: newCred.reg_no },
  });

  return newCred;
}

export async function updateCredential(
  hospitalId: string,
  employeeId: string,
  credId: string,
  data: {
    type?: string;
    regNo?: string;
    council?: string;
    issueDate?: string;
    expiryDate?: string;
    certificateUrl?: string;
    notes?: string;
  },
  actorId: string,
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const credentials = (employee.credentials as unknown as CredentialItem[]) || [];
  const index = credentials.findIndex((c) => c.id === credId);

  if (index === -1) {
    throw Object.assign(new Error('Credential not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const existing = credentials[index];
  const updated: CredentialItem = {
    ...existing,
    type: data.type ?? existing.type,
    reg_no: data.regNo ?? existing.reg_no,
    council: data.council ?? existing.council,
    issue_date: data.issueDate ?? existing.issue_date,
    expiry_date: data.expiryDate ?? existing.expiry_date,
    certificate_url: data.certificateUrl ?? existing.certificate_url,
    notes: data.notes ?? existing.notes,
  };

  // If core registration info changed, reset verification
  if (
    (data.regNo && data.regNo !== existing.reg_no) ||
    (data.council && data.council !== existing.council) ||
    (data.expiryDate && data.expiryDate !== existing.expiry_date)
  ) {
    updated.verified = false;
    updated.verified_at = null;
    updated.verified_by = null;
  }

  credentials[index] = updated;

  await prisma.employee.update({
    where: { id: employee.id },
    data: {
      credentials: credentials as any,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.credential_updated',
    module: 'hr',
    entityId: employee.id,
    newValues: { credentialId: credId, changes: data },
  });

  return updated;
}

export async function verifyCredential(
  hospitalId: string,
  employeeId: string,
  credId: string,
  data: { verified?: boolean; notes?: string },
  actorId: string,
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const credentials = (employee.credentials as unknown as CredentialItem[]) || [];
  const index = credentials.findIndex((c) => c.id === credId);

  if (index === -1) {
    throw Object.assign(new Error('Credential not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const existing = credentials[index];
  const verified = data.verified !== undefined ? data.verified : true;
  const verifiedAt = verified ? new Date().toISOString() : null;
  const verifiedBy = verified ? actorId : null;

  const updated: CredentialItem = {
    ...existing,
    verified,
    verified_at: verifiedAt,
    verified_by: verifiedBy,
    notes: data.notes ? `${existing.notes ? existing.notes + ' | ' : ''}${data.notes}` : existing.notes,
  };

  credentials[index] = updated;

  await prisma.employee.update({
    where: { id: employee.id },
    data: { credentials: credentials as any },
  });

  // Single Source of Truth Synchronization to users.profile.clinical
  if (employee.userId && verified) {
    const isClinicalCouncil =
      updated.type.toLowerCase().includes('council') ||
      updated.type.toLowerCase().includes('medical') ||
      updated.type.toLowerCase().includes('nursing') ||
      updated.type.toLowerCase().includes('dental') ||
      updated.type.toLowerCase().includes('pharmacy') ||
      updated.type.toLowerCase().includes('clinical') ||
      updated.type.toLowerCase().includes('mci') ||
      updated.type.toLowerCase().includes('registration');

    if (isClinicalCouncil) {
      const user = await prisma.user.findUnique({
        where: { id: employee.userId },
      });

      if (user) {
        const userProfile = (user.profile as Record<string, any>) || {};
        const clinical = (userProfile.clinical as Record<string, any>) || {};

        clinical.registration_no = updated.reg_no;
        clinical.registration_expiry = updated.expiry_date;
        clinical.council_name = updated.council;
        clinical.verified_at = updated.verified_at;
        clinical.verified_by = actorId;

        await prisma.user.update({
          where: { id: user.id },
          data: {
            profile: {
              ...userProfile,
              clinical,
            },
          },
        });
      }
    }
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.credential_verified',
    module: 'hr',
    entityId: employee.id,
    newValues: { credentialId: credId, verified, reg_no: updated.reg_no, expiry_date: updated.expiry_date },
  });

  return updated;
}

export async function addTraining(
  hospitalId: string,
  employeeId: string,
  data: {
    name: string;
    completedAt: string;
    validTill: string;
    certificateUrl?: string;
    trainer?: string;
    score?: number | string;
    notes?: string;
  },
  actorId: string,
) {
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const trainings = (employee.trainings as unknown as TrainingItem[]) || [];

  const newTraining: TrainingItem = {
    id: crypto.randomUUID(),
    name: data.name,
    completed_at: data.completedAt,
    valid_till: data.validTill,
    certificate_url: data.certificateUrl,
    trainer: data.trainer,
    score: data.score,
    notes: data.notes,
  };

  const updatedTrainings = [...trainings, newTraining];

  await prisma.employee.update({
    where: { id: employee.id },
    data: {
      trainings: updatedTrainings as any,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.training_added',
    module: 'hr',
    entityId: employee.id,
    newValues: { trainingId: newTraining.id, name: newTraining.name, valid_till: newTraining.valid_till },
  });

  return newTraining;
}

export async function listDueTrainings(
  hospitalId: string,
  query: {
    days: number;
    name?: string;
    department?: string;
    status: 'all' | 'due_soon' | 'overdue';
  },
) {
  const employees = await prisma.employee.findMany({
    where: {
      hospitalId,
      status: 'active',
    },
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      job: true,
      trainings: true,
    },
  });

  const today = getTodayString();
  const horizon = addDaysToString(today, query.days);

  const flatList: any[] = [];

  for (const emp of employees) {
    if (query.department && (emp.job as any)?.department_id !== query.department) {
      continue;
    }

    const trainings = (emp.trainings as unknown as TrainingItem[]) || [];
    for (const t of trainings) {
      if (query.name && !t.name.toLowerCase().includes(query.name.toLowerCase())) {
        continue;
      }

      const validTill = t.valid_till;
      const isOverdue = validTill < today;
      const isDueSoon = !isOverdue && validTill <= horizon;

      if (query.status === 'overdue' && !isOverdue) continue;
      if (query.status === 'due_soon' && !isDueSoon) continue;
      if (query.status === 'all' && !isOverdue && !isDueSoon) continue;

      flatList.push({
        ...t,
        employee: {
          id: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          department_id: (emp.job as any)?.department_id,
          designation: (emp.job as any)?.designation,
        },
        status_label: isOverdue ? 'overdue' : 'due_soon',
      });
    }
  }

  flatList.sort((a, b) => a.valid_till.localeCompare(b.valid_till));

  return {
    items: flatList,
    total: flatList.length,
  };
}

/**
 * Scan credentials and alert on expiring/expired council registrations (used by daily scheduled job).
 */
export async function scanAndAlertExpiringCredentials(hospitalId: string) {
  const employees = await prisma.employee.findMany({
    where: {
      hospitalId,
      status: 'active',
    },
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      userId: true,
      credentials: true,
    },
  });

  const today = getTodayString();
  const alertSummary = {
    expiredCount: 0,
    expiring7Count: 0,
    expiring30Count: 0,
  };

  for (const emp of employees) {
    const creds = (emp.credentials as unknown as CredentialItem[]) || [];
    for (const cred of creds) {
      const expiry = cred.expiry_date;
      if (!expiry) continue;

      if (expiry < today) {
        alertSummary.expiredCount++;
        // If linked user, ensure profile.clinical reflects expiry
        if (emp.userId) {
          const user = await prisma.user.findUnique({ where: { id: emp.userId } });
          if (user) {
            const profile = (user.profile as Record<string, any>) || {};
            const clinical = (profile.clinical as Record<string, any>) || {};
            clinical.registration_expiry = expiry;
            await prisma.user.update({
              where: { id: user.id },
              data: { profile: { ...profile, clinical } },
            });
          }
        }
      } else if (expiry <= addDaysToString(today, 7)) {
        alertSummary.expiring7Count++;
      } else if (expiry <= addDaysToString(today, 30)) {
        alertSummary.expiring30Count++;
      }
    }
  }

  return alertSummary;
}
