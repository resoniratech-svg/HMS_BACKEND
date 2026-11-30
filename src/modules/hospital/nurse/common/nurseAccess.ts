import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export interface NurseAccessContext {
  allowed: boolean;
  mode: 'full' | 'summary_only';
  patientId: string;
  encounterId?: string;
  accessPath?: string;
}

declare global {
  namespace Express {
    interface Request {
      nurseAccess?: NurseAccessContext;
    }
  }
}

/**
 * Resolves ward ID for a given bed location (bed -> room -> ward)
 */
export async function resolveBedWardId(hospitalId: string, bedId: string): Promise<string | null> {
  const bed = await prisma.location.findFirst({
    where: { id: bedId, hospitalId },
    select: { parentId: true, locationType: true },
  });

  if (!bed?.parentId) return null;

  const room = await prisma.location.findFirst({
    where: { id: bed.parentId, hospitalId },
    select: { parentId: true, locationType: true },
  });

  if (!room?.parentId) return null;
  return room.parentId; // Ward ID
}

/**
 * duty_roster.role_group values (varchar(20)) for each nurse area role; legacy long names stay accepted.
 */
export const NURSE_ROSTER_GROUPS = {
  charge_nurse: ['charge_nurse'],
  superintendent: ['superintendent', 'nursing_superintendent'],
  ward_nurse: ['ward_nurse', 'nurse', 'staff_nurse_ward'],
  ot_nurse: ['ot_nurse', 'staff_nurse_ot'],
  emergency_nurse: ['emergency_nurse', 'staff_nurse_emergency'],
  triage_nurse: ['triage_nurse'],
  opd_nurse: ['opd_nurse'],
  dialysis_nurse: ['dialysis_nurse'],
  icu_nurse: ['icu_nurse', 'staff_nurse_icu'],
  nicu_nurse: ['nicu_nurse', 'staff_nurse_nicu'],
  labour_nurse: ['labour_nurse'],
} as const satisfies Record<string, readonly string[]>;

export type NurseRosterGroup = keyof typeof NURSE_ROSTER_GROUPS;

const IST_OFFSET_MS = 330 * 60000;

