import { prisma } from '../../../../db/prisma';
import {
  getViewerAccessContext,
  viewerHasFullAccess,
  patientInitials,
  ViewerAccessContext,
} from '../common/nurseAccess';
import { adminNurseRatio } from '../staffing/staffing.service';

const FLAG = (flags: string[], f: string) => flags.some((x) => x.toLowerCase() === f);

/**
 * Ward board (Module 3). Patients the viewer has no access to are shown as bed, initials and status only
 * (PART T2); the charge nurse / superintendent view adds ratio, unassigned beds, handover status and staff present.
 */
export async function getWardBoardData(hospitalId: string, wardId?: string, viewerId?: string) {
  const now = new Date();
  // Without a viewer (internal callers) nothing is unmasked
  const viewer: ViewerAccessContext | null = viewerId ? await getViewerAccessContext(hospitalId, viewerId) : null;

  // Find ward(s)
  const wardWhere: any = { hospitalId, locationType: 'ward' };
  if (wardId) wardWhere.id = wardId;

  const wards = await prisma.location.findMany({
    where: wardWhere,
    select: { id: true, code: true, name: true, attributes: true },
  });

  const wardIds = wards.map((w) => w.id);
  const wardMap = new Map(wards.map((w) => [w.id, w.name]));

  // Find rooms in these wards
  const rooms = await prisma.location.findMany({
    where: { hospitalId, locationType: 'room', parentId: { in: wardIds } },
    select: { id: true, code: true, name: true, parentId: true },
  });
  const roomIds = rooms.map((r) => r.id);
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  // Find all beds in these rooms
  const beds = await prisma.location.findMany({
    where: { hospitalId, locationType: 'bed', parentId: { in: roomIds } },
    select: { id: true, code: true, name: true, bedStatus: true, parentId: true, attributes: true },
    orderBy: { code: 'asc' },
  });

  const bedIds = beds.map((b) => b.id);

  // Active nurse assignments covering these beds right now
  const activeAssignments = await prisma.nurseAssignment.findMany({
    where: {
      hospitalId,
      status: 'active',
      validFrom: { lte: now },
      validTo: { gte: now },
    },
    include: {
      nurse: { select: { id: true, name: true, role: true, subRole: true } },
    },
  });

  const bedNurseMap = new Map<string, any>();
  activeAssignments.forEach((a) => {
    a.bedIds.forEach((bId) => {
      bedNurseMap.set(bId, {
        assignmentId: a.id,
        assignmentType: a.assignmentType,
        nurseId: a.nurse.id,
        nurseName: a.nurse.name,
        nurseRole: a.nurse.role,
        nurseSubRole: a.nurse.subRole,
      });
    });
  });

  // Active IPD/Daycare encounters in these beds
  const activeEncounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      currentBedId: { in: bedIds },
      status: { in: ['admitted', 'open', 'discharge_advised'] },
    },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          flags: true,
        },
      },
      doctorUser: {
        select: { id: true, name: true },
      },
    },
  });

  const encounterByBedId = new Map(activeEncounters.map((e) => [e.currentBedId!, e]));
  const encounterIds = activeEncounters.map((e) => e.id);

  // Latest observations for EWS across these encounters
  const ewsObservations = await prisma.observation.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      obsType: 'ews',
      status: 'valid',
    },
    orderBy: { recordedAt: 'desc' },
  });

  const latestEwsByEncounter = new Map<string, any>();
  ewsObservations.forEach((o) => {
    if (!latestEwsByEncounter.has(o.encounterId)) {
      const score = o.valueNum ? Number(o.valueNum) : 0;
      let color = 'green';
      if (score >= 7) color = 'red';
      else if (score >= 5) color = 'orange';
      else if (score >= 3) color = 'yellow';

      latestEwsByEncounter.set(o.encounterId, {
        score,
        color,
        recordedAt: o.recordedAt,
      });
    }
  });

  // Overdue doses count
  const overdueDoses = await prisma.medicationAdministration.groupBy({
    by: ['encounterId'],
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      status: 'due',
      dueAt: { lt: now },
    },
    _count: { id: true },
  });
  const overdueDosesMap = new Map(overdueDoses.map((d) => [d.encounterId, d._count.id]));

  // Overdue tasks count
  const overdueTasks = await prisma.task.groupBy({
    by: ['encounterId'],
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      status: 'pending',
      dueAt: { lt: now },
    },
    _count: { id: true },
  });
  const overdueTasksMap = new Map(overdueTasks.map((t) => [t.encounterId!, t._count.id]));

  // Pending lab/radiology results
  const pendingResults = await prisma.serviceOrder.groupBy({
    by: ['encounterId'],
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      resultStatus: { in: ['preliminary', 'final', 'amended'] },
      reviewedAt: null,
    },
    _count: { id: true },
  });
  const pendingResultsMap = new Map(pendingResults.map((r) => [r.encounterId, r._count.id]));

  // Open alerts
  const openAlerts = await prisma.alert.groupBy({
    by: ['encounterId'],
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      status: { in: ['open', 'escalated'] },
    },
    _count: { id: true },
  });
  const openAlertsMap = new Map(openAlerts.map((a) => [a.encounterId!, a._count.id]));

  // Map beds to ward board card view
  const bedsData = beds.map((b) => {
    const room = roomMap.get(b.parentId!);
    const wardName = room ? wardMap.get(room.parentId!) : undefined;
    const assignedNurse = bedNurseMap.get(b.id) || null;
    const encounter = encounterByBedId.get(b.id);

    let patientData: any = null;
    let encounterData: any = null;
    let clinicalMetrics: any = null;

    if (encounter) {
      const p = encounter.patient;
      const flags = Array.isArray(p.flags) ? p.flags : [];
      const full = !!viewer && viewerHasFullAccess(viewer, { bedId: b.id, wardId: room?.parentId ?? null, patientId: p.id });
      const discharge = (encounter.discharge ?? {}) as Record<string, any>;
      const expectedDischarge =
        discharge.planned_discharge_at ?? discharge.plannedDischargeAt ?? (encounter.status === 'discharge_advised' ? 'advised' : null);

      if (!full) {
        // Summary only: bed, initials, status and the safety icons staff need at the door
        patientData = {
          id: p.id,
          initials: patientInitials(p.fullName),
          masked: true,
          isIsolation: FLAG(flags, 'isolation'),
          isFallRisk: FLAG(flags, 'fall_risk'),
        };
        encounterData = { id: encounter.id, status: encounter.status, expectedDischarge };
      } else {
        let age: number | null = null;
        if (p.dob) {
          const diff = now.getTime() - new Date(p.dob).getTime();
          age = Math.floor(diff / (365.25 * 24 * 3600000));
        }

        patientData = {
          id: p.id,
          patientNo: p.patientNo,
          fullName: p.fullName,
          initials: patientInitials(p.fullName),
          masked: false,
          gender: p.gender,
          age,
          flags,
          isVip: FLAG(flags, 'vip'),
          isMlc: FLAG(flags, 'mlc') || encounter.mlc,
          isRestricted: FLAG(flags, 'restricted'),
          isDnr: FLAG(flags, 'dnr'),
          isIsolation: FLAG(flags, 'isolation'),
          isFallRisk: FLAG(flags, 'fall_risk'),
        };

        encounterData = {
          id: encounter.id,
          encounterNo: encounter.encounterNo,
          status: encounter.status,
          admittedAt: encounter.admittedAt,
          consultant: encounter.doctorUser ? encounter.doctorUser.name : null,
          expectedDischarge,
        };

        clinicalMetrics = {
          ews: latestEwsByEncounter.get(encounter.id) || { score: 0, color: 'green' },
          overdueDosesCount: overdueDosesMap.get(encounter.id) || 0,
          overdueTasksCount: overdueTasksMap.get(encounter.id) || 0,
          newResultsCount: pendingResultsMap.get(encounter.id) || 0,
          openAlertsCount: openAlertsMap.get(encounter.id) || 0,
        };
      }
    }

    return {
      bedId: b.id,
      bedCode: b.code,
      bedName: b.name,
      bedStatus: b.bedStatus,
      roomId: room?.id,
      roomCode: room?.code,
      wardId: room?.parentId,
      wardName,
      assignedNurse,
      isUnassigned: b.bedStatus === 'occupied' && !assignedNurse,
      patient: patientData,
      encounter: encounterData,
      clinicalMetrics,
    };
  });

  // Ward summary metrics
  const totalBeds = beds.length;
  const occupiedCount = beds.filter((b) => b.bedStatus === 'occupied').length;
  const reservedCount = beds.filter((b) => b.bedStatus === 'reserved').length;
  const availableCount = beds.filter((b) => b.bedStatus === 'available').length;
  const cleaningCount = beds.filter((b) => b.bedStatus === 'cleaning').length;
  const blockedCount = beds.filter((b) => b.bedStatus === 'blocked').length;
  const unassignedCount = bedsData.filter((b) => b.isUnassigned).length;

  const chargeView = viewer
    ? await buildChargeView(hospitalId, viewer, wards, beds, bedsData, activeAssignments, now)
    : null;

  return {
    wardId,
    totalBeds,
    occupiedCount,
    reservedCount,
    availableCount,
    cleaningCount,
    blockedCount,
    unassignedCount,
    beds: bedsData,
    chargeView,
  };
}

