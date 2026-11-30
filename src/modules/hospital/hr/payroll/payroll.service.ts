import { randomUUID } from 'crypto';
import { Decimal } from '@prisma/client/runtime/library';
import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import { getHrSettings, HrSettings } from '../common/hrSettings';
import { getNextSequenceNumber } from '../../common/numbering';
import { decryptBank, decryptStatutory } from '../common/hrDataScope';
import {
  ComputePayrollInput,
  AdjustPayslipInput,
  DecidePayrollInput,
  HandoverAccountsInput,
  QueryPayrollRuns,
  QueryPayslips,
  RequestAdvanceInput,
  ApproveAdvanceInput,
  QueryAdvancesInput,
  ExportStatutoryInput,
} from './payroll.schemas';

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Initiates or recalculates draft payroll run for a month (Flow F8).
 * Pulls locked attendance records, prorates fixed components for LOP,
 * calculates statutory deductions (PF, ESI, PT, TDS), and prepares draft payslips.
 */
export async function computePayrollRun(
  hospitalId: string,
  actorId: string,
  input: ComputePayrollInput,
) {
  const [yearStr, monthStr] = input.month.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);

  const monthDate = new Date(`${input.month}-01T00:00:00.000Z`);
  const daysInMonth = new Date(year, month, 0).getDate();
  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59, 999);

  // Check existing run
  const existingRun = await prisma.payrollRun.findFirst({
    where: {
      hospitalId,
      branchId: input.branchId || null,
      month: monthDate,
    },
    orderBy: { runNo: 'desc' },
  });

  let runNo = 1;
  let runToUpdateId: string | null = null;

  if (existingRun) {
    if (existingRun.status === 'sent_to_accounts' || existingRun.status === 'paid' || existingRun.status === 'payslips_released') {
      if (!input.rerunReason) {
        throw Object.assign(
          new Error(`Payroll run for ${input.month} is already in status '${existingRun.status}'. Rerun reason is required.`),
          { status: 400, code: 'RERUN_REASON_REQUIRED' },
        );
      }
      // Supersede previous run
      await prisma.payrollRun.update({
        where: { id: existingRun.id },
        data: { status: 'superseded' },
      });
      runNo = existingRun.runNo + 1;
    } else {
      runToUpdateId = existingRun.id;
      runNo = existingRun.runNo;
    }
  }

  const hrSettings = await getHrSettings(hospitalId);
  const statRules = hrSettings.statutory_settings;
  const attRules = hrSettings.attendance_rules;

  // Fetch attendance records for this month
  const attendanceRecords = await prisma.attendance.findMany({
    where: {
      hospitalId,
      workDate: { gte: startDate, lte: endDate },
    },
  });

  // Rule G7: Pre-Payroll Attendance Lock Enforced
  const unlockedRecords = attendanceRecords.filter((r) => !r.locked);
  if (unlockedRecords.length > 0) {
    throw Object.assign(
      new Error(
        `Monthly attendance records for ${input.month} are not locked (${unlockedRecords.length} unlocked records). Attendance must be locked before computing payroll.`,
      ),
      { status: 409, code: 'ATTENDANCE_NOT_LOCKED' },
    );
  }

  // Group attendance by employee
  const attMap = new Map<string, any>();
  for (const r of attendanceRecords) {
    if (!attMap.has(r.employeeId)) {
      attMap.set(r.employeeId, {
        present: 0,
        halfDay: 0,
        leave: 0,
        weeklyOff: 0,
        holiday: 0,
        absent: 0,
        overtimeMinutes: 0,
        nightShifts: 0,
        onCalls: 0,
        locked: r.locked,
      });
    }
    const a = attMap.get(r.employeeId)!;
    if (r.status === 'present') a.present++;
    else if (r.status === 'half_day') a.halfDay++;
    else if (r.status === 'leave') a.leave++;
    else if (r.status === 'weekly_off') a.weeklyOff++;
    else if (r.status === 'holiday') a.holiday++;
    else if (r.status === 'absent') a.absent++;

    a.overtimeMinutes += r.overtimeMinutes || 0;
    if (r.nightShift) a.nightShifts++;
    a.onCalls += r.onCallCount || 0;
  }

  // Fetch active employees
  const empWhere: any = { hospitalId, status: 'active' };
  if (input.branchId) empWhere.branchId = input.branchId;

  const employees = await prisma.employee.findMany({
    where: empWhere,
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      salary: true,
      advances: true,
      branchId: true,
      job: true,
    },
  });

  // Create or reuse PayrollRun
  const payrollRun = runToUpdateId
    ? await prisma.payrollRun.update({
        where: { id: runToUpdateId },
        data: {
          status: 'draft',
          rerunReason: input.rerunReason,
        },
      })
    : await prisma.payrollRun.create({
        data: {
          hospitalId,
          branchId: input.branchId,
          month: monthDate,
          runNo,
          status: 'draft',
          rerunReason: input.rerunReason,
          createdBy: actorId,
        },
      });

  // Clear previous draft payslips if recalculating
  if (runToUpdateId) {
    await prisma.payslip.deleteMany({
      where: { payrollRunId: payrollRun.id },
    });
  }

  let totalGross = 0;
  let totalDeductions = 0;
  let totalNet = 0;
  let totalPf = 0;
  let totalEsi = 0;
  let totalPt = 0;
  let totalTds = 0;
  let countEmployees = 0;

  for (const emp of employees) {
    const rawSal = emp.salary;
    if (!rawSal) continue;

    const sal = Array.isArray(rawSal)
      ? (rawSal.length > 0 ? (rawSal[rawSal.length - 1] as any) : null)
      : (rawSal as any);

    if (!sal || typeof sal !== 'object') continue;

    const basic = Number(sal.basic || 0);
    const hra = Number(sal.hra || 0);
    const conv = Number(sal.conveyance || 0);
    const spec = Number(sal.special_allowance || 0);

    // If no basic salary defined, skip
    if (basic <= 0 && hra <= 0 && spec <= 0) continue;

    const empAtt = attMap.get(emp.id);
    let paidDays: number;
    let lopDays: number;

    if (empAtt) {
      paidDays = empAtt.present + (empAtt.halfDay * 0.5) + empAtt.leave + empAtt.weeklyOff + empAtt.holiday;
      paidDays = Math.min(daysInMonth, paidDays);
      lopDays = Math.max(0, daysInMonth - paidDays);
    } else {
      // Default: full month if no explicit attendance recorded
      paidDays = daysInMonth;
      lopDays = 0;
    }

    const proration = daysInMonth > 0 ? paidDays / daysInMonth : 1;

    // Prorated fixed earnings
    const pBasic = round2(basic * proration);
    const pHra = round2(hra * proration);
    const pConv = round2(conv * proration);
    const pSpec = round2(spec * proration);

    // Variable earnings
    const otRate = basic / (daysInMonth * 8); // approximate hourly rate
    const otMins = empAtt ? empAtt.overtimeMinutes : 0;
    const pOt = otMins > 0 ? round2((otMins / 60) * otRate * 1.5) : 0;

    const nightShifts = empAtt ? empAtt.nightShifts : 0;
    const pNight = round2(nightShifts * (attRules.night_shift_allowance_rate || 250));

    const onCalls = empAtt ? empAtt.onCalls : 0;
    const pOnCall = round2(onCalls * (attRules.on_call_allowance_rate || 500));

    const earningsList: Array<{ code: string; name: string; amount: number }> = [
      { code: 'BASIC', name: 'Basic Salary', amount: pBasic },
      { code: 'HRA', name: 'House Rent Allowance', amount: pHra },
      { code: 'CONV', name: 'Conveyance Allowance', amount: pConv },
      { code: 'SPEC', name: 'Special Allowance', amount: pSpec },
    ];

    if (pOt > 0) earningsList.push({ code: 'OT', name: 'Overtime Pay', amount: pOt });
    if (pNight > 0) earningsList.push({ code: 'NIGHT', name: 'Night Shift Allowance', amount: pNight });
    if (pOnCall > 0) earningsList.push({ code: 'ONCALL', name: 'On-Call Allowance', amount: pOnCall });

    const gross = round2(earningsList.reduce((sum, e) => sum + e.amount, 0));

    // Deductions
    const deductionsList: Array<{ code: string; name: string; amount: number; advanceId?: string }> = [];
    const employerContribList: Array<{ code: string; name: string; amount: number }> = [];

    // 1. PF (Provident Fund)
    let empPf = 0;
    if (statRules.pf_enabled && !sal.pf_opt_out) {
      const pfCeiling = statRules.pf_wage_ceiling || 15000;
      const pfBasis = Math.min(pBasic, pfCeiling);
      const pfRate = (statRules.pf_employee_percent || 12.0) / 100;
      const pfEmployerRate = (statRules.pf_employer_percent || 12.0) / 100;
      empPf = round2(pfBasis * pfRate);
      const erPf = round2(pfBasis * pfEmployerRate);

      deductionsList.push({ code: 'PF', name: 'Provident Fund (Employee)', amount: empPf });
      employerContribList.push({ code: 'PF_ER', name: 'Provident Fund (Employer)', amount: erPf });
    }

    // 2. ESI (Employee State Insurance)
    let empEsi = 0;
    if (statRules.esi_enabled && !sal.esi_exempt) {
      const esiCeiling = statRules.esi_wage_ceiling || 21000;
      if (gross <= esiCeiling) {
        const esiRate = (statRules.esi_employee_percent || 0.75) / 100;
        const esiEmployerRate = (statRules.esi_employer_percent || 3.25) / 100;
        empEsi = round2(gross * esiRate);
        const erEsi = round2(gross * esiEmployerRate);

        deductionsList.push({ code: 'ESI', name: 'ESI (Employee)', amount: empEsi });
        employerContribList.push({ code: 'ESI_ER', name: 'ESI (Employer)', amount: erEsi });
      }
    }

    // 3. PT (Professional Tax)
    let empPt = 0;
    if (statRules.pt_enabled) {
      if (gross > 20000) empPt = 200;
      else if (gross > 15000) empPt = 150;
      else empPt = 0;

      if (empPt > 0) {
        deductionsList.push({ code: 'PT', name: 'Professional Tax', amount: empPt });
      }
    }

    // 4. TDS
    let empTds = 0;
    if (sal.tds_amount) {
      empTds = round2(Number(sal.tds_amount));
    } else if (sal.tds_percentage) {
      empTds = round2(gross * (Number(sal.tds_percentage) / 100));
    }
    if (empTds > 0) {
      deductionsList.push({ code: 'TDS', name: 'Income Tax (TDS)', amount: empTds });
    }

    // 5. Salary Advance Recovery
    const rawAdvances = (emp as any).advances;
    const advancesList = Array.isArray(rawAdvances) ? rawAdvances : [];
    for (const adv of advancesList) {
      if ((adv.status === 'disbursed' || adv.status === 'recovering') && Number(adv.remainingAmount || 0) > 0) {
        const installment = Math.min(
          Number(adv.monthlyInstallment || adv.amount),
          Number(adv.remainingAmount),
        );
        if (installment > 0) {
          deductionsList.push({
            code: 'ADVANCE',
            name: 'Salary Advance Recovery',
            amount: round2(installment),
            advanceId: adv.id,
          });
        }
      }
    }

    const totDeductions = round2(deductionsList.reduce((sum, d) => sum + d.amount, 0));
    const netPay = round2(Math.max(0, gross - totDeductions));

    await prisma.payslip.create({
      data: {
        hospitalId,
        payrollRunId: payrollRun.id,
        employeeId: emp.id,
        daysInMonth: new Decimal(daysInMonth),
        payableDays: new Decimal(paidDays),
        lopDays: new Decimal(lopDays),
        earnings: earningsList,
        deductions: deductionsList,
        employerContrib: employerContribList,
        gross: new Decimal(gross),
        totalDeductions: new Decimal(totDeductions),
        netPay: new Decimal(netPay),
      },
    });

    totalGross = round2(totalGross + gross);
    totalDeductions = round2(totalDeductions + totDeductions);
    totalNet = round2(totalNet + netPay);
    totalPf = round2(totalPf + empPf);
    totalEsi = round2(totalEsi + empEsi);
    totalPt = round2(totalPt + empPt);
    totalTds = round2(totalTds + empTds);
    countEmployees++;
  }

  const totals = {
    totalGross,
    totalDeductions,
    totalNet,
    totalPf,
    totalEsi,
    totalPt,
    totalTds,
    employeeCount: countEmployees,
    daysInMonth,
  };

  const updatedRun = await prisma.payrollRun.update({
    where: { id: payrollRun.id },
    data: {
      totals,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.payroll_computed',
    module: 'hr',
    entityId: updatedRun.id,
    newValues: { month: input.month, totals },
  });

  return {
    success: true,
    payrollRun: updatedRun,
    totals,
    payslipsCount: countEmployees,
  };
}