/** IST calendar day of a date (yyyy-mm-dd) */
function istDay(d: Date): string {
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function isToday(d: Date | null): boolean {
  return !!d && istDay(d) === istDay(new Date());
}

/** The day an OPD visit / day-care session takes place */
function visitDate(enc: { scheduledAt?: Date | null; arrivedAt?: Date | null; admittedAt?: Date | null; createdAt?: Date | null }) {
  return enc.arrivedAt ?? enc.scheduledAt ?? enc.admittedAt ?? enc.createdAt ?? null;
}

export interface ViewerAccessContext {
  userId: string;
  isAdmin: boolean;
  isSuperintendent: boolean;
  chargeWardIds: Set<string>;
  assignedBedIds: Set<string>;
  assignedWardIds: Set<string>;
  rosteredWardIds: Set<string>;
  breakGlassPatientIds: Set<string>;
}

/**
 * Everything needed to decide, bed by bed, what a viewer may see on lists (ward board, dashboard, updates)
 * without one evaluateNurseAccess call per patient. Mirrors paths 1, 2 and 5 of evaluateNurseAccess.
 */
export async function getViewerAccessContext(hospitalId: string, userId: string): Promise<ViewerAccessContext> {
  const now = new Date();
  const [user, assignments, rosters, grants] = await Promise.all([
    prisma.user.findFirst({ where: { id: userId, hospitalId }, select: { role: true } }),
    prisma.nurseAssignment.findMany({
      where: { hospitalId, nurseUserId: userId, status: 'active', validFrom: { lte: now }, validTo: { gte: now } },
      select: { bedIds: true, wardId: true },
    }),
    prisma.dutyRoster.findMany({
      where: { hospitalId, userId, status: 'published', absent: false, startsAt: { lte: now }, endsAt: { gte: now } },
      select: { roleGroup: true, wardIds: true },
    }),
    prisma.accessGrant.findMany({
      where: { hospitalId, toUserId: userId, grantType: 'break_glass', status: 'active', validFrom: { lte: now }, validTo: { gte: now } },
      select: { patientId: true },
    }),
  ]);
  const inGroup = (r: { roleGroup: string }, g: NurseRosterGroup) => (NURSE_ROSTER_GROUPS[g] as readonly string[]).includes(r.roleGroup);
  return {
    userId,
    isAdmin: user?.role === 'hospital_admin',
    isSuperintendent: rosters.some((r) => inGroup(r, 'superintendent')),
    chargeWardIds: new Set(rosters.filter((r) => inGroup(r, 'charge_nurse')).flatMap((r) => r.wardIds)),
    assignedBedIds: new Set(assignments.flatMap((a) => a.bedIds)),
    assignedWardIds: new Set(assignments.map((a) => a.wardId)),
    rosteredWardIds: new Set(rosters.flatMap((r) => r.wardIds)),
    breakGlassPatientIds: new Set(grants.map((g) => g.patientId).filter((id): id is string => !!id)),
  };
}

/** Full patient detail on a list row: own bed, charge nurse of the ward, superintendent, admin, or break-glass */
export function viewerHasFullAccess(ctx: ViewerAccessContext, row: { bedId: string | null; wardId: string | null; patientId: string }) {
  return (
    ctx.isAdmin ||
    ctx.isSuperintendent ||
    (!!row.bedId && ctx.assignedBedIds.has(row.bedId)) ||
    (!!row.wardId && ctx.chargeWardIds.has(row.wardId)) ||
    ctx.breakGlassPatientIds.has(row.patientId)
  );
}

/** Wards a viewer works in now: charge / rostered wards and wards of her assignments */
export function viewerWardIds(ctx: ViewerAccessContext): string[] {
  return [...new Set([...ctx.chargeWardIds, ...ctx.rosteredWardIds, ...ctx.assignedWardIds])];
}

/** Bed ids of the given wards (beds sit in rooms under the ward) */
export async function bedIdsOfWards(hospitalId: string, wardIds: string[]): Promise<string[]> {
  if (wardIds.length === 0) return [];
  const rooms = await prisma.location.findMany({
    where: { hospitalId, locationType: 'room', parentId: { in: wardIds } },
    select: { id: true },
  });
  const beds = await prisma.location.findMany({
    where: { hospitalId, locationType: 'bed', parentId: { in: rooms.map((r) => r.id) } },
    select: { id: true },
  });
  return beds.map((b) => b.id);
}

const IN_BED_STATUSES = ['admitted', 'open', 'discharge_advised'];

/**
 * In-bed encounters the viewer may see in full right now (own beds, charge wards, superintendent / admin: all,
 * break-glass patients), optionally limited to one ward. Used to scope dashboard, updates and alerts.
 */
export async function listViewerEncounters(
  hospitalId: string,
  ctx: ViewerAccessContext,
  wardId?: string,
): Promise<Array<{ id: string; patientId: string; currentBedId: string | null }>> {
  const select = { id: true, patientId: true, currentBedId: true } as const;
  const wardBeds = wardId ? new Set(await bedIdsOfWards(hospitalId, [wardId])) : null;

  if (ctx.isAdmin || ctx.isSuperintendent) {
    return prisma.encounter.findMany({
      where: {
        hospitalId,
        status: { in: IN_BED_STATUSES },
        currentBedId: wardBeds ? { in: [...wardBeds] } : { not: null },
      },
      select,
    });
  }

  const chargeBeds = await bedIdsOfWards(hospitalId, [...ctx.chargeWardIds]);
  let bedIds = [...new Set([...ctx.assignedBedIds, ...chargeBeds])];
  if (wardBeds) bedIds = bedIds.filter((b) => wardBeds.has(b));

  return prisma.encounter.findMany({
    where: {
      hospitalId,
      status: { in: IN_BED_STATUSES },
      OR: [
        { currentBedId: { in: bedIds } },
        ...(ctx.breakGlassPatientIds.size ? [{ patientId: { in: [...ctx.breakGlassPatientIds] } }] : []),
      ],
    },
    select,
  });
}

/**
 * Evaluates whether nurse has full access, summary-only access, or no access to patient / encounter (PART T2).
 */
export async function evaluateNurseAccess(
  hospitalId: string,
  userId: string,
  target: { patientId?: string; encounterId?: string },
): Promise<{ allowed: boolean; accessPath?: string; patientId: string; encounterId?: string }> {
  let patientId = target.patientId;
  let encounterId = target.encounterId;

  let encounter: any = null;
  if (encounterId) {
    encounter = await prisma.encounter.findFirst({
      where: { id: encounterId, hospitalId },
    });
    if (encounter) {
      patientId = encounter.patientId;
    }
  }

  if (!patientId && !encounter) {
    return { allowed: false, patientId: '' };
  }

  const now = new Date();

  // 1. Path 5: Check active break-glass grant for this patient (PART T2.5)
  const activeBreakGlass = await prisma.accessGrant.findFirst({
    where: {
      hospitalId,
      toUserId: userId,
      patientId: patientId!,
      grantType: 'break_glass',
      status: 'active',
      validFrom: { lte: now },
      validTo: { gte: now },
    },
  });

  if (activeBreakGlass) {
    return { allowed: true, accessPath: 'break_glass', patientId: patientId!, encounterId };
  }

  // Fetch all active/open encounters for this patient
  const openEncounters = encounter
    ? [encounter]
    : await prisma.encounter.findMany({
        where: {
          hospitalId,
          patientId: patientId!,
          status: {
            in: [
              'open',
              'admitted',
              'in_consultation',
              'awaiting_results',
              'discharge_advised',
              'booked',
            ],
          },
        },
      });

  if (openEncounters.length === 0) {
    // If no open encounter, but patient exists, check if user had previous assignment or break-glass
    return { allowed: false, patientId: patientId!, encounterId };
  }

  // 2. Path 1: ACTIVE nurse_assignments row now gives this user the patient's current bed (primary, break cover or reassignment)
  const activeAssignments = await prisma.nurseAssignment.findMany({
    where: {
      hospitalId,
      nurseUserId: userId,
      status: 'active',
      validFrom: { lte: now },
      validTo: { gte: now },
    },
  });

  const assignedBedIds = new Set<string>();
  activeAssignments.forEach((a) => {
    a.bedIds.forEach((b) => assignedBedIds.add(b));
  });

  for (const enc of openEncounters) {
    if (enc.currentBedId && assignedBedIds.has(enc.currentBedId)) {
      return {
        allowed: true,
        accessPath: 'assigned_bed',
        patientId: patientId!,
        encounterId: enc.id,
      };
    }
  }

  // 3. Path 2: User is charge_nurse / nursing_superintendent on duty (duty_roster) for the patient's ward (superintendent: all wards)
  const activeRosters = await prisma.dutyRoster.findMany({
    where: {
      hospitalId,
      userId,
      status: 'published',
      absent: false,
      startsAt: { lte: now },
      endsAt: { gte: now },
    },
  });
  const rostersOf = (group: NurseRosterGroup) =>
    activeRosters.filter((r) => (NURSE_ROSTER_GROUPS[group] as readonly string[]).includes(r.roleGroup));

  if (rostersOf('superintendent').length > 0) {
    return {
      allowed: true,
      accessPath: 'nursing_superintendent',
      patientId: patientId!,
      encounterId: openEncounters[0].id,
    };
  }

  const chargeNurseRosters = rostersOf('charge_nurse');
  const wardOf = async (enc: any) =>
    enc.currentBedId ? resolveBedWardId(hospitalId, enc.currentBedId) : null;
  // A roster without wards covers the whole area; otherwise the encounter's bed must be in one of its wards
  const rosterCovers = async (rosters: typeof activeRosters, enc: any) => {
    if (rosters.length === 0) return false;
    if (rosters.some((r) => r.wardIds.length === 0)) return true;
    const wardId = await wardOf(enc);
    return !!wardId && rosters.some((r) => r.wardIds.includes(wardId));
  };

  if (chargeNurseRosters.length > 0) {
    for (const enc of openEncounters) {
      const wardId = await wardOf(enc);
      if (wardId && chargeNurseRosters.some((r) => r.wardIds.includes(wardId))) {
        return {
          allowed: true,
          accessPath: 'charge_nurse_ward',
          patientId: patientId!,
          encounterId: enc.id,
        };
      }
    }
  }

  // 4. Path 3: Area roles, each for the encounter itself (never patient-wide)
  // 4a. OT / recovery nurse: surgery in progress (pre-op bay, theatre, recovery) and on OT duty or in the surgery team
  const otRosters = rostersOf('ot_nurse');
  for (const enc of openEncounters) {
    const surgeryInProgress = await prisma.surgery.findFirst({
      where: {
        hospitalId,
        encounterId: enc.id,
        status: { in: ['in_preop', 'in_ot', 'in_recovery'] },
      },
    });

    if (surgeryInProgress) {
      const team = Array.isArray((surgeryInProgress as any).team)
        ? (surgeryInProgress as any).team
        : [];
      const inTeam = team.some((t: any) => t.userId === userId || t.user_id === userId);
      if (otRosters.length > 0 || inTeam) {
        return {
          allowed: true,
          accessPath: 'ot_recovery_nurse',
          patientId: patientId!,
          encounterId: enc.id,
        };
      }
    }
  }

  // 4b. Emergency / triage nurse rostered in emergency, for an emergency encounter
  const emergencyRosters = [...rostersOf('emergency_nurse'), ...rostersOf('triage_nurse')];
  for (const enc of openEncounters.filter((e) => e.encounterType === 'emergency')) {
    if (await rosterCovers(emergencyRosters, enc)) {
      return {
        allowed: true,
        accessPath: 'emergency_nurse',
        patientId: patientId!,
        encounterId: enc.id,
      };
    }
  }

  // 4c. OPD vitals nurse: today's OPD visit (IST) in her department (a nurse without a department covers the station)
  const opdRosters = rostersOf('opd_nurse');
  if (opdRosters.length > 0) {
    const nurse = await prisma.user.findFirst({ where: { id: userId, hospitalId }, select: { departmentId: true } });
    for (const enc of openEncounters.filter((e) => e.encounterType === 'opd' && isToday(visitDate(e)))) {
      if (!nurse?.departmentId || !enc.departmentId || nurse.departmentId === enc.departmentId) {
        return {
          allowed: true,
          accessPath: 'opd_vitals_nurse',
          patientId: patientId!,
          encounterId: enc.id,
        };
      }
    }
  }

  // 4d. Dialysis / day-care nurse for today's session
  if (rostersOf('dialysis_nurse').length > 0) {
    const session = openEncounters.find((e) => e.encounterType === 'daycare' && isToday(visitDate(e)));
    if (session) {
      return {
        allowed: true,
        accessPath: 'dialysis_nurse',
        patientId: patientId!,
        encounterId: session.id,
      };
    }
  }

  // 5. Path 4: Receiving nurse for a pending transfer into her ward
  for (const enc of openEncounters) {
    const pendingTransfer = await prisma.encounterLocation.findFirst({
      where: {
        hospitalId,
        encounterId: enc.id,
        status: 'reserved',
      },
    });

    if (pendingTransfer) {
      const targetWardId = await resolveBedWardId(hospitalId, pendingTransfer.bedId);
      if (targetWardId) {
        // Check if user has assignments or is charge nurse in target ward
        const assignedInTargetWard = activeAssignments.some((a) => a.wardId === targetWardId);
        const chargeInTargetWard = chargeNurseRosters.some((r) => r.wardIds.includes(targetWardId));
        if (assignedInTargetWard || chargeInTargetWard) {
          return {
            allowed: true,
            accessPath: 'receiving_transfer_nurse',
            patientId: patientId!,
            encounterId: enc.id,
          };
        }
      }
    }
  }

  return { allowed: false, patientId: patientId!, encounterId: openEncounters[0]?.id };
}

/**
 * Entities that routes address by their own id; resolved to the owning encounter before the access check.
 */
export type NurseAccessEntity =
  | 'encounter'
  | 'administration'
  | 'device'
  | 'task'
  | 'serviceOrder'
  | 'clinicalNote'
  | 'surgery'
  | 'observation'
  | 'bed';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Returns the encounter behind an entity id, `null` when the entity has no patient
 * (ward task, bed without reservation), or `undefined` when the entity does not exist.
 */
async function resolveEntityEncounter(
  hospitalId: string,
  entity: NurseAccessEntity,
  id: string,
): Promise<{ patientId?: string; encounterId?: string } | null | undefined> {
  if (entity === 'observation') {
    if (!/^\d+$/.test(id)) return undefined;
    const obs = await prisma.observation.findFirst({
      where: { id: BigInt(id), hospitalId },
      select: { patientId: true, encounterId: true },
    });
    return obs ?? undefined;
  }
  if (!UUID_RE.test(id)) return undefined;

  const where = { id, hospitalId };
  const select = { patientId: true, encounterId: true } as const;
  switch (entity) {
    case 'encounter': {
      const enc = await prisma.encounter.findFirst({
        where,
        select: { id: true, patientId: true },
      });
      return enc ? { patientId: enc.patientId, encounterId: enc.id } : undefined;
    }
    case 'administration':
      return (await prisma.medicationAdministration.findFirst({ where, select })) ?? undefined;
    case 'device':
      return (await prisma.patientDevice.findFirst({ where, select })) ?? undefined;
    case 'serviceOrder':
      return (await prisma.serviceOrder.findFirst({ where, select })) ?? undefined;
    case 'clinicalNote':
      return (await prisma.clinicalNote.findFirst({ where, select })) ?? undefined;
    case 'surgery':
      return (await prisma.surgery.findFirst({ where, select })) ?? undefined;
    case 'task': {
      const task = await prisma.task.findFirst({ where, select });
      if (!task) return undefined;
      if (!task.encounterId && !task.patientId) return null;
      return { patientId: task.patientId ?? undefined, encounterId: task.encounterId ?? undefined };
    }
    case 'bed': {
      const bed = await prisma.location.findFirst({ where, select: { id: true } });
      if (!bed) return undefined;
      const reserved = await prisma.encounterLocation.findFirst({
        where: { hospitalId, bedId: id, status: 'reserved' },
        select: { encounterId: true },
      });
      return reserved ? { encounterId: reserved.encounterId } : null;
    }
  }
}

/**
 * Express Middleware enforcing nurse access rules (PART T2).
 * `entity` resolves `req.params[param]` (an administration, device, task, ...) to its encounter first.
 */
export function nurseAccess(
  mode: 'full' | 'summary_only' = 'full',
  entityOpt?: { entity: NurseAccessEntity; param: string },
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;

    if (!userId || !hospitalId) {
      res
        .status(401)
        .json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    if (entityOpt) {
      try {
        const raw = req.params[entityOpt.param];
        const resolved =
          typeof raw === 'string'
            ? await resolveEntityEncounter(hospitalId, entityOpt.entity, raw)
            : undefined;
        if (resolved === undefined) {
          res
            .status(404)
            .json({ success: false, code: 'NOT_FOUND', message: `${entityOpt.entity} not found` });
          return;
        }
        if (resolved === null) {
          // Entity has no patient (e.g. ward task): nothing patient-specific to guard
          next();
          return;
        }
        return await checkAccess(
          req,
          res,
          next,
          mode,
          userId,
          hospitalId,
          resolved.patientId,
          resolved.encounterId,
        );
      } catch (err) {
        next(err);
        return;
      }
    }

    const url = `${req.baseUrl || ''}${req.path || ''}${req.originalUrl || ''}`;
    const targetPatientId =
      (typeof req.params.patientId === 'string' ? req.params.patientId : undefined) ||
      (typeof req.params.id === 'string' && url.includes('/patients')
        ? req.params.id
        : undefined) ||
      (typeof req.query.patientId === 'string' ? req.query.patientId : undefined) ||
      (typeof req.body?.patientId === 'string' ? req.body.patientId : undefined);

    const targetEncounterId =
      (typeof req.params.encounterId === 'string' ? req.params.encounterId : undefined) ||
      (typeof req.params.id === 'string' && url.includes('/encounters')
        ? req.params.id
        : undefined) ||
      (typeof req.query.encounterId === 'string' ? req.query.encounterId : undefined) ||
      (typeof req.body?.encounterId === 'string' ? req.body.encounterId : undefined);

    if (!targetPatientId && !targetEncounterId) {
      next();
      return;
    }

    return checkAccess(
      req,
      res,
      next,
      mode,
      userId,
      hospitalId,
      targetPatientId,
      targetEncounterId,
    );
  };
}

/** Initials only, e.g. "R.K" — the ward-board summary never shows a full name (PART T2) */
export function patientInitials(fullName: string | null | undefined): string {
  return (fullName ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase())
    .join('.');
}

const RESTRICTED_FLAGS = ['vip', 'mlc', 'restricted'];

async function checkAccess(
  req: Request,
  res: Response,
  next: NextFunction,
  mode: 'full' | 'summary_only',
  userId: string,
  hospitalId: string,
  targetPatientId: string | undefined,
  targetEncounterId: string | undefined,
): Promise<void> {
  try {
    const evaluation = await evaluateNurseAccess(hospitalId, userId, {
      patientId: targetPatientId,
      encounterId: targetEncounterId,
    });

    if (!evaluation.allowed) {
      if (mode === 'summary_only' && req.method === 'GET') {
        // Ward-board summary only: bed, initials, status (PART T2 "Otherwise")
        const encounter = evaluation.encounterId
          ? await prisma.encounter.findFirst({
              where: { id: evaluation.encounterId, hospitalId },
              select: { id: true, status: true, currentBed: { select: { code: true, name: true } }, patient: { select: { fullName: true } } },
            })
          : null;
        req.nurseAccess = {
          allowed: true,
          mode: 'summary_only',
          patientId: evaluation.patientId,
          encounterId: evaluation.encounterId,
        };
        res.json({
          success: true,
          data: {
            summaryOnly: true,
            encounterId: encounter?.id ?? null,
            bed: encounter?.currentBed?.code ?? null,
            initials: patientInitials(encounter?.patient?.fullName),
            status: encounter?.status ?? null,
          },
        });
        return;
      }
      res.status(403).json({
        success: false,
        code: 'NO_PATIENT_ACCESS',
        message:
          'No direct patient access. Bedside nurse must be assigned to the bed, on duty in the ward, or use break-glass.',
        details: { patientId: evaluation.patientId },
      });
      return;
    }

    // Restricted patients (VIP / MLC / restricted) need a reason to open even for the assigned nurse (PART C9)
    const [patient, encounter] = await Promise.all([
      prisma.patient.findFirst({ where: { id: evaluation.patientId, hospitalId }, select: { id: true, flags: true } }),
      evaluation.encounterId
        ? prisma.encounter.findFirst({ where: { id: evaluation.encounterId, hospitalId }, select: { mlc: true } })
        : null,
    ]);
    const flags = Array.isArray(patient?.flags) ? patient!.flags.map((f) => f.toLowerCase()) : [];
    const isRestricted = flags.some((f) => RESTRICTED_FLAGS.includes(f)) || !!encounter?.mlc;

    if (isRestricted) {
      const accessReason =
        (req.headers['x-access-reason'] as string) ||
        req.body?.accessReason ||
        (req.query.accessReason as string);

      if (!accessReason || String(accessReason).trim().length === 0) {
        res.status(403).json({
          success: false,
          code: 'RESTRICTED_PATIENT_REASON_REQUIRED',
          message:
            'This patient has restricted status (VIP / MLC / Restricted). An explicit access reason is required.',
        });
        return;
      }

      await audit({
        userId,
        hospitalId,
        action: 'patient.restricted.accessed',
        module: 'nurse',
        entityId: evaluation.patientId,
        newValues: { reason: accessReason, path: req.originalUrl },
      });
    } else if (req.method === 'GET') {
      // Every open of a patient record is audited (PART D)
      await audit({
        userId,
        hospitalId,
        action: 'nurse.patient.record_opened',
        module: 'nurse',
        entityId: evaluation.patientId,
        newValues: { encounterId: evaluation.encounterId, path: req.originalUrl, accessPath: evaluation.accessPath },
      });
    }

    req.nurseAccess = {
      allowed: true,
      mode: 'full',
      patientId: evaluation.patientId,
      encounterId: evaluation.encounterId,
      accessPath: evaluation.accessPath,
    };
    next();
  } catch (err) {
    next(err);
  }
}