/** Charge nurse / superintendent / admin only: ratio vs Admin ratio, unassigned beds, handover per nurse, staff present */
async function buildChargeView(
  hospitalId: string,
  viewer: ViewerAccessContext,
  wards: Array<{ id: string; code: string; name: string; attributes: unknown }>,
  beds: Array<{ id: string; bedStatus: string | null; attributes: unknown }>,
  bedsData: Array<{ wardId?: string | null; isUnassigned: boolean; bedId: string; bedCode: string }>,
  activeAssignments: Array<{ wardId: string; nurseUserId: string; bedIds: string[]; nurse: { id: string; name: string } }>,
  now: Date,
) {
  const supervised = wards.filter((w) => viewer.isAdmin || viewer.isSuperintendent || viewer.chargeWardIds.has(w.id));
  if (supervised.length === 0) return null;

  const result = [];
  for (const ward of supervised) {
    const wardBeds = bedsData.filter((b) => b.wardId === ward.id);
    const wardBedIds = new Set(wardBeds.map((b) => b.bedId));
    const occupied = beds.filter((b) => wardBedIds.has(b.id) && b.bedStatus === 'occupied');
    const nurses = activeAssignments.filter((a) => a.wardId === ward.id);
    const nurseIds = [...new Set(nurses.map((a) => a.nurseUserId))];
    const standard = await adminNurseRatio(hospitalId, [ward], beds.filter((b) => wardBedIds.has(b.id)));
    const actual = nurseIds.length ? occupied.length / nurseIds.length : occupied.length;

    const shiftStart = new Date(now.getTime() - 12 * 3600000);
    const handovers = nurseIds.length
      ? await prisma.handover.findMany({
          where: { hospitalId, scope: 'nurse_shift', fromUserId: { in: nurseIds }, createdAt: { gte: shiftStart } },
          orderBy: { createdAt: 'desc' },
          select: { fromUserId: true, status: true, createdAt: true },
        })
      : [];
    const rostered = await prisma.dutyRoster.findMany({
      where: { hospitalId, status: 'published', absent: false, startsAt: { lte: now }, endsAt: { gte: now }, wardIds: { has: ward.id } },
      include: { user: { select: { id: true, name: true, subRole: true } } },
    });

    result.push({
      wardId: ward.id,
      wardName: ward.name,
      ratio: {
        actual: `1:${Number(actual.toFixed(1))}`,
        standard: `1:${standard}`,
        compliant: actual <= standard,
        nurses: nurseIds.length,
        occupiedBeds: occupied.length,
      },
      unassignedBeds: wardBeds.filter((b) => b.isUnassigned).map((b) => ({ bedId: b.bedId, bedCode: b.bedCode })),
      handoverStatus: nurseIds.map((id) => {
        const h = handovers.find((x) => x.fromUserId === id);
        return {
          nurseId: id,
          nurseName: nurses.find((a) => a.nurseUserId === id)?.nurse.name,
          status: h ? h.status : 'not_submitted',
          submittedAt: h?.createdAt ?? null,
        };
      }),
      staffPresent: [
        ...new Map(
          [
            ...rostered
              .filter((r) => r.user)
              .map((r) => ({ userId: r.user!.id, name: r.user!.name, roleGroup: r.roleGroup })),
            ...nurses.map((a) => ({ userId: a.nurse.id, name: a.nurse.name, roleGroup: 'assigned' })),
          ].map((p) => [p.userId, p]),
        ).values(),
      ],
    });
  }
  return result;
}