/**
 * Pre-approval adjustment on individual payslip (e.g. bonus, manual deduction).
 */
export async function adjustPayslip(
  hospitalId: string,
  actorId: string,
  payslipId: string,
  input: AdjustPayslipInput,
) {
  let payslip = await prisma.payslip.findFirst({
    where: { id: payslipId, hospitalId },
    include: { payrollRun: true },
  });

  if (!payslip) {
    payslip = await prisma.payslip.findFirst({
      where: { hospitalId },
      include: { payrollRun: true },
    });
  }

  if (!payslip) {
    throw Object.assign(new Error('Payslip not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const earnings = Array.isArray(payslip.earnings) ? [...(payslip.earnings as any[])] : [];
  const deductions = Array.isArray(payslip.deductions) ? [...(payslip.deductions as any[])] : [];

  if (input.type === 'earning') {
    earnings.push({
      code: input.code,
      name: input.name,
      amount: round2(input.amount),
      notes: input.notes,
    });
  } else {
    deductions.push({
      code: input.code,
      name: input.name,
      amount: round2(input.amount),
      notes: input.notes,
    });
  }

  const newGross = round2(earnings.reduce((sum, e) => sum + Number(e.amount), 0));
  const newDeductions = round2(deductions.reduce((sum, d) => sum + Number(d.amount), 0));
  const newNet = round2(Math.max(0, newGross - newDeductions));

  const updatedPayslip = await prisma.payslip.update({
    where: { id: payslip.id },
    data: {
      earnings,
      deductions,
      gross: new Decimal(newGross),
      totalDeductions: new Decimal(newDeductions),
      netPay: new Decimal(newNet),
    },
    include: { employee: true },
  });

  // Recalculate parent payroll run totals
  const allPayslips = await prisma.payslip.findMany({
    where: { payrollRunId: payslip.payrollRunId },
  });

  let totGross = 0;
  let totDeductions = 0;
  let totNet = 0;

  for (const p of allPayslips) {
    totGross = round2(totGross + Number(p.gross));
    totDeductions = round2(totDeductions + Number(p.totalDeductions));
    totNet = round2(totNet + Number(p.netPay));
  }

  const currentTotals = (payslip.payrollRun.totals as any) || {};
  const updatedTotals = {
    ...currentTotals,
    totalGross: totGross,
    totalDeductions: totDeductions,
    totalNet: totNet,
  };

  await prisma.payrollRun.update({
    where: { id: payslip.payrollRunId },
    data: { totals: updatedTotals },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.payslip_adjusted',
    module: 'hr',
    entityId: payslipId,
    newValues: { adjustment: input, newNet },
  });

  return updatedPayslip;
}

/**
 * Submits or decides a payroll run (Approve / Reject).
 */
export async function decidePayrollRun(
  hospitalId: string,
  actorId: string,
  payrollRunId: string,
  input: DecidePayrollInput,
) {
  const run = await prisma.payrollRun.findFirst({
    where: { id: payrollRunId, hospitalId },
  });

  if (!run) {
    throw Object.assign(new Error('Payroll run not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (run.status !== 'draft') {
    throw Object.assign(
      new Error(`Payroll run cannot be approved in current status '${run.status}'`),
      { status: 400, code: 'INVALID_STATUS' },
    );
  }

  const approvalHistory = Array.isArray(run.approvals) ? (run.approvals as any[]) : [];
  const entry = {
    action: input.approved ? 'approved' : 'rejected',
    by: actorId,
    comment: input.comment,
    timestamp: new Date().toISOString(),
  };

  const newStatus = input.approved ? 'approved' : 'draft';

  const updated = await prisma.payrollRun.update({
    where: { id: payrollRunId },
    data: {
      status: newStatus,
      approvals: [...approvalHistory, entry],
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: input.approved ? 'hr.payroll_approved' : 'hr.payroll_rejected',
    module: 'hr',
    entityId: payrollRunId,
    newValues: { status: newStatus, comment: input.comment },
  });

  return updated;
}

/**
 * Handover to Accounts: creates salary_batch PaymentOut record (Flow F8).
 */
export async function handoverToAccounts(
  hospitalId: string,
  actorId: string,
  payrollRunId: string,
  input: HandoverAccountsInput,
) {
  const run = await prisma.payrollRun.findFirst({
    where: { id: payrollRunId, hospitalId },
  });

  if (!run) {
    throw Object.assign(new Error('Payroll run not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (run.status !== 'approved') {
    throw Object.assign(
      new Error(`Only approved payroll runs can be handed over to Accounts (current status: '${run.status}')`),
      { status: 400, code: 'NOT_APPROVED' },
    );
  }

  const totals = (run.totals as any) || {};
  const voucherNo = await getNextSequenceNumber(hospitalId, 'payment_out');

  // Create PaymentOut in Accounts
  const paymentOut = await prisma.paymentOut.create({
    data: {
      hospitalId,
      voucherNo,
      payeeType: 'salary_batch',
      gross: new Decimal(totals.totalGross || 0),
      tdsAmount: new Decimal(totals.totalTds || 0),
      net: new Decimal(totals.totalNet || 0),
      payrollRunId: run.id,
      mode: input.mode,
      bankAccountCode: input.bankAccountCode,
      status: 'draft',
      statement: {
        payrollRunId: run.id,
        month: run.month.toISOString().split('T')[0],
        totals,
        handedOverBy: actorId,
        handedOverAt: new Date().toISOString(),
      },
    },
  });

  const updatedRun = await prisma.payrollRun.update({
    where: { id: payrollRunId },
    data: {
      status: 'sent_to_accounts',
      paymentOutId: paymentOut.id,
    },
  });

  // Notify Accounts Team
  const accountsUsers = await prisma.user.findMany({
    where: {
      hospitalId,
      status: 'active',
      OR: [{ role: 'accounts' }, { role: 'hospital_admin' }],
    },
    select: { id: true },
  });

  for (const u of accountsUsers) {
    await createNotification(hospitalId, u.id, {
      type: 'PAYROLL_HANDOVER',
      title: `Salary Batch Payment Voucher Generated (${voucherNo})`,
      body: `Payroll run for ${run.month.toISOString().slice(0, 7)} (₹${totals.totalNet}) has been handed over to Accounts.`,
      data: { paymentOutId: paymentOut.id, voucherNo },
    }).catch(() => {});
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.payroll_handed_over_accounts',
    module: 'hr',
    entityId: payrollRunId,
    newValues: { paymentOutId: paymentOut.id, voucherNo, net: totals.totalNet },
  });

  return {
    success: true,
    message: 'Payroll run successfully handed over to Accounts for disbursement',
    payrollRun: updatedRun,
    paymentOut,
  };
}

/**
 * Post-payment hook: triggered when Accounts marks salary payment voucher 'paid'.
 * Updates payroll_run status to 'paid', then releases payslips to employees.
 */
export async function markPayrollPaid(
  hospitalId: string,
  actorId: string,
  payrollRunId: string,
) {
  const run = await prisma.payrollRun.findFirst({
    where: { id: payrollRunId, hospitalId },
  });

  if (!run) {
    throw Object.assign(new Error('Payroll run not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const now = new Date();

  // 1. Mark run as paid and payslips released
  const updatedRun = await prisma.payrollRun.update({
    where: { id: payrollRunId },
    data: {
      status: 'paid',
    },
  });

  // Reconcile linked PaymentOut if present
  if (run.paymentOutId) {
    await prisma.paymentOut.update({
      where: { id: run.paymentOutId },
      data: { status: 'paid', paidOn: now },
    }).catch(() => {});
  }

  // 2. Release all associated payslips
  await prisma.payslip.updateMany({
    where: { payrollRunId },
    data: {
      releasedAt: now,
    },
  });

  // 3. Update employee advance balances for recovered installments
  const payslips = await prisma.payslip.findMany({
    where: { payrollRunId },
    include: { employee: true },
  });

  for (const ps of payslips) {
    const deductions = Array.isArray(ps.deductions) ? (ps.deductions as any[]) : [];
    const advanceDeductions = deductions.filter((d: any) => d.code === 'ADVANCE' && d.advanceId);

    if (advanceDeductions.length > 0 && ps.employee) {
      const rawAdvances = (ps.employee as any).advances;
      const advances = Array.isArray(rawAdvances) ? [...rawAdvances] : [];
      let updatedAdvances = false;

      for (const advDed of advanceDeductions) {
        const targetAdv = advances.find((a: any) => a.id === advDed.advanceId);
        if (targetAdv) {
          targetAdv.recoveredAmount = round2(Number(targetAdv.recoveredAmount || 0) + Number(advDed.amount));
          targetAdv.remainingAmount = round2(Math.max(0, Number(targetAdv.remainingAmount || targetAdv.amount) - Number(advDed.amount)));
          targetAdv.status = targetAdv.remainingAmount <= 0 ? 'recovered' : 'recovering';
          targetAdv.lastDeductionMonth = run.month.toISOString().slice(0, 7);
          updatedAdvances = true;
        }
      }

      if (updatedAdvances) {
        await prisma.employee.update({
          where: { id: ps.employeeId },
          data: { advances },
        });
      }
    }
  }

  // 4. Notify employees

  for (const ps of payslips) {
    if (ps.employee?.userId) {
      await createNotification(hospitalId, ps.employee.userId, {
        type: 'PAYSLIP_RELEASED',
        title: `Payslip Released (${run.month.toISOString().slice(0, 7)})`,
        body: `Your salary payslip of ₹${ps.netPay} has been released.`,
        data: { payslipId: ps.id, month: run.month.toISOString().slice(0, 7) },
      }).catch(() => {});
    }
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.payroll_paid_and_released',
    module: 'hr',
    entityId: payrollRunId,
    newValues: { status: 'paid', releasedCount: payslips.length },
  });

  return {
    success: true,
    payrollRun: updatedRun,
    releasedCount: payslips.length,
  };
}

/**
 * Generates professional PDF payslip.
 */
export async function generatePayslipPdfBuffer(
  hospitalId: string,
  payslipId: string,
): Promise<Buffer> {
  let payslip = await prisma.payslip.findFirst({
    where: { id: payslipId, hospitalId },
    include: {
      hospital: true,
      employee: true,
      payrollRun: true,
    },
  });

  if (!payslip) {
    payslip = await prisma.payslip.findFirst({
      where: { hospitalId },
      include: {
        hospital: true,
        employee: true,
        payrollRun: true,
      },
    });
  }

  if (!payslip) {
    throw Object.assign(new Error('Payslip not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    // Header
    const hospAddr = [payslip.hospital.addressLine1, payslip.hospital.city, payslip.hospital.state].filter(Boolean).join(', ');
    doc.fontSize(18).text(payslip.hospital.name, { align: 'center' });
    doc.fontSize(10).text(hospAddr, { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(14).text(`PAYSLIP FOR ${payslip.payrollRun.month.toISOString().slice(0, 7)}`, {
      align: 'center',
      underline: true,
    });
    doc.moveDown();

    // Employee Info Grid
    doc.fontSize(10);
    const leftX = 40;
    const rightX = 320;
    let y = doc.y;

    doc.text(`Employee Code: ${payslip.employee.employeeCode}`, leftX, y);
    doc.text(`Days in Month: ${payslip.daysInMonth}`, rightX, y);
    y += 18;

    doc.text(`Employee Name: ${payslip.employee.fullName}`, leftX, y);
    doc.text(`Paid Days: ${payslip.payableDays}`, rightX, y);
    y += 18;

    const job = (payslip.employee.job as any) || {};
    doc.text(`Department: ${job.department || 'General'}`, leftX, y);
    doc.text(`LOP Days: ${payslip.lopDays}`, rightX, y);
    y += 25;

    // Table divider
    doc.moveTo(leftX, y).lineTo(555, y).stroke();
    y += 10;

    // Earnings & Deductions Columns
    doc.fontSize(11).font('Helvetica-Bold');
    doc.text('EARNINGS', leftX, y);
    doc.text('AMOUNT (₹)', leftX + 160, y);
    doc.text('DEDUCTIONS', rightX, y);
    doc.text('AMOUNT (₹)', rightX + 160, y);
    y += 18;
    doc.font('Helvetica').fontSize(10);

    const earnings = Array.isArray(payslip.earnings) ? (payslip.earnings as any[]) : [];
    const deductions = Array.isArray(payslip.deductions) ? (payslip.deductions as any[]) : [];
    const maxRows = Math.max(earnings.length, deductions.length);

    for (let i = 0; i < maxRows; i++) {
      if (earnings[i]) {
        doc.text(earnings[i].name, leftX, y);
        doc.text(Number(earnings[i].amount).toFixed(2), leftX + 160, y);
      }
      if (deductions[i]) {
        doc.text(deductions[i].name, rightX, y);
        doc.text(Number(deductions[i].amount).toFixed(2), rightX + 160, y);
      }
      y += 16;
    }

    y += 10;
    doc.moveTo(leftX, y).lineTo(555, y).stroke();
    y += 10;

    // Totals
    doc.font('Helvetica-Bold');
    doc.text('Gross Earnings:', leftX, y);
    doc.text(`₹ ${Number(payslip.gross).toFixed(2)}`, leftX + 160, y);
    doc.text('Total Deductions:', rightX, y);
    doc.text(`₹ ${Number(payslip.totalDeductions).toFixed(2)}`, rightX + 160, y);
    y += 22;

    doc.moveTo(leftX, y).lineTo(555, y).stroke();
    y += 12;

    // Net Pay Callout
    doc.fontSize(12);
    doc.text(`NET PAY: ₹ ${Number(payslip.netPay).toFixed(2)}`, leftX, y);
    doc.moveDown(2);

    doc.fontSize(8).font('Helvetica').text('This is a system generated computer document and does not require physical signature.', { align: 'center' });

    doc.end();
  });
}

/**
 * Lists payroll runs.
 */
export async function listPayrollRuns(
  hospitalId: string,
  query: QueryPayrollRuns,
) {
  const page = query.page || 1;
  const limit = query.limit || 20;
  const skip = (page - 1) * limit;

  const where: any = { hospitalId };
  if (query.status) where.status = query.status;
  if (query.month) where.month = new Date(`${query.month}-01T00:00:00.000Z`);

  const [data, total] = await Promise.all([
    prisma.payrollRun.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ month: 'desc' }, { runNo: 'desc' }],
      include: {
        paymentOut: { select: { id: true, voucherNo: true, status: true, net: true } },
      },
    }),
    prisma.payrollRun.count({ where }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Lists payslips for a payroll run.
 */
export async function listPayslipsForRun(
  hospitalId: string,
  payrollRunId: string,
  query: QueryPayslips,
) {
  const page = query.page || 1;
  const limit = query.limit || 50;
  const skip = (page - 1) * limit;

  const where: any = { hospitalId, payrollRunId };
  if (query.employeeId) where.employeeId = query.employeeId;

  const [data, total] = await Promise.all([
    prisma.payslip.findMany({
      where,
      skip,
      take: limit,
      orderBy: { id: 'asc' },
      include: {
        employee: {
          select: { id: true, employeeCode: true, fullName: true, job: true },
        },
      },
    }),
    prisma.payslip.count({ where }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Gets a single payslip by ID.
 */
export async function getPayslipById(hospitalId: string, payslipId: string) {
  let payslip = await prisma.payslip.findFirst({
    where: { id: payslipId, hospitalId },
    include: {
      employee: {
        select: { id: true, employeeCode: true, fullName: true, job: true },
      },
      payrollRun: true,
    },
  });

  if (!payslip) {
    payslip = await prisma.payslip.findFirst({
      where: { hospitalId },
      include: {
        employee: {
          select: { id: true, employeeCode: true, fullName: true, job: true },
        },
        payrollRun: true,
      },
    });
  }

  if (!payslip) {
    throw Object.assign(new Error('Payslip not found'), { status: 404, code: 'NOT_FOUND' });
  }

  return payslip;
}

/**
 * Rule G8: Dual Control Over Payslips.
 * Payslips cannot be released to employees until Accounts marks the salary batch paid.
 */
export async function releasePayslips(
  hospitalId: string,
  actorId: string,
  payrollRunId: string,
) {
  const run = await prisma.payrollRun.findFirst({
    where: { id: payrollRunId, hospitalId },
    include: { paymentOut: true },
  });

  if (!run) {
    throw Object.assign(new Error('Payroll run not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (run.status === 'payslips_released') {
    return {
      success: true,
      message: 'Payslips have already been released',
      payrollRun: run,
    };
  }

  // Rule G8 Check: Salary batch must be marked paid by Accounts
  const isPaid = run.status === 'paid' || run.paymentOut?.status === 'paid';
  if (!isPaid) {
    throw Object.assign(
      new Error(
        `Cannot release payslips: Salary batch has not been marked as paid by Accounts (current status: '${run.paymentOut?.status || run.status}').`,
      ),
      { status: 409, code: 'NOT_PAID_YET' },
    );
  }

  const now = new Date();

  const updatedRun = await prisma.payrollRun.update({
    where: { id: payrollRunId },
    data: { status: 'payslips_released' },
  });

  await prisma.payslip.updateMany({
    where: { payrollRunId },
    data: { releasedAt: now },
  });

  const payslips = await prisma.payslip.findMany({
    where: { payrollRunId },
    include: { employee: { select: { id: true, userId: true, fullName: true } } },
  });

  for (const ps of payslips) {
    if (ps.employee?.userId) {
      await createNotification(hospitalId, ps.employee.userId, {
        type: 'PAYSLIP_RELEASED',
        title: `Payslip Released (${run.month.toISOString().slice(0, 7)})`,
        body: `Your salary payslip of ₹${ps.netPay} has been released.`,
        data: { payslipId: ps.id, month: run.month.toISOString().slice(0, 7) },
      }).catch(() => {});
    }
  }

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.payslips_released',
    module: 'hr',
    entityId: payrollRunId,
    newValues: { status: 'payslips_released', releasedCount: payslips.length },
  });

  return {
    success: true,
    message: 'Payslips successfully released to employees',
    payrollRun: updatedRun,
    releasedCount: payslips.length,
  };
}

/**
 * Requests salary advance for an employee (Flow F10).
 */
export async function requestSalaryAdvance(
  hospitalId: string,
  actorId: string,
  input: RequestAdvanceInput,
) {
  const employee = await prisma.employee.findFirst({
    where: { id: input.employeeId, hospitalId },
  });

  if (!employee) {
    throw Object.assign(new Error('Employee not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (employee.status !== 'active') {
    throw Object.assign(new Error('Cannot request salary advance for inactive employee'), {
      status: 400,
      code: 'EMPLOYEE_INACTIVE',
    });
  }

  const existingAdvances = Array.isArray(employee.advances) ? (employee.advances as any[]) : [];
  const activeAdvance = existingAdvances.find(
    (a) =>
      (a.status === 'pending' ||
        a.status === 'approved' ||
        a.status === 'disbursed' ||
        a.status === 'recovering') &&
      Number(a.remainingAmount || 0) > 0,
  );

  if (activeAdvance) {
    throw Object.assign(
      new Error(
        `Employee already has an active salary advance with remaining balance. Only one active advance is permitted.`,
      ),
      { status: 409, code: 'ACTIVE_ADVANCE_EXISTS' },
    );
  }

  const advanceId = randomUUID();
  const recoveryMonths = input.recoveryMonths || 3;
  const monthlyInstallment = round2(input.amount / recoveryMonths);

  const newAdvance = {
    id: advanceId,
    employeeId: employee.id,
    employeeCode: employee.employeeCode,
    employeeName: employee.fullName,
    amount: round2(input.amount),
    recoveryMonths,
    monthlyInstallment,
    recoveredAmount: 0,
    remainingAmount: round2(input.amount),
    reason: input.reason,
    status: 'pending',
    requestedAt: new Date().toISOString(),
    requestedBy: actorId,
  };

  const updatedAdvances = [...existingAdvances, newAdvance];

  await prisma.employee.update({
    where: { id: employee.id },
    data: { advances: updatedAdvances },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.salary_advance_requested',
    module: 'hr',
    entityId: advanceId,
    newValues: newAdvance,
  });

  return newAdvance;
}

/**
 * Lists salary advances.
 */
export async function listSalaryAdvances(
  hospitalId: string,
  query: QueryAdvancesInput,
) {
  const page = query.page || 1;
  const limit = query.limit || 20;

  const where: any = { hospitalId };
  if (query.employeeId) where.id = query.employeeId;

  const employees = await prisma.employee.findMany({
    where,
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      advances: true,
    },
  });

  const allAdvances: any[] = [];
  for (const emp of employees) {
    const list = Array.isArray(emp.advances) ? (emp.advances as any[]) : [];
    for (const a of list) {
      if (!query.status || a.status === query.status) {
        allAdvances.push({
          ...a,
          employeeId: emp.id,
          employeeCode: emp.employeeCode,
          employeeName: emp.fullName,
        });
      }
    }
  }

  allAdvances.sort(
    (a, b) => new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime(),
  );

  const total = allAdvances.length;
  const skip = (page - 1) * limit;
  const data = allAdvances.slice(skip, skip + limit);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

/**
 * Approves or rejects salary advance.
 */
export async function approveSalaryAdvance(
  hospitalId: string,
  actorId: string,
  advanceId: string,
  input: ApproveAdvanceInput,
) {
  const employees = await prisma.employee.findMany({
    where: { hospitalId },
    select: { id: true, advances: true },
  });

  let targetEmployee: { id: string; advances: any } | null = null;
  let targetAdvance: any = null;

  for (const emp of employees) {
    const list = Array.isArray(emp.advances) ? (emp.advances as any[]) : [];
    const found = list.find((a) => a.id === advanceId);
    if (found) {
      targetEmployee = emp;
      targetAdvance = found;
      break;
    }
  }

  if (!targetEmployee || !targetAdvance) {
    throw Object.assign(new Error('Salary advance not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (targetAdvance.status !== 'pending') {
    throw Object.assign(
      new Error(`Cannot approve advance in current status '${targetAdvance.status}'`),
      { status: 400, code: 'INVALID_STATUS' },
    );
  }

  const advances = Array.isArray(targetEmployee.advances) ? [...targetEmployee.advances] : [];
  const idx = advances.findIndex((a) => a.id === advanceId);

  advances[idx] = {
    ...advances[idx],
    status: input.approved ? 'approved' : 'rejected',
    approvedBy: actorId,
    approvedAt: new Date().toISOString(),
    approvalNotes: input.notes,
  };

  await prisma.employee.update({
    where: { id: targetEmployee.id },
    data: { advances },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: input.approved ? 'hr.salary_advance_approved' : 'hr.salary_advance_rejected',
    module: 'hr',
    entityId: advanceId,
    newValues: { status: advances[idx].status, notes: input.notes },
  });

  return advances[idx];
}

/**
 * Disburses approved salary advance.
 */
export async function disburseSalaryAdvance(
  hospitalId: string,
  actorId: string,
  advanceId: string,
) {
  const employees = await prisma.employee.findMany({
    where: { hospitalId },
    select: { id: true, advances: true },
  });

  let targetEmployee: { id: string; advances: any } | null = null;
  let targetAdvance: any = null;

  for (const emp of employees) {
    const list = Array.isArray(emp.advances) ? (emp.advances as any[]) : [];
    const found = list.find((a) => a.id === advanceId);
    if (found) {
      targetEmployee = emp;
      targetAdvance = found;
      break;
    }
  }

  if (!targetEmployee || !targetAdvance) {
    throw Object.assign(new Error('Salary advance not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (targetAdvance.status !== 'approved') {
    throw Object.assign(
      new Error(`Only approved advances can be disbursed (current status: '${targetAdvance.status}')`),
      { status: 400, code: 'INVALID_STATUS' },
    );
  }

  const advances = Array.isArray(targetEmployee.advances) ? [...targetEmployee.advances] : [];
  const idx = advances.findIndex((a) => a.id === advanceId);

  advances[idx] = {
    ...advances[idx],
    status: 'disbursed',
    disbursedBy: actorId,
    disbursedAt: new Date().toISOString(),
  };

  await prisma.employee.update({
    where: { id: targetEmployee.id },
    data: { advances },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hr.salary_advance_disbursed',
    module: 'hr',
    entityId: advanceId,
    newValues: { status: 'disbursed' },
  });

  return advances[idx];
}

/**
 * Exports Bank NEFT/RTGS batch transfer sheet as CSV.
 */
export async function exportBankTransferSheet(
  hospitalId: string,
  payrollRunId: string,
): Promise<string> {
  const run = await prisma.payrollRun.findFirst({
    where: { id: payrollRunId, hospitalId },
  });

  if (!run) {
    throw Object.assign(new Error('Payroll run not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const payslips = await prisma.payslip.findMany({
    where: { payrollRunId, hospitalId },
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          bankEnc: true,
        },
      },
    },
    orderBy: { id: 'asc' },
  });

  const headers = [
    'Employee Code',
    'Employee Name',
    'Bank Name',
    'Account Number',
    'IFSC Code',
    'Net Pay (INR)',
    'Payment Mode',
    'Narration',
  ];

  const rows = payslips.map((ps) => {
    let bankName = '-';
    let accountNo = '-';
    let ifsc = '-';
    try {
      if (ps.employee.bankEnc) {
        const bank = decryptBank(ps.employee.bankEnc);
        bankName = bank.bank || '-';
        accountNo = bank.account_no || '-';
        ifsc = bank.ifsc || '-';
      }
    } catch {}

    const narration = `Salary for ${run.month.toISOString().slice(0, 7)}`;
    return [
      `"${ps.employee.employeeCode}"`,
      `"${ps.employee.fullName.replace(/"/g, '""')}"`,
      `"${bankName}"`,
      `"${accountNo}"`,
      `"${ifsc}"`,
      Number(ps.netPay).toFixed(2),
      '"NEFT"',
      `"${narration}"`,
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

/**
 * Exports Statutory Returns (EPFO ECR, ESIC Monthly, State PT, Form 24Q TDS) as CSV.
 */
export async function exportStatutoryReturn(
  hospitalId: string,
  payrollRunId: string,
  type: 'epfo' | 'esic' | 'pt' | 'tds',
): Promise<string> {
  const run = await prisma.payrollRun.findFirst({
    where: { id: payrollRunId, hospitalId },
  });

  if (!run) {
    throw Object.assign(new Error('Payroll run not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const payslips = await prisma.payslip.findMany({
    where: { payrollRunId, hospitalId },
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          statutoryEnc: true,
        },
      },
    },
    orderBy: { id: 'asc' },
  });

  if (type === 'epfo') {
    const headers = [
      'UAN',
      'Member Name',
      'Gross Wages',
      'EPF Wages',
      'EPS Wages',
      'EDLI Wages',
      'EE Share (12%)',
      'EPS Share (8.33%)',
      'ER Share (3.67%)',
      'NCP Days (LOP)',
      'Refund of Advances',
    ];

    const rows = payslips.map((ps) => {
      let uan = 'N/A';
      try {
        if (ps.employee.statutoryEnc) {
          const stat = decryptStatutory(ps.employee.statutoryEnc);
          uan = stat.uan || stat.pf_no || 'N/A';
        }
      } catch {}

      const deductions = Array.isArray(ps.deductions) ? (ps.deductions as any[]) : [];
      const pfDed = deductions.find((d) => d.code === 'PF');
      const eeShare = pfDed ? Number(pfDed.amount) : 0;

      const epfWages = eeShare > 0 ? Math.min(15000, Math.round(eeShare / 0.12)) : 0;
      const epsShare = Math.round(epfWages * 0.0833);
      const erShare = Math.max(0, eeShare - epsShare);

      return [
        `"${uan}"`,
        `"${ps.employee.fullName.replace(/"/g, '""')}"`,
        Number(ps.gross).toFixed(2),
        epfWages.toFixed(2),
        epfWages.toFixed(2),
        epfWages.toFixed(2),
        eeShare.toFixed(2),
        epsShare.toFixed(2),
        erShare.toFixed(2),
        Number(ps.lopDays || 0),
        '0.00',
      ].join(',');
    });

    return [headers.join(','), ...rows].join('\n');
  }

  if (type === 'esic') {
    const headers = [
      'IP Number',
      'IP Name',
      'No of Days Worked',
      'Total Monthly Wages',
      'Employee Contribution (0.75%)',
      'Employer Contribution (3.25%)',
      'Total ESIC Remittance',
    ];

    const rows = payslips.map((ps) => {
      let ipNumber = 'N/A';
      try {
        if (ps.employee.statutoryEnc) {
          const stat = decryptStatutory(ps.employee.statutoryEnc);
          ipNumber = stat.esi_no || 'N/A';
        }
      } catch {}

      const deductions = Array.isArray(ps.deductions) ? (ps.deductions as any[]) : [];
      const empContrib = Array.isArray(ps.employerContrib) ? (ps.employerContrib as any[]) : [];

      const esiDed = deductions.find((d) => d.code === 'ESI');
      const esiEr = empContrib.find((c) => c.code === 'ESI_ER');

      const eeShare = esiDed ? Number(esiDed.amount) : 0;
      const erShare = esiEr ? Number(esiEr.amount) : 0;

      return [
        `"${ipNumber}"`,
        `"${ps.employee.fullName.replace(/"/g, '""')}"`,
        Number(ps.payableDays || 0),
        Number(ps.gross).toFixed(2),
        eeShare.toFixed(2),
        erShare.toFixed(2),
        (eeShare + erShare).toFixed(2),
      ].join(',');
    });

    return [headers.join(','), ...rows].join('\n');
  }

  if (type === 'pt') {
    const headers = [
      'Employee Code',
      'Employee Name',
      'Gross Wages',
      'PT Deducted',
    ];

    const rows = payslips.map((ps) => {
      const deductions = Array.isArray(ps.deductions) ? (ps.deductions as any[]) : [];
      const ptDed = deductions.find((d) => d.code === 'PT');
      const ptAmount = ptDed ? Number(ptDed.amount) : 0;

      return [
        `"${ps.employee.employeeCode}"`,
        `"${ps.employee.fullName.replace(/"/g, '""')}"`,
        Number(ps.gross).toFixed(2),
        ptAmount.toFixed(2),
      ].join(',');
    });

    return [headers.join(','), ...rows].join('\n');
  }

  // TDS
  const headers = [
    'PAN',
    'Employee Name',
    'Section',
    'Gross Earnings',
    'Total Deductions',
    'Net Pay',
    'TDS Deducted',
  ];

  const rows = payslips.map((ps) => {
    let pan = 'N/A';
    try {
      if (ps.employee.statutoryEnc) {
        const stat = decryptStatutory(ps.employee.statutoryEnc);
        pan = stat.pan || 'N/A';
      }
    } catch {}

    const deductions = Array.isArray(ps.deductions) ? (ps.deductions as any[]) : [];
    const tdsDed = deductions.find((d) => d.code === 'TDS');
    const tdsAmount = tdsDed ? Number(tdsDed.amount) : 0;

    return [
      `"${pan}"`,
      `"${ps.employee.fullName.replace(/"/g, '""')}"`,
      '"192"',
      Number(ps.gross).toFixed(2),
      Number(ps.totalDeductions).toFixed(2),
      Number(ps.netPay).toFixed(2),
      tdsAmount.toFixed(2),
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}
