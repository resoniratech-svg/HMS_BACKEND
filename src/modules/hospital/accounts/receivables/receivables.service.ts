import { prisma } from '../../../../db/prisma';
import { DecimalHelper } from '../common/decimalHelper';
import { getNextSequenceNumber } from '../../common/numbering';
import { z } from 'zod';
import {
  ListReceivablesQuerySchema,
  SendReceivableReminderSchema,
  ReceivableWriteOffRequestSchema,
} from './receivables.schemas';

export interface ReceivableItem {
  hospital_id: string;
  ref_id: string;
  ref_type: string;
  payer_type: string;
  payer_party_id: string | null;
  payer_name: string;
  reference_no: string;
  total_amount: number;
  received_amount: number;
  outstanding_balance: number;
  due_since: string;
  age_days: number;
  bucket: string;
}

export async function getReceivablesSummary(hospitalId: string) {
  const rows = await prisma.$queryRaw<ReceivableItem[]>`
    SELECT 
      hospital_id,
      ref_id,
      ref_type,
      payer_type,
      payer_party_id,
      payer_name,
      reference_no,
      total_amount::float as total_amount,
      received_amount::float as received_amount,
      outstanding_balance::float as outstanding_balance,
      due_since::text as due_since,
      age_days::int as age_days,
      bucket
    FROM receivables_view
    WHERE hospital_id = ${hospitalId}::uuid
  `;

  let totalReceivables = 0;
  const byPayerType: Record<string, number> = {
    insurance: 0,
    scheme: 0,
    corporate: 0,
    patient: 0,
  };

  const byBucket: Record<string, number> = {
    '0-30': 0,
    '31-60': 0,
    '61-90': 0,
    '90+': 0,
  };

  for (const r of rows) {
    const bal = Number(r.outstanding_balance) || 0;
    totalReceivables = DecimalHelper.toNumber(DecimalHelper.add(totalReceivables, bal));

    const pType = r.payer_type || 'other';
    if (byPayerType[pType] !== undefined) {
      byPayerType[pType] = DecimalHelper.toNumber(DecimalHelper.add(byPayerType[pType], bal));
    } else {
      byPayerType[pType] = bal;
    }

    const b = r.bucket || '90+';
    if (byBucket[b] !== undefined) {
      byBucket[b] = DecimalHelper.toNumber(DecimalHelper.add(byBucket[b], bal));
    } else {
      byBucket[b] = bal;
    }
  }

  return {
    totalReceivables: DecimalHelper.toNumber(DecimalHelper.round(totalReceivables)),
    totalCount: rows.length,
    byPayerType: {
      insurance: DecimalHelper.toNumber(DecimalHelper.round(byPayerType.insurance)),
      scheme: DecimalHelper.toNumber(DecimalHelper.round(byPayerType.scheme)),
      corporate: DecimalHelper.toNumber(DecimalHelper.round(byPayerType.corporate)),
      patient: DecimalHelper.toNumber(DecimalHelper.round(byPayerType.patient)),
    },
    byBucket: {
      '0-30': DecimalHelper.toNumber(DecimalHelper.round(byBucket['0-30'])),
      '31-60': DecimalHelper.toNumber(DecimalHelper.round(byBucket['31-60'])),
      '61-90': DecimalHelper.toNumber(DecimalHelper.round(byBucket['61-90'])),
      '90+': DecimalHelper.toNumber(DecimalHelper.round(byBucket['90+'])),
    },
  };
}

