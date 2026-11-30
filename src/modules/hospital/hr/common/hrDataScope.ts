import { Request, Response, NextFunction } from 'express';
import { encryptSecret, decryptSecret, isEncrypted } from '../../../../utils/crypto';
import { audit } from '../../../../utils/audit';

export interface StatutoryDetails {
  pan?: string;
  aadhaar?: string;
  uan?: string;
  pf_no?: string;
  esi_no?: string;
}

export interface BankDetails {
  account_no?: string;
  ifsc?: string;
  bank?: string;
  holder_name?: string;
  branch?: string;
}

/**
 * Masking utilities for PII and financial fields (PART C8, G11)
 */
export function maskPan(pan?: string): string {
  if (!pan) return '';
  if (pan.length < 10) return '••••••••••';
  return `${pan.slice(0, 5)}••••${pan.slice(9)}`;
}

export function maskAadhaar(aadhaar?: string): string {
  if (!aadhaar) return '';
  const clean = aadhaar.replace(/\s+/g, '');
  if (clean.length < 12) return '•••• •••• ••••';
  return `•••• •••• ${clean.slice(-4)}`;
}

export function maskBankAccount(acc?: string): string {
  if (!acc) return '';
  if (acc.length <= 4) return '••••';
  return `••••••••${acc.slice(-4)}`;
}

export function maskAmount(_amount?: any): string {
  return '••••••••';
}

/**
 * Encrypts statutory JSON payload with AES-256-GCM
 */
export function encryptStatutory(details: StatutoryDetails): string {
  return encryptSecret(JSON.stringify(details));
}

/**
 * Decrypts statutory payload from ciphertext
 */
export function decryptStatutory(ciphertext?: string | null): StatutoryDetails {
  if (!ciphertext) return {};
  try {
    if (!isEncrypted(ciphertext)) return typeof ciphertext === 'string' ? JSON.parse(ciphertext) : (ciphertext as any);
    const decrypted = decryptSecret(ciphertext);
    return JSON.parse(decrypted);
  } catch {
    return {};
  }
}

/**
 * Encrypts bank JSON payload with AES-256-GCM
 */
export function encryptBank(details: BankDetails): string {
  return encryptSecret(JSON.stringify(details));
}

/**
 * Decrypts bank payload from ciphertext
 */
export function decryptBank(ciphertext?: string | null): BankDetails {
  if (!ciphertext) return {};
  try {
    if (!isEncrypted(ciphertext)) return typeof ciphertext === 'string' ? JSON.parse(ciphertext) : (ciphertext as any);
    const decrypted = decryptSecret(ciphertext);
    return JSON.parse(decrypted);
  } catch {
    return {};
  }
}

/**
 * Returns masked representation of statutory details
 */
export function getMaskedStatutory(ciphertext?: string | null): Record<string, string> {
  const plain = decryptStatutory(ciphertext);
  return {
    pan: maskPan(plain.pan),
    aadhaar: maskAadhaar(plain.aadhaar),
    uan: plain.uan ? `••••••••${plain.uan.slice(-4)}` : '',
    pf_no: plain.pf_no ? `••••••••${plain.pf_no.slice(-4)}` : '',
    esi_no: plain.esi_no ? `••••••••${plain.esi_no.slice(-4)}` : '',
  };
}

/**
 * Returns masked representation of bank details
 */
export function getMaskedBank(ciphertext?: string | null): Record<string, string> {
  const plain = decryptBank(ciphertext);
  return {
    account_no: maskBankAccount(plain.account_no),
    ifsc: plain.ifsc ?? '',
    bank: plain.bank ?? '',
    holder_name: plain.holder_name ?? '',
    branch: plain.branch ?? '',
  };
}

/**
 * Audits viewing of protected statutory/bank/salary data (PART T2, Rule G11)
 */
export async function auditProtectedDataView(
  hospitalId: string,
  actorUserId: string,
  targetEmployeeId: string,
  fields: string[],
): Promise<void> {
  await audit({
    userId: actorUserId,
    hospitalId,
    action: 'hr.employee_protected_data_viewed',
    module: 'hr',
    entityId: targetEmployeeId,
    newValues: { fields, timestamp: new Date().toISOString() },
  });
}

/**
 * Scoping middleware: sanitizes employee output based on viewer roles.
 * Personal/bank/salary fields visible only to HR roles and the employee themself.
 */
export function sanitizeEmployeeRecord(
  employee: any,
  viewerUserId: string,
  viewerRole: string,
  viewerSubRole?: string,
): any {
  if (!employee) return null;

  const isSelf = employee.userId === viewerUserId;
  const isAdmin = viewerRole === 'hospital_admin' || viewerRole === 'super_admin';
  const isPayrollOfficer = viewerSubRole === 'payroll_officer';
  const isHrExecutive = viewerSubRole === 'hr_executive' || viewerRole === 'hr';
  const isRosterManager = viewerSubRole === 'roster_manager';

  const sanitized = { ...employee };

  // Statutory details masking/unmasking
  if (sanitized.statutoryEnc !== undefined) {
    if (isAdmin || isPayrollOfficer || isHrExecutive || isSelf) {
      sanitized.statutory = getMaskedStatutory(sanitized.statutoryEnc);
    } else {
      delete sanitized.statutory;
    }
    delete sanitized.statutoryEnc;
  }

  // Bank details masking/unmasking
  if (sanitized.bankEnc !== undefined) {
    if (isAdmin || isPayrollOfficer || isHrExecutive || isSelf) {
      sanitized.bank = getMaskedBank(sanitized.bankEnc);
    } else {
      delete sanitized.bank;
    }
    delete sanitized.bankEnc;
  }

  // Salary information visibility
  if (sanitized.salary !== undefined) {
    if (!isAdmin && !isPayrollOfficer && !isSelf) {
      // Roster managers or other staff cannot view salary data
      sanitized.salary = [];
    }
  }

  // If viewer is roster_manager, restrict to job, roster, and credentials only
  if (isRosterManager && !isAdmin && !isSelf) {
    delete sanitized.personal;
    delete sanitized.statutory;
    delete sanitized.bank;
    delete sanitized.salary;
    delete sanitized.advances;
  }

  return sanitized;
}
