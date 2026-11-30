import { prisma } from '../../../../db/prisma';
import { Prisma } from '@prisma/client';
import { buildExcelBuffer, ExcelColumn } from '../../../../utils/excel';

export interface ReportQueryParams {
  fromDate?: string;
  toDate?: string;
  executiveId?: string;
  status?: string;
  source?: string;
}

export interface ReportResult {
  title: string;
  generatedAt: string;
  columns: ExcelColumn[];
  rows: Record<string, unknown>[];
  summary?: Record<string, unknown>;
}

export async function generateMarketingReport(
  hospitalId: string,
  reportType: string,
  query: ReportQueryParams
): Promise<ReportResult> {
  const rawFrom = (query as any).startDate || query.fromDate;
  const rawTo = (query as any).endDate || query.toDate;
  const fromDate = rawFrom ? new Date(rawFrom) : undefined;
  const toDate = rawTo ? new Date(rawTo) : undefined;

  if (fromDate && toDate && fromDate > toDate) {
    const err = new Error('Invalid date filter range: Start date cannot be after end date');
    (err as any).statusCode = 400;
    (err as any).code = 'INVALID_DATE_RANGE';
    throw err;
  }

  switch (reportType) {
    case 'partner-realization':
    case 'partner-referrals': {
      // 1. Partner Referral Activity & Status
      const partners = await prisma.party.findMany({
        where: {
          hospitalId,
          partyType: 'referral_partner',
          ...(query.status ? { status: query.status } : {}),
        },
        orderBy: { name: 'asc' },
      });

      const setting = await prisma.hospitalSetting.findUnique({
        where: { hospitalId_section: { hospitalId, section: 'marketing' } },
      });
      const settingData = (setting?.value as Record<string, any>) || {};
      const inactiveDays = settingData.inactive_partner_days || 60;
      const cutoffDate = new Date(Date.now() - inactiveDays * 24 * 60 * 60 * 1000);

      const rows: Record<string, unknown>[] = [];
      for (const p of partners) {
        const attrs = (p.attributes as Record<string, any>) || {};
        const lastReferralAt = attrs.last_referral_at ? new Date(attrs.last_referral_at) : null;
        
        const referralCount = await prisma.encounter.count({
          where: {
            hospitalId,
            referral: {
              path: ['type'],
              equals: 'partner',
            },
            AND: [
              {
                referral: {
                  path: ['ref_id'],
                  equals: p.id,
                },
              },
            ],
          },
        });

        const isInactive = !lastReferralAt || lastReferralAt < cutoffDate;

        rows.push({
          partner_name: p.name,
          partner_code: attrs.referral_code || p.code || 'N/A',
          partner_type: attrs.partner_type || 'other',
          mobile: attrs.mobile || 'N/A',
          village: attrs.village || attrs.district || 'N/A',
          total_referrals: referralCount,
          last_referral_date: lastReferralAt ? lastReferralAt.toISOString().split('T')[0] : 'None',
          activity_status: isInactive ? 'Inactive (>60d)' : 'Active',
          status: p.status,
        });
      }

      return {
        title: 'Partner Referral Activity Report',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Partner Name', key: 'partner_name', width: 25 },
          { header: 'Referral Code', key: 'partner_code', width: 16 },
          { header: 'Type', key: 'partner_type', width: 14 },
          { header: 'Mobile', key: 'mobile', width: 16 },
          { header: 'Village / District', key: 'village', width: 20 },
          { header: 'Total Referrals', key: 'total_referrals', width: 16 },
          { header: 'Last Referral', key: 'last_referral_date', width: 16 },
          { header: 'Activity Status', key: 'activity_status', width: 18 },
          { header: 'Account Status', key: 'status', width: 14 },
        ],
        rows,
        summary: { totalPartners: partners.length },
      };
    }

    case 'commissions-summary': {
      // 2. Partner Commission Statements
      const payments = await prisma.paymentOut.findMany({
        where: {
          hospitalId,
          ...(fromDate || toDate
            ? {
                createdAt: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
          ...(query.status ? { status: query.status } : {}),
        },
        orderBy: { createdAt: 'desc' },
      });

      const partnerPayments = payments.filter((p) => {
        const stmt = (p.statement as Record<string, any>) || {};
        return stmt.kind === 'referral_partner' || p.payeeType === 'referral_partner';
      });

      const rows = partnerPayments.map((p) => {
        const stmt = (p.statement as Record<string, any>) || {};
        return {
          payment_number: p.voucherNo,
          partner_id: p.payeePartyId || 'N/A',
          period: stmt.period || 'N/A',
          referrals_count: stmt.referral_count ?? 0,
          amount: Number(p.net),
          status: p.status,
          created_at: p.createdAt.toISOString().split('T')[0],
          paid_at: p.paidOn ? p.paidOn.toISOString().split('T')[0] : 'Pending',
        };
      });

      const totalAmount = rows.reduce((acc, r) => acc + (r.amount as number), 0);

      return {
        title: 'Partner Commission Statements Summary',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Payment #', key: 'payment_number', width: 18 },
          { header: 'Partner ID', key: 'partner_id', width: 25 },
          { header: 'Period', key: 'period', width: 16 },
          { header: 'Referrals Count', key: 'referrals_count', width: 16 },
          { header: 'Amount (INR)', key: 'amount', width: 16 },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Created Date', key: 'created_at', width: 16 },
          { header: 'Paid Date', key: 'paid_at', width: 16 },
        ],
        rows,
        summary: { totalStatements: rows.length, totalAmount },
      };
    }

    case 'duty-travel': {
      // 3. Field Executive Duty & Travel Distance Summary
      const sessions = await prisma.fieldDutySession.findMany({
        where: {
          hospitalId,
          ...(query.executiveId ? { userId: query.executiveId } : {}),
          ...(fromDate || toDate
            ? {
                startedAt: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        orderBy: { startedAt: 'desc' },
      });

      const rows = sessions.map((s) => {
        const summary = (s.summary as Record<string, any>) || {};
        const durationHours = s.endedAt
          ? Math.round(((s.endedAt.getTime() - s.startedAt.getTime()) / (1000 * 60 * 60)) * 10) / 10
          : 0;
        return {
          session_id: s.id,
          executive_id: s.userId,
          date: s.startedAt.toISOString().split('T')[0],
          start_time: s.startedAt.toISOString().split('T')[1].slice(0, 5),
          end_time: s.endedAt ? s.endedAt.toISOString().split('T')[1].slice(0, 5) : 'Active',
          duration_hours: durationHours,
          distance_km: Number(summary.distance_km || 0),
          stops_count: summary.stationary_stops_count || 0,
          status: s.status,
        };
      });

      const totalKm = rows.reduce((acc, r) => acc + (r.distance_km as number), 0);

      return {
        title: 'Field Executive Duty & Travel Distance Report',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Session ID', key: 'session_id', width: 25 },
          { header: 'Executive ID', key: 'executive_id', width: 25 },
          { header: 'Date', key: 'date', width: 14 },
          { header: 'Start Time', key: 'start_time', width: 12 },
          { header: 'End Time', key: 'end_time', width: 12 },
          { header: 'Hours', key: 'duration_hours', width: 10 },
          { header: 'Distance (km)', key: 'distance_km', width: 15 },
          { header: 'Stops', key: 'stops_count', width: 10 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows,
        summary: { totalSessions: rows.length, totalKm: Math.round(totalKm * 10) / 10 },
      };
    }

    case 'visit-productivity': {
      // 4. Field Visit Productivity & Completion Rate
      const visits = await prisma.fieldVisit.findMany({
        where: {
          hospitalId,
          ...(query.executiveId ? { userId: query.executiveId } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(fromDate || toDate
            ? {
                plannedDate: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        orderBy: { plannedDate: 'desc' },
      });

      const rows = visits.map((v) => ({
        visit_number: v.visitNo,
        executive_id: v.userId,
        partner_id: v.partnerId || 'N/A',
        village: v.village || 'N/A',
        date: v.plannedDate ? v.plannedDate.toISOString().split('T')[0] : 'N/A',
        status: v.status,
        arrived_at: v.arrivedAt ? v.arrivedAt.toISOString().split('T')[1].slice(0, 5) : 'N/A',
        completed_at: v.leftAt ? v.leftAt.toISOString().split('T')[1].slice(0, 5) : 'N/A',
        purpose: v.purpose,
      }));

      const completedCount = visits.filter((v) => v.status === 'done').length;
      const completionRate = visits.length > 0 ? Math.round((completedCount / visits.length) * 100) : 0;

      return {
        title: 'Field Visit Productivity Report',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Visit #', key: 'visit_number', width: 18 },
          { header: 'Executive ID', key: 'executive_id', width: 25 },
          { header: 'Partner ID', key: 'partner_id', width: 25 },
          { header: 'Village', key: 'village', width: 16 },
          { header: 'Date', key: 'date', width: 14 },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Arrived', key: 'arrived_at', width: 12 },
          { header: 'Left', key: 'completed_at', width: 12 },
          { header: 'Purpose', key: 'purpose', width: 20 },
        ],
        rows,
        summary: { totalVisits: visits.length, completedCount, completionRatePercent: completionRate },
      };
    }

    case 'camp-screenings': {
      // 5. Health Camp Screening, Participant Turn-out & Conversion
      const camps = await prisma.healthCamp.findMany({
        where: {
          hospitalId,
          ...(query.status ? { status: query.status } : {}),
          ...(fromDate || toDate
            ? {
                campDate: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        orderBy: { campDate: 'desc' },
      });

      const rows: Record<string, unknown>[] = [];
      for (const c of camps) {
        const venue = (c.venue as Record<string, any>) || {};
        const participants = (c.participants as any[]) || [];
        const screenedCount = participants.filter((p: any) => p.screened === true || p.vitals || p.bp).length;
        const followUpsCount = participants.filter((p: any) => p.followUp === true || p.referralNeeded === true).length;

        const convertedReferrals = await prisma.encounter.count({
          where: {
            hospitalId,
            referral: {
              path: ['camp_id'],
              equals: c.id,
            },
          },
        });

        rows.push({
          camp_number: c.campNo,
          camp_name: c.name,
          camp_date: c.campDate.toISOString().split('T')[0],
          location: venue.address || venue.village || venue.name || 'N/A',
          participants_count: participants.length,
          screened_count: screenedCount,
          follow_ups_count: followUpsCount,
          converted_referrals: convertedReferrals,
          status: c.status,
        });
      }

      return {
        title: 'Health Camp Screening & Conversion Report',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Camp #', key: 'camp_number', width: 18 },
          { header: 'Camp Name', key: 'camp_name', width: 25 },
          { header: 'Date', key: 'camp_date', width: 14 },
          { header: 'Location', key: 'location', width: 20 },
          { header: 'Participants', key: 'participants_count', width: 14 },
          { header: 'Screened', key: 'screened_count', width: 12 },
          { header: 'Follow-ups', key: 'follow_ups_count', width: 14 },
          { header: 'Converted Hospital Visits', key: 'converted_referrals', width: 22 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        rows,
        summary: { totalCamps: camps.length },
      };
    }

    case 'camp-expenses': {
      // 6. Camp Expense vs Budget Variance
      const camps = await prisma.healthCamp.findMany({
        where: {
          hospitalId,
          ...(query.status ? { status: query.status } : {}),
        },
        orderBy: { campDate: 'desc' },
      });

      const rows: Record<string, unknown>[] = [];
      for (const c of camps) {
        const campPayments = await prisma.paymentOut.findMany({
          where: {
            hospitalId,
            statement: {
              path: ['camp_id'],
              equals: c.id,
            },
          },
        });

        const actualExpenses = campPayments.reduce((sum, p) => sum + Number(p.net), 0);
        const budget = Number(c.budget || 0);
        const variance = budget - actualExpenses;

        rows.push({
          camp_number: c.campNo,
          camp_name: c.name,
          date: c.campDate.toISOString().split('T')[0],
          budget,
          actual_expenses: actualExpenses,
          variance,
          expense_status: variance < 0 ? 'Over Budget' : 'Within Budget',
          draft_bills_count: campPayments.length,
        });
      }

      return {
        title: 'Camp Expense vs Budget Variance Report',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Camp #', key: 'camp_number', width: 18 },
          { header: 'Camp Name', key: 'camp_name', width: 25 },
          { header: 'Date', key: 'date', width: 14 },
          { header: 'Budget (INR)', key: 'budget', width: 16 },
          { header: 'Actual Expenses (INR)', key: 'actual_expenses', width: 20 },
          { header: 'Variance (INR)', key: 'variance', width: 16 },
          { header: 'Status', key: 'expense_status', width: 16 },
          { header: 'Vouchers Count', key: 'draft_bills_count', width: 16 },
        ],
        rows,
        summary: { totalCamps: camps.length },
      };
    }

    case 'leads-funnel': {
      // 7. Leads Pipeline Funnel & Source Attribution
      const leads = await prisma.lead.findMany({
        where: {
          hospitalId,
          ...(query.source ? { source: query.source } : {}),
          ...(fromDate || toDate
            ? {
                createdAt: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
      });

      const sources = ['phone', 'walk_in', 'website', 'whatsapp', 'camp', 'partner', 'corporate', 'social', 'other'];
      const rows: Record<string, unknown>[] = [];

      for (const src of sources) {
        const srcLeads = leads.filter((l) => l.source === src);
        if (srcLeads.length === 0) continue;

        const total = srcLeads.length;
        const converted = srcLeads.filter((l) => l.status === 'visited').length;
        const lost = srcLeads.filter((l) => l.status === 'not_interested' || l.status === 'closed').length;
        const active = srcLeads.filter((l) =>
          ['new', 'contacted', 'interested', 'appointment_requested', 'appointment_booked'].includes(l.status)
        ).length;
        const conversionRate = total > 0 ? Math.round((converted / total) * 100) : 0;

        rows.push({
          source: src,
          total_leads: total,
          active,
          converted,
          lost,
          conversion_rate_percent: conversionRate,
        });
      }

      return {
        title: 'Leads Pipeline Funnel & Source Attribution Report',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Lead Source', key: 'source', width: 20 },
          { header: 'Total Leads', key: 'total_leads', width: 14 },
          { header: 'Active', key: 'active', width: 12 },
          { header: 'Converted', key: 'converted', width: 14 },
          { header: 'Lost', key: 'lost', width: 12 },
          { header: 'Conversion Rate (%)', key: 'conversion_rate_percent', width: 20 },
        ],
        rows,
        summary: { totalLeads: leads.length },
      };
    }

    case 'corporate-utilization': {
      // 8. Corporate Tie-up Utilization & Volume
      const corporates = await prisma.party.findMany({
        where: {
          hospitalId,
          partyType: 'corporate',
        },
        orderBy: { name: 'asc' },
      });

      const setting = await prisma.hospitalSetting.findUnique({
        where: { hospitalId_section: { hospitalId, section: 'marketing' } },
      });
      const settingData = (setting?.value as Record<string, any>) || {};
      const showBillTotal = settingData.show_bill_total === true;

      const rows: Record<string, unknown>[] = [];
      for (const corp of corporates) {
        const attrs = (corp.attributes as Record<string, any>) || {};
        const pipeline = attrs.pipeline || {};

        const encounters = await prisma.encounter.findMany({
          where: {
            hospitalId,
            referral: {
              path: ['type'],
              equals: 'corporate',
            },
            AND: [
              {
                referral: {
                  path: ['ref_id'],
                  equals: corp.id,
                },
              },
            ],
          },
          select: { id: true },
        });

        rows.push({
          company_name: corp.name,
          status: corp.status,
          pipeline_stage: pipeline.stage || 'N/A',
          contact_person: pipeline.contact_person || 'N/A',
          employee_count: pipeline.employees_count || 0,
          total_encounters: encounters.length,
          ...(showBillTotal ? { total_billed_inr: 0 } : {}),
        });
      }

      const columns: ExcelColumn[] = [
        { header: 'Company Name', key: 'company_name', width: 25 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Pipeline Stage', key: 'pipeline_stage', width: 18 },
        { header: 'Contact Person', key: 'contact_person', width: 20 },
        { header: 'Employees', key: 'employee_count', width: 14 },
        { header: 'Encounters', key: 'total_encounters', width: 14 },
      ];
      if (showBillTotal) {
        columns.push({ header: 'Total Billed (INR)', key: 'total_billed_inr', width: 18 });
      }

      return {
        title: 'Corporate Tie-Up Utilization Report',
        generatedAt: new Date().toISOString(),
        columns,
        rows,
        summary: { totalCorporates: corporates.length },
      };
    }

    case 'campaign-telemetry': {
      // 9. Campaign Delivery, Opt-Outs & Conversion Telemetry
      const campaigns = await prisma.campaign.findMany({
        where: {
          hospitalId,
          ...(query.status ? { status: query.status } : {}),
          ...(fromDate || toDate
            ? {
                createdAt: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        orderBy: { createdAt: 'desc' },
      });

      const rows = campaigns.map((c) => {
        const results = (c.results as Record<string, any>) || {};
        return {
          campaign_number: c.campaignNo,
          campaign_name: c.name,
          channel: c.channel,
          status: c.status,
          audience_count: c.audienceCount || 0,
          sent_count: results.sent ?? 0,
          delivered_count: results.delivered ?? 0,
          failed_count: results.failed ?? 0,
          opt_out_count: results.opt_outs ?? 0,
          conversion_count: results.conversions ?? 0,
          scheduled_at: c.scheduledAt ? c.scheduledAt.toISOString() : 'Immediate',
        };
      });

      return {
        title: 'Campaign Telemetry & Delivery Report',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Campaign #', key: 'campaign_number', width: 18 },
          { header: 'Campaign Name', key: 'campaign_name', width: 25 },
          { header: 'Channel', key: 'channel', width: 12 },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Audience', key: 'audience_count', width: 12 },
          { header: 'Sent', key: 'sent_count', width: 10 },
          { header: 'Delivered', key: 'delivered_count', width: 12 },
          { header: 'Failed', key: 'failed_count', width: 10 },
          { header: 'Opt-Outs', key: 'opt_out_count', width: 12 },
          { header: 'Conversions', key: 'conversion_count', width: 14 },
          { header: 'Schedule', key: 'scheduled_at', width: 20 },
        ],
        rows,
        summary: { totalCampaigns: campaigns.length },
      };
    }

    case 'feedback-ratings': {
      // 10. Patient Feedback Rating Averages by Touchpoint
      const feedbackList = await prisma.feedback.findMany({
        where: {
          hospitalId,
          status: 'submitted',
          ...(fromDate || toDate
            ? {
                submittedAt: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
      });

      const touchpoints = ['opd_completed', 'discharge', 'manual'];
      const rows: Record<string, unknown>[] = [];

      for (const tp of touchpoints) {
        const tpFeedback = feedbackList.filter((f) => f.trigger === tp);
        if (tpFeedback.length === 0) continue;

        const total = tpFeedback.length;
        let totalScore = 0;
        let scoredCount = 0;
        for (const f of tpFeedback) {
          const r = (f.ratings as Record<string, any>) || {};
          const val = Number(r.overall ?? r.score ?? r.rating);
          if (!isNaN(val) && val > 0) {
            totalScore += val;
            scoredCount++;
          }
        }

        const avgRating = scoredCount > 0 ? totalScore / scoredCount : 0;
        const recommendYes = tpFeedback.filter((f) => f.recommend === true).length;
        const satisfactionRate = Math.round((recommendYes / total) * 100);

        rows.push({
          touchpoint: tp.toUpperCase(),
          total_responses: total,
          avg_rating: Math.round(avgRating * 10) / 10,
          recommend_yes: recommendYes,
          recommend_no: total - recommendYes,
          satisfaction_rate_percent: satisfactionRate,
        });
      }

      return {
        title: 'Patient Feedback Ratings & Satisfaction Report',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Touchpoint', key: 'touchpoint', width: 18 },
          { header: 'Responses', key: 'total_responses', width: 14 },
          { header: 'Average Rating (1-5)', key: 'avg_rating', width: 22 },
          { header: 'Recommend (Yes)', key: 'recommend_yes', width: 18 },
          { header: 'Recommend (No)', key: 'recommend_no', width: 18 },
          { header: 'Satisfaction Rate (%)', key: 'satisfaction_rate_percent', width: 22 },
        ],
        rows,
        summary: { totalFeedback: feedbackList.length },
      };
    }

    case 'grievances-escalations': {
      // 11. MOD Grievance & Complaint Escalation Log
      const complaints = await prisma.incident.findMany({
        where: {
          hospitalId,
          incidentType: 'complaint',
          ...(fromDate || toDate
            ? {
                occurredAt: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        orderBy: { occurredAt: 'desc' },
      });

      const rows = complaints.map((c) => {
        const complaintData = (c.complaint as Record<string, any>) || {};
        const review = (c.review as Record<string, any>) || {};
        return {
          incident_id: c.id,
          incident_no: c.incidentNo,
          date: c.occurredAt.toISOString().split('T')[0],
          severity: c.harmLevel,
          department: c.departmentId || 'Hospital General',
          description: c.description,
          complainant_name: complaintData.complainant_name || 'Anonymous',
          status: c.status,
          reported_by: c.reportedBy,
          resolution: review.corrective_action || 'Pending resolution',
        };
      });

      return {
        title: 'MOD Grievances & Complaints Escalation Log',
        generatedAt: new Date().toISOString(),
        columns: [
          { header: 'Incident ID', key: 'incident_id', width: 25 },
          { header: 'Incident #', key: 'incident_no', width: 16 },
          { header: 'Date', key: 'date', width: 14 },
          { header: 'Severity', key: 'severity', width: 12 },
          { header: 'Department', key: 'department', width: 20 },
          { header: 'Description', key: 'description', width: 28 },
          { header: 'Complainant', key: 'complainant_name', width: 18 },
          { header: 'Status', key: 'status', width: 14 },
          { header: 'Reported By', key: 'reported_by', width: 20 },
          { header: 'Resolution', key: 'resolution', width: 25 },
        ],
        rows,
        summary: { totalGrievances: complaints.length },
      };
    }

    default:
      throw new Error(`Unknown marketing report type: ${reportType}`);
  }
}

export async function exportMarketingReportExcel(
  hospitalId: string,
  reportType: string,
  query: ReportQueryParams
): Promise<Buffer> {
  const report = await generateMarketingReport(hospitalId, reportType, query);
  return buildExcelBuffer(report.title.slice(0, 31), report.columns, report.rows);
}