export async function listReceivables(
  hospitalId: string,
  query: z.infer<typeof ListReceivablesQuerySchema>
) {
  let whereClause = `WHERE hospital_id = '${hospitalId}'::uuid`;

  if (query.payerType) {
    whereClause += ` AND payer_type = '${query.payerType}'`;
  }
  if (query.bucket) {
    whereClause += ` AND bucket = '${query.bucket}'`;
  }
  if (query.payerPartyId) {
    whereClause += ` AND payer_party_id = '${query.payerPartyId}'::uuid`;
  }
  if (query.search) {
    const safeSearch = query.search.replace(/'/g, "''");
    whereClause += ` AND (payer_name ILIKE '%${safeSearch}%' OR reference_no ILIKE '%${safeSearch}%')`;
  }

  const offset = (query.page - 1) * query.limit;

  const countQuery = `SELECT COUNT(*)::int as total FROM receivables_view ${whereClause}`;
  const dataQuery = `
    SELECT 
      hospital_id,
      ref_id,
      ref_type,
      payer_type,
      payer_party_id,
      payer_name,
      reference_no,
      total_amount::float as total_amount,
      received_amount::float as received_amount,
      outstanding_balance::float as outstanding_balance,
      due_since::text as due_since,
      age_days::int as age_days,
      bucket
    FROM receivables_view
    ${whereClause}
    ORDER BY age_days DESC
    LIMIT ${query.limit} OFFSET ${offset}
  `;

  const [countRes, items] = await Promise.all([
    prisma.$queryRawUnsafe<{ total: number }[]>(countQuery),
    prisma.$queryRawUnsafe<ReceivableItem[]>(dataQuery),
  ]);

  const total = countRes[0]?.total || 0;

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function sendReceivableReminder(
  hospitalId: string,
  input: z.infer<typeof SendReceivableReminderSchema>,
  userId?: string
) {
  const rows = await prisma.$queryRaw<ReceivableItem[]>`
    SELECT * FROM receivables_view
    WHERE hospital_id = ${hospitalId}::uuid AND ref_id = ${input.refId}::uuid
    LIMIT 1
  `;

  if (!rows || rows.length === 0) {
    throw Object.assign(new Error('Receivable item not found in active receivables ledger'), {
      status: 404,
      code: 'NOT_FOUND',
    });
  }

  const item = rows[0];

  const reminderLog = {
    refId: item.ref_id,
    refType: item.ref_type,
    payerName: item.payer_name,
    referenceNo: item.reference_no,
    outstandingBalance: Number(item.outstanding_balance),
    reminderType: input.reminderType,
    channel: input.channel,
    recipient: input.recipient || 'accounts@payer.com',
    dispatchedAt: new Date().toISOString(),
    dispatchedBy: userId,
    notes: input.notes || `Reminder for outstanding receivable of ₹${Number(item.outstanding_balance)}`,
  };

  // If payer_case, append to events
  if (item.ref_type === 'payer_case') {
    const pc = await prisma.payerCase.findUnique({ where: { id: item.ref_id } });
    if (pc) {
      const events = (pc.events as any[]) || [];
      events.push({
        type: 'receivable_reminder_sent',
        at: new Date().toISOString(),
        by: userId,
        reminderType: input.reminderType,
        channel: input.channel,
      });
      await prisma.payerCase.update({
        where: { id: item.ref_id },
        data: { events },
      });
    }
  }

  return {
    success: true,
    reminder: reminderLog,
  };
}

export async function requestReceivableWriteOff(
  hospitalId: string,
  input: z.infer<typeof ReceivableWriteOffRequestSchema>,
  actor: { sub: string; role: string; subRole?: string; branchId?: string | null }
) {
  const rows = await prisma.$queryRaw<ReceivableItem[]>`
    SELECT * FROM receivables_view
    WHERE hospital_id = ${hospitalId}::uuid AND ref_id = ${input.refId}::uuid
    LIMIT 1
  `;

  if (!rows || rows.length === 0) {
    throw Object.assign(new Error('Receivable item not found or balance is zero'), {
      status: 404,
      code: 'NOT_FOUND',
    });
  }

  const item = rows[0];
  const outstanding = Number(item.outstanding_balance);

  if (input.amount > outstanding + 0.01) {
    throw Object.assign(
      new Error(`Write-off amount (₹${input.amount}) exceeds outstanding balance (₹${outstanding})`),
      { status: 400, code: 'EXCEEDS_BALANCE' }
    );
  }

  const approvalType = item.ref_type === 'patient_due' ? 'write_off' : 'payer_write_off';
  const approvalNo = await getNextSequenceNumber(hospitalId, 'approval');

  const approval = await prisma.approval.create({
    data: {
      hospitalId,
      branchId: actor.branchId || null,
      approvalNo,
      approvalType,
      sourceType: item.ref_type,
      sourceId: item.ref_id,
      requestedBy: actor.sub,
      requestedRole: actor.subRole || actor.role,
      amount: DecimalHelper.toDecimal(input.amount),
      reason: input.reason,
      status: 'pending',
      payload: {
        refId: item.ref_id,
        refType: item.ref_type,
        payerType: item.payer_type,
        payerName: item.payer_name,
        referenceNo: item.reference_no,
        outstandingBalance: outstanding,
        notes: input.notes,
      },
    },
  });

  if (item.ref_type === 'payer_case') {
    await prisma.payerCase.update({
      where: { id: item.ref_id },
      data: { writeOffApprovalId: approval.id },
    });
  }

  return approval;
}
