import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { createNotification } from '../../notifications/notifications.service';
import {
  CreateStaffDoseRecordInput,
  BulkDoseRecordInput,
  DoseQuery,
} from './radiationSafety.schemas';

// AERB Statutory Limits (AERB Safety Series No. AERB/SS/3)
export const AERB_ANNUAL_DOSE_LIMIT_MSV = 20.0; // 20 mSv/year
export const AERB_QUARTERLY_THRESHOLD_MSV = 5.0; // 5 mSv/quarter investigation trigger

function httpError(status: number, code: string, message: string) {
  const err: any = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export class RadiationSafetyService {
  /**
   * Records a staff member's TLD radiation dose.
   * Checks against AERB annual and quarterly dose limits.
   * If over limit, triggers an escalating safety alert and notifies the Radiation Safety Officer.
   */
  static async recordStaffDose(
    hospitalId: string,
    createdByUserId: string,
    input: CreateStaffDoseRecordInput
  ) {
    const staffUser = await prisma.user.findFirst({
      where: { id: input.user_id, hospitalId },
      select: { id: true, name: true, role: true, subRole: true },
    });

    if (!staffUser) {
      throw httpError(404, 'NOT_FOUND', 'Staff member not found in hospital');
    }

    const fromDate = new Date(input.period_from);
    const toDate = new Date(input.period_to);
    const year = toDate.getFullYear();

    const startOfYear = new Date(`${year}-01-01T00:00:00.000Z`);
    const endOfYear = new Date(`${year}-12-31T23:59:59.999Z`);

    // Sum existing doses for this staff member in the same calendar year
    const existingYearDoses = await prisma.staffDoseRecord.findMany({
      where: {
        hospitalId,
        userId: input.user_id,
        periodTo: { gte: startOfYear, lte: endOfYear },
        NOT: { periodFrom: fromDate },
      },
      select: { doseMsv: true },
    });

    const previousCumulativeDose = existingYearDoses.reduce(
      (sum, r) => sum + Number(r.doseMsv || 0),
      0
    );
    const totalWithNewDose = previousCumulativeDose + input.dose_msv;

    // Check thresholds
    const isSingleCycleOverLimit = input.dose_msv >= AERB_QUARTERLY_THRESHOLD_MSV;
    const isAnnualOverLimit = totalWithNewDose >= AERB_ANNUAL_DOSE_LIMIT_MSV;
    const overLimit = isSingleCycleOverLimit || isAnnualOverLimit;

    const record = await prisma.staffDoseRecord.upsert({
      where: {
        hospitalId_userId_periodFrom: {
          hospitalId,
          userId: input.user_id,
          periodFrom: fromDate,
        },
      },
      update: {
        badgeNo: input.badge_no,
        periodTo: toDate,
        doseMsv: input.dose_msv,
        overLimit,
        reportFile: (input.report_file as any) ?? null,
        notes: input.notes ?? null,
        createdBy: createdByUserId,
      },
      create: {
        hospitalId,
        userId: input.user_id,
        badgeNo: input.badge_no,
        periodFrom: fromDate,
        periodTo: toDate,
        doseMsv: input.dose_msv,
        overLimit,
        reportFile: (input.report_file as any) ?? null,
        notes: input.notes ?? null,
        createdBy: createdByUserId,
      },
    });

    // If over limit, raise escalating alert and notify RSO / Radiologist In-charge
    if (overLimit) {
      const reason = isAnnualOverLimit
        ? `Annual cumulative dose (${totalWithNewDose.toFixed(2)} mSv) exceeded statutory AERB limit of ${AERB_ANNUAL_DOSE_LIMIT_MSV} mSv`
        : `Single cycle badge dose (${input.dose_msv.toFixed(2)} mSv) exceeded AERB investigation threshold of ${AERB_QUARTERLY_THRESHOLD_MSV} mSv`;

      // 1. Find encounter or RSO/radiologist on duty for safety escalation
      try {
        const dummyEncounter = await prisma.encounter.findFirst({
          where: { hospitalId },
          select: { id: true },
        });

        if (dummyEncounter) {
          await createEscalatingAlert(hospitalId, {
            encounterId: dummyEncounter.id,
            alertType: 'AERB_DOSE_LIMIT_EXCEEDED',
            level: 3,
            message: `AERB RADIATION OVER-EXPOSURE: Staff ${staffUser.name} (Badge: ${input.badge_no}). ${reason}. Immediate work duty rotation and health screening required.`,
            window: 'critical_radiology',
            sourceType: 'staff_dose_record',
            sourceId: record.id,
          });
        }
      } catch (alertErr: any) {
        console.warn('Escalating alert warning for radiation over-exposure:', alertErr?.message);
      }

      // 2. Direct notification to staff member & in-charge
      try {
        await createNotification(hospitalId, staffUser.id, {
          type: 'radiation_overexposure',
          title: 'AERB Radiation Over-Exposure Alert',
          body: `Your TLD badge reading for period ${input.period_from} to ${input.period_to} was ${input.dose_msv} mSv. Please report to the Radiation Safety Officer immediately.`,
          link: '/radiology/radiation-safety',
          data: { recordId: record.id, overLimit: true },
        });

        const rsoUser = await prisma.user.findFirst({
          where: {
            hospitalId,
            status: 'active',
            OR: [
              { subRole: { in: ['radiologist', 'rso', 'radiation_safety_officer'] } },
              { role: 'radiologist' },
            ],
          },
          select: { id: true },
        });

        if (rsoUser && rsoUser.id !== staffUser.id) {
          await createNotification(hospitalId, rsoUser.id, {
            type: 'radiation_overexposure_rso',
            title: 'URGENT: Staff Radiation Over-Exposure Alert',
            body: `Staff ${staffUser.name} (Badge ${input.badge_no}). ${reason}. Immediate work duty rotation and health screening required.`,
            link: '/radiology/radiation-safety',
            data: { recordId: record.id, staffUserId: staffUser.id, overLimit: true },
          });
        }
      } catch (notifErr: any) {
        console.warn('Staff notification warning for radiation over-exposure:', notifErr?.message);
      }
    }

    await audit({
      userId: createdByUserId,
      hospitalId,
      action: 'radiology.staff_dose_recorded',
      module: 'radiology',
      entityId: record.id,
      newValues: {
        staff_user_id: input.user_id,
        badge_no: input.badge_no,
        dose_msv: input.dose_msv,
        over_limit: overLimit,
        cumulative_year_msv: totalWithNewDose,
      },
    });

    return {
      record,
      cumulative_year_msv: Number(totalWithNewDose.toFixed(3)),
      over_limit: overLimit,
      aerb_limit_msv: AERB_ANNUAL_DOSE_LIMIT_MSV,
    };
  }

  /**
   * Bulk upload of staff dose badge records.
   */
  static async recordBulkStaffDoses(
    hospitalId: string,
    createdByUserId: string,
    input: BulkDoseRecordInput
  ) {
    const results = [];
    for (const item of input.records) {
      const res = await this.recordStaffDose(hospitalId, createdByUserId, item);
      results.push(res);
    }
    return results;
  }

  /**
   * Lists staff dose records with filters.
   */
  static async listDoseRecords(hospitalId: string, query: DoseQuery) {
    const where: any = { hospitalId };

    if (query.user_id) {
      where.userId = query.user_id;
    }

    if (query.badge_no) {
      where.badgeNo = { contains: query.badge_no, mode: 'insensitive' };
    }

    if (query.over_limit !== undefined) {
      where.overLimit = query.over_limit;
    }

    if (query.year) {
      const start = new Date(`${query.year}-01-01T00:00:00.000Z`);
      const end = new Date(`${query.year}-12-31T23:59:59.999Z`);
      where.periodTo = { gte: start, lte: end };
    }

    if (query.from || query.to) {
      where.periodTo = where.periodTo || {};
      if (query.from) where.periodTo.gte = new Date(query.from);
      if (query.to) where.periodTo.lte = new Date(query.to);
    }

    const records = await prisma.staffDoseRecord.findMany({
      where,
      include: {
        user: {
          select: { id: true, name: true, role: true, subRole: true, employeeCode: true },
        },
      },
      orderBy: { periodTo: 'desc' },
    });

    return records;
  }

  /**
   * Retrieves annual cumulative dose summary per radiation worker.
   */
  static async getStaffDoseSummary(hospitalId: string, year?: number) {
    const targetYear = year ?? new Date().getFullYear();
    const start = new Date(`${targetYear}-01-01T00:00:00.000Z`);
    const end = new Date(`${targetYear}-12-31T23:59:59.999Z`);

    const records = await prisma.staffDoseRecord.findMany({
      where: {
        hospitalId,
        periodTo: { gte: start, lte: end },
      },
      include: {
        user: {
          select: { id: true, name: true, role: true, subRole: true, employeeCode: true },
        },
      },
    });

    const userMap: Record<string, { user: any; badge_no: string; total_dose_msv: number; readings_count: number; over_limit: boolean }> = {};

    for (const r of records) {
      const uid = r.userId;
      if (!userMap[uid]) {
        userMap[uid] = {
          user: r.user,
          badge_no: r.badgeNo,
          total_dose_msv: 0,
          readings_count: 0,
          over_limit: false,
        };
      }
      userMap[uid].total_dose_msv += Number(r.doseMsv || 0);
      userMap[uid].readings_count += 1;
      if (r.overLimit) {
        userMap[uid].over_limit = true;
      }
    }

    const summary = Object.values(userMap).map((entry) => {
      const total = Number(entry.total_dose_msv.toFixed(3));
      const remaining = Math.max(0, Number((AERB_ANNUAL_DOSE_LIMIT_MSV - total).toFixed(3)));
      const pctUsed = Number(((total / AERB_ANNUAL_DOSE_LIMIT_MSV) * 100).toFixed(1));

      return {
        user: entry.user,
        badge_no: entry.badge_no,
        year: targetYear,
        total_dose_msv: total,
        readings_count: entry.readings_count,
        aerb_annual_limit_msv: AERB_ANNUAL_DOSE_LIMIT_MSV,
        remaining_allowable_msv: remaining,
        percentage_of_limit: pctUsed,
        over_limit: total >= AERB_ANNUAL_DOSE_LIMIT_MSV || entry.over_limit,
      };
    });

    summary.sort((a, b) => b.total_dose_msv - a.total_dose_msv);
    return summary;
  }
}
