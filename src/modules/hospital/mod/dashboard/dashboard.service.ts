import { prisma } from '../../../../db/prisma';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../../config/hospitalDefaults';
import { getActiveHospitalModes } from '../../core/hospital-modes.service';
import { getModOnDuty } from '../../core/mod-on-duty.service';

interface DashboardCacheEntry {
  expiresAt: number;
  data: any;
}

const dashboardCache = new Map<string, DashboardCacheEntry>();
const CACHE_TTL_MS = 10 * 1000; // 10 seconds

export function invalidateDashboardCache(hospitalId?: string): void {
  if (!hospitalId) {
    dashboardCache.clear();
    return;
  }
  for (const key of dashboardCache.keys()) {
    if (key.startsWith(`${hospitalId}:`)) {
      dashboardCache.delete(key);
    }
  }
}

const MOD_APPROVAL_TYPES = [
  'discount',
  'refund',
  'credit_discharge',
  'write_off',
  'emergency_purchase',
  'roster_override',
  'bed_release',
];

export async function getModDashboard(
  hospitalId: string,
  branchId?: string | null,
  activeShift?: any,
  now: Date = new Date(),
) {
  const cacheKey = `${hospitalId}:${branchId || 'all'}`;
  const nowMs = now.getTime();
  const cached = dashboardCache.get(cacheKey);

  if (cached && cached.expiresAt > nowMs) {
    return cached.data;
  }

  // Hospital settings for MOD thresholds
  const modSettingsRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'mod' } },
  });
  const defaultThresholds = (FACTORY_HOSPITAL_DEFAULTS as any).mod?.thresholds || {
    bed_crisis_occupancy_amber: 85,
    bed_crisis_occupancy_red: 95,
    icu_available_min: 2,
    discharge_stuck_hours: 4,
    er_wait_longest_mins: 60,
    escalations_unack_mins: 15,
    staffing_gaps_red: 2,
  };
  const modSettings = {
    ...((FACTORY_HOSPITAL_DEFAULTS as any).mod ?? {}),
    ...((modSettingsRow?.value ?? {}) as Record<string, any>),
  };
  const thresholds = { ...defaultThresholds, ...(modSettings.thresholds || {}) };

  // 1. Shift header
  let shiftHeader: any = null;
  const shiftStart = activeShift?.startedAt ? new Date(activeShift.startedAt) : new Date(now.setHours(0, 0, 0, 0));
  const shiftEnd = activeShift?.plannedEndsAt ? new Date(activeShift.plannedEndsAt) : new Date(now.setHours(23, 59, 59, 999));

  if (activeShift) {
    let modUserObj = activeShift.modUser || activeShift.user;
    if (!modUserObj && (activeShift.modUserId || activeShift.userId)) {
      modUserObj = await prisma.user.findUnique({
        where: { id: activeShift.modUserId || activeShift.userId },
        select: { id: true, name: true, mobile: true },
      });
    }
    const isHandoverPending = !activeShift.summary && activeShift.endsAt && new Date(activeShift.endsAt) <= now;
    shiftHeader = {
      shift_id: activeShift.id,
      shift_code: activeShift.shiftNo || activeShift.shiftCode,
      shift_name: activeShift.shiftName,
      started_at: activeShift.startedAt,
      planned_ends_at: activeShift.endsAt || activeShift.plannedEndsAt,
      mod_user: modUserObj
        ? {
            id: modUserObj.id,
            name: modUserObj.name || '',
            mobile: modUserObj.mobile || '',
          }
        : null,
      is_acting: !!activeShift.acting,
      acting_reason: (activeShift.acting as any)?.reason || null,
      handover_pending: !!isHandoverPending,
    };
  } else {
    const modOnDuty = await getModOnDuty(hospitalId, branchId, now);
    shiftHeader = {
      shift_id: null,
      shift_code: null,
      shift_name: modOnDuty.shiftName || 'Unscheduled',
      started_at: modOnDuty.startsAt || null,
      planned_ends_at: modOnDuty.endsAt || null,
      mod_user: modOnDuty.user
        ? {
            id: modOnDuty.user.id,
            name: modOnDuty.user.name,
            mobile: modOnDuty.user.mobile,
          }
        : null,
      is_acting: modOnDuty.source === 'acting',
      acting_reason: modOnDuty.actingDetails?.reason || null,
      handover_pending: false,
    };
  }

  // 2. Hospital modes banner
  const hospitalModes = await getActiveHospitalModes(hospitalId, branchId);

  // 3. Census & Flow
  const branchFilter = branchId ? { branchId } : {};

  const [
    totalInHouse,
    admissionsThisShift,
    dischargesThisShift,
    transfersThisShift,
    activeDaycare,
    surgeriesRunning,
    surgeriesScheduled,
    emergencyEncounters,
  ] = await Promise.all([
    prisma.encounter.count({
      where: {
        hospitalId,
        ...branchFilter,
        status: { in: ['admitted', 'in_progress'] },
        encounterType: { in: ['ipd', 'emergency', 'daycare'] },
      },
    }),
    prisma.encounter.count({
      where: {
        hospitalId,
        ...branchFilter,
        admittedAt: { gte: shiftStart },
      },
    }),
    prisma.encounter.count({
      where: {
        hospitalId,
        ...branchFilter,
        dischargedAt: { gte: shiftStart },
      },
    }),
    prisma.encounterLocation.count({
      where: {
        hospitalId,
        OR: [{ occupiedAt: { gte: shiftStart } }, { createdAt: { gte: shiftStart } }],
      },
    }),
    prisma.encounter.count({
      where: {
        hospitalId,
        ...branchFilter,
        encounterType: 'daycare',
        status: { in: ['open', 'in_progress', 'admitted'] },
      },
    }),
    prisma.surgery.count({
      where: {
        hospitalId,
        status: { in: ['in_preop', 'in_ot', 'in_recovery'] },
      },
    }),
    prisma.surgery.count({
      where: {
        hospitalId,
        status: 'scheduled',
        plannedStart: { gte: now, lte: shiftEnd },
      },
    }),
    prisma.encounter.findMany({
      where: {
        hospitalId,
        ...branchFilter,
        encounterType: 'emergency',
        status: { in: ['open', 'in_progress', 'admitted'] },
      },
      select: {
        id: true,
        triageLevel: true,
        arrivedAt: true,
        createdAt: true,
      },
    }),
  ]);

  // Emergency triage breakdown & longest wait
  const triageBreakdown = { red: 0, yellow: 0, green: 0, other: 0 };
  let longestWaitMins = 0;
  for (const enc of emergencyEncounters) {
    const level = (enc.triageLevel || '').toLowerCase();
    if (level === 'red') triageBreakdown.red++;
    else if (level === 'yellow') triageBreakdown.yellow++;
    else if (level === 'green') triageBreakdown.green++;
    else triageBreakdown.other++;

    const arrival = enc.arrivedAt || enc.createdAt;
    if (arrival) {
      const wait = Math.floor((now.getTime() - new Date(arrival).getTime()) / 60000);
      if (wait > longestWaitMins) longestWaitMins = wait;
    }
  }

  // 4. Bed status from bed_crisis_view
  let viewRows: any[] = [];
  try {
    viewRows = await prisma.$queryRawUnsafe<any[]>(
      `SELECT * FROM bed_crisis_view WHERE hospital_id = $1::uuid ${branchId ? 'AND (branch_id = $2::uuid OR branch_id IS NULL)' : ''}`,
      hospitalId,
      ...(branchId ? [branchId] : []),
    );
  } catch {
    viewRows = [];
  }

  let totalCapacity = 0;
  let occupiedBeds = 0;
  let availableBeds = 0;
  let cleaningBeds = 0;
  let blockedBeds = 0;
  let reservedBeds = 0;

  const byWardGroup: Record<string, number> = {
    ward: 0,
    icu: 0,
    hdu: 0,
    ccu: 0,
    nicu: 0,
    picu: 0,
    maternity: 0,
  };

  let icuAvailable = 0;

  for (const row of viewRows) {
    const total = Number(row.total_beds) || 0;
    const occ = Number(row.occupied_beds) || 0;
    const avail = Number(row.available_beds) || 0;
    const clean = Number(row.cleaning_beds) || 0;
    const blk = Number(row.blocked_beds) || 0;
    const res = Number(row.reserved_beds) || 0;
    const wType = String(row.ward_type || 'ward').toLowerCase();

    totalCapacity += total;
    occupiedBeds += occ;
    availableBeds += avail;
    cleaningBeds += clean;
    blockedBeds += blk;
    reservedBeds += res;

    if (byWardGroup[wType] !== undefined) {
      byWardGroup[wType] += occ;
    } else {
      byWardGroup.ward += occ;
    }

    if (wType === 'icu' || wType === 'nicu' || wType === 'picu') {
      icuAvailable += avail;
    }
  }

  const overallOccupancyPct = totalCapacity > 0 ? Math.round((occupiedBeds / totalCapacity) * 100) : 0;
  const crisisIndex = availableBeds > 0 ? Number((occupiedBeds / availableBeds).toFixed(2)) : occupiedBeds;

  const bedThresholdBreaches: any[] = [];
  if (overallOccupancyPct >= (thresholds.bed_crisis_occupancy_red || 95)) {
    bedThresholdBreaches.push({
      metric: 'bed_crisis_occupancy',
      current: overallOccupancyPct,
      threshold: thresholds.bed_crisis_occupancy_red || 95,
      severity: 'red',
      message: `Hospital bed occupancy is critical (${overallOccupancyPct}% >= ${thresholds.bed_crisis_occupancy_red}%)`,
    });
  } else if (overallOccupancyPct >= (thresholds.bed_crisis_occupancy_amber || 85)) {
    bedThresholdBreaches.push({
      metric: 'bed_crisis_occupancy',
      current: overallOccupancyPct,
      threshold: thresholds.bed_crisis_occupancy_amber || 85,
      severity: 'amber',
      message: `Hospital bed occupancy is high (${overallOccupancyPct}% >= ${thresholds.bed_crisis_occupancy_amber}%)`,
    });
  }

  if (icuAvailable < (thresholds.icu_available_min || 2)) {
    bedThresholdBreaches.push({
      metric: 'icu_available',
      current: icuAvailable,
      threshold: thresholds.icu_available_min || 2,
      severity: 'red',
      message: `Critical care beds running dangerously low (${icuAvailable} available < min ${thresholds.icu_available_min})`,
    });
  }

  // 5. Escalations pending MOD action
  const openEscalations = await prisma.alert.findMany({
    where: {
      hospitalId,
      status: { in: ['open', 'escalated'] },
      OR: [{ toRoleCode: 'manager_on_duty' }, { modLevelAt: { not: null } }],
    },
    orderBy: [{ level: 'desc' }, { createdAt: 'asc' }],
    include: {
      patient: {
        select: {
          id: true,
          fullName: true,
          patientNo: true,
        },
      },
      encounter: {
        select: {
          id: true,
          currentBed: {
            select: {
              id: true,
              name: true,
              parent: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const escalationsTop5 = openEscalations.slice(0, 5).map((alert) => {
    const escalatedAt = alert.modLevelAt || alert.createdAt;
    const waitMins = Math.floor((now.getTime() - new Date(escalatedAt).getTime()) / 60000);
    return {
      id: alert.id,
      alert_type: alert.alertType,
      level: alert.level,
      message: alert.message,
      status: alert.status,
      escalated_at: escalatedAt,
      wait_mins: waitMins,
      patient: alert.patient
        ? {
            id: alert.patient.id,
            name: alert.patient.fullName,
            mrn: alert.patient.patientNo,
            bed: alert.encounter?.currentBed?.name || null,
            ward: alert.encounter?.currentBed?.parent?.name || null,
          }
        : null,
    };
  });

  // 6. Discharges stuck
  const targetDischargeHours = thresholds.discharge_stuck_hours || 4;
  const dischargeAdvisedEncounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      ...branchFilter,
      status: 'discharge_advised',
      dischargedAt: null,
    },
    select: {
      id: true,
      updatedAt: true,
      discharge: true,
    },
  });

  let stuckDischargesCount = 0;
  const dischargeBlockers = {
    pharmacy: 0,
    billing: 0,
    insurance: 0,
    transport: 0,
    attendant: 0,
    other: 0,
  };

  for (const enc of dischargeAdvisedEncounters) {
    const dischargeData = (enc.discharge as Record<string, any>) || {};
    const advisedAt = dischargeData.advised_at ? new Date(dischargeData.advised_at) : enc.updatedAt;
    const hoursElapsed = (now.getTime() - new Date(advisedAt).getTime()) / (1000 * 3600);

    if (hoursElapsed >= targetDischargeHours) {
      stuckDischargesCount++;
      const blocker = String(dischargeData.blocker || '').toLowerCase();
      if (blocker === 'pharmacy') dischargeBlockers.pharmacy++;
      else if (blocker === 'billing') dischargeBlockers.billing++;
      else if (blocker === 'insurance' || blocker === 'tpa') dischargeBlockers.insurance++;
      else if (blocker === 'transport') dischargeBlockers.transport++;
      else if (blocker === 'attendant') dischargeBlockers.attendant++;
      else dischargeBlockers.other++;
    }
  }

  // 7. Staffing out-of-hours
  const [unfilledAbsences, activeTempMoves] = await Promise.all([
    prisma.dutyRoster.count({
      where: {
        hospitalId,
        status: 'published',
        absent: true,
        replacedById: null,
        startsAt: { lte: shiftEnd },
        endsAt: { gte: shiftStart },
      },
    }),
    prisma.dutyRoster.count({
      where: {
        hospitalId,
        dutyKind: 'temp_move',
        status: 'published',
        startsAt: { lte: now },
        endsAt: { gte: now },
      },
    }),
  ]);

  // 8. Pending approvals for MOD
  const pendingApprovals = await prisma.approval.findMany({
    where: {
      hospitalId,
      ...branchFilter,
      status: 'pending',
      approvalType: { in: MOD_APPROVAL_TYPES },
    },
    orderBy: { requestedAt: 'asc' },
    take: 10,
    select: {
      id: true,
      approvalNo: true,
      approvalType: true,
      amount: true,
      requestedBy: true,
      requestedRole: true,
      requestedAt: true,
      reason: true,
    },
  });

  // 9. Open complaints & critical incidents this shift
  const openIncidents = await prisma.incident.findMany({
    where: {
      hospitalId,
      status: { in: ['reported', 'under_review'] },
    },
    select: {
      id: true,
      incidentType: true,
      harmLevel: true,
      createdAt: true,
    },
  });

  let openComplaintsCount = 0;
  let criticalIncidentsCount = 0;
  const incidentSeverityBreakdown = { critical: 0, high: 0, medium: 0, low: 0 };

  for (const inc of openIncidents) {
    const harm = (inc.harmLevel || 'none').toLowerCase();
    const sev: 'critical' | 'high' | 'medium' | 'low' =
      harm === 'death' || harm === 'severe' ? 'critical' : harm === 'moderate' ? 'high' : harm === 'minor' ? 'medium' : 'low';
    if (incidentSeverityBreakdown[sev] !== undefined) {
      incidentSeverityBreakdown[sev]++;
    }

    if (inc.incidentType === 'complaint') {
      openComplaintsCount++;
    } else {
      if (sev === 'critical' || sev === 'high') {
        criticalIncidentsCount++;
      }
    }
  }

  // 10. Special patients present
  const [activeMlcCount, activeVipCount, deathsThisShift, lamaAbscondedThisShift, codeBlueCountThisShift] = await Promise.all([
    prisma.encounter.count({
      where: {
        hospitalId,
        ...branchFilter,
        mlc: true,
        status: { in: ['open', 'in_progress', 'admitted', 'discharge_advised'] },
      },
    }),
    prisma.encounter.count({
      where: {
        hospitalId,
        ...branchFilter,
        status: { in: ['open', 'in_progress', 'admitted', 'discharge_advised'] },
        OR: [{ priority: 'vip' }, { patient: { flags: { has: 'vip' } } }],
      },
    }),
    prisma.encounter.count({
      where: {
        hospitalId,
        ...branchFilter,
        OR: [
          { status: 'expired', expiredAt: { gte: shiftStart } },
          { dischargedAt: { gte: shiftStart }, discharge: { path: ['type'], equals: 'death' } },
        ],
      },
    }),
    prisma.encounter.count({
      where: {
        hospitalId,
        ...branchFilter,
        dischargedAt: { gte: shiftStart },
        discharge: {
          path: ['type'],
          string_contains: 'absconded',
        },
      },
    }),
    prisma.incident.count({
      where: {
        hospitalId,
        incidentType: 'code_event',
        createdAt: { gte: shiftStart },
      },
    }),
  ]);

  // 11. Operations downtime
  const activeDowntimes = await prisma.downtimeEvent.findMany({
    where: {
      hospitalId,
      status: 'active',
    },
    select: {
      id: true,
      downtimeNo: true,
      kind: true,
      reason: true,
      description: true,
      startedAt: true,
      expectedEnd: true,
    },
  });

  // 12. Threshold indicators summary
  const indicators: Record<string, 'green' | 'amber' | 'red'> = {
    bed_crisis: overallOccupancyPct >= (thresholds.bed_crisis_occupancy_red || 95)
      ? 'red'
      : overallOccupancyPct >= (thresholds.bed_crisis_occupancy_amber || 85)
      ? 'amber'
      : 'green',
    icu_crisis: icuAvailable < (thresholds.icu_available_min || 2) ? 'red' : 'green',
    emergency_wait: longestWaitMins >= (thresholds.er_wait_longest_mins || 60) ? 'red' : 'green',
    discharges_stuck: stuckDischargesCount > 0 ? (stuckDischargesCount >= 5 ? 'red' : 'amber') : 'green',
    escalations: openEscalations.length > 0 ? (openEscalations.some((e) => e.level >= 3) ? 'red' : 'amber') : 'green',
    staffing_gaps: unfilledAbsences >= (thresholds.staffing_gaps_red || 2) ? 'red' : unfilledAbsences > 0 ? 'amber' : 'green',
  };

  const hasRed = Object.values(indicators).some((val) => val === 'red');
  const hasAmber = Object.values(indicators).some((val) => val === 'amber');
  const overallThresholdStatus = hasRed ? 'red' : hasAmber ? 'amber' : 'green';

  const result = {
    shift_header: shiftHeader,
    hospital_modes: hospitalModes,
    census_flow: {
      total_in_house: totalInHouse,
      admissions_this_shift: admissionsThisShift,
      discharges_this_shift: dischargesThisShift,
      transfers_this_shift: transfersThisShift,
      by_ward_group: byWardGroup,
      emergency: {
        active_count: emergencyEncounters.length,
        triage_breakdown: triageBreakdown,
        longest_wait_mins: longestWaitMins,
      },
      ot: {
        running_now: surgeriesRunning,
        scheduled_remainder: surgeriesScheduled,
      },
      daycare_active: activeDaycare,
    },
    bed_status: {
      total_capacity: totalCapacity,
      occupied: occupiedBeds,
      available: availableBeds,
      cleaning: cleaningBeds,
      blocked: blockedBeds,
      reserved: reservedBeds,
      occupancy_pct: overallOccupancyPct,
      crisis_index: crisisIndex,
      icu_available: icuAvailable,
      threshold_breaches: bedThresholdBreaches,
    },
    escalations: {
      open_count: openEscalations.length,
      top_urgent: escalationsTop5,
    },
    discharges_stuck: {
      count: stuckDischargesCount,
      target_hours: targetDischargeHours,
      by_blocker: dischargeBlockers,
    },
    staffing_out_of_hours: {
      unfilled_absences: unfilledAbsences,
      active_temp_moves: activeTempMoves,
    },
    pending_approvals: {
      count: pendingApprovals.length,
      list: pendingApprovals.map((app) => ({
        id: app.id,
        approval_no: app.approvalNo,
        approval_type: app.approvalType,
        amount: app.amount ? Number(app.amount) : null,
        requested_by: app.requestedBy,
        requested_role: app.requestedRole,
        requested_at: app.requestedAt,
        reason: app.reason,
      })),
    },
    complaints_and_incidents: {
      open_complaints_count: openComplaintsCount,
      critical_incidents_count: criticalIncidentsCount,
      by_severity: incidentSeverityBreakdown,
    },
    special_patients: {
      mlc_count: activeMlcCount,
      vip_count: activeVipCount,
      critical_count:
        byWardGroup.icu +
        byWardGroup.nicu +
        byWardGroup.picu +
        byWardGroup.ccu +
        byWardGroup.hdu +
        codeBlueCountThisShift,
      deaths_this_shift: deathsThisShift,
      lama_absconded_this_shift: lamaAbscondedThisShift,
    },
    operations_downtime: {
      active: activeDowntimes.length > 0,
      downtimes: activeDowntimes,
    },
    threshold_indicators: {
      status: overallThresholdStatus,
      indicators,
    },
    links: {
      escalations: '/api/v1/hospital/mod/escalations',
      beds: '/api/v1/hospital/mod/beds',
      discharges: '/api/v1/hospital/mod/discharges',
      staffing: '/api/v1/hospital/mod/staffing',
      approvals: '/api/v1/hospital/mod/approvals',
      complaints: '/api/v1/hospital/mod/complaints',
      incidents: '/api/v1/hospital/mod/incidents',
      special_patients: '/api/v1/hospital/mod/special-patients',
    },
  };

  dashboardCache.set(cacheKey, {
    expiresAt: nowMs + CACHE_TTL_MS,
    data: result,
  });

  return result;
}

export async function getModUpdates(
  hospitalId: string,
  branchId?: string | null,
  activeShift?: any,
  sinceStr?: string,
  now: Date = new Date(),
) {
  const since = sinceStr ? new Date(sinceStr) : new Date(now.getTime() - 30 * 1000);
  const branchFilter = branchId ? { branchId } : {};

  const [
    newEscalations,
    newApprovals,
    newComplaints,
    newIncidents,
    modesSetting,
    lastLog,
  ] = await Promise.all([
    prisma.alert.count({
      where: {
        hospitalId,
        status: { in: ['open', 'escalated'] },
        OR: [
          { modLevelAt: { gte: since } },
          { createdAt: { gte: since }, toRoleCode: 'manager_on_duty' },
        ],
      },
    }),
    prisma.approval.count({
      where: {
        hospitalId,
        ...branchFilter,
        requestedAt: { gte: since },
        approvalType: { in: MOD_APPROVAL_TYPES },
      },
    }),
    prisma.incident.count({
      where: {
        hospitalId,
        incidentType: 'complaint',
        createdAt: { gte: since },
      },
    }),
    prisma.incident.count({
      where: {
        hospitalId,
        incidentType: { not: 'complaint' },
        createdAt: { gte: since },
      },
    }),
    prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'hospital_modes' } },
      select: { updatedAt: true },
    }),
    activeShift?.id
      ? prisma.modLogEntry.findFirst({
          where: { hospitalId, modShiftId: activeShift.id },
          orderBy: { id: 'desc' },
          select: { id: true },
        })
      : null,
  ]);

  const hospitalModeChanged = modesSetting?.updatedAt ? new Date(modesSetting.updatedAt) >= since : false;

  // Evaluate red threshold breaches quickly
  const dashboard = await getModDashboard(hospitalId, branchId, activeShift, now);
  const redBreaches: string[] = [];
  for (const [key, val] of Object.entries(dashboard.threshold_indicators?.indicators || {})) {
    if (val === 'red') {
      redBreaches.push(key);
    }
  }

  return {
    since: since.toISOString(),
    new_escalations: newEscalations,
    new_approvals: newApprovals,
    new_complaints: newComplaints,
    new_incidents: newIncidents,
    hospital_mode_changed: hospitalModeChanged,
    red_threshold_breaches: redBreaches,
    last_log_sequence: lastLog ? Number(lastLog.id) : 0,
  };
}
