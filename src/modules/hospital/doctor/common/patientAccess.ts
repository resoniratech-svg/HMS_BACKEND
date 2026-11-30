import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

export interface PatientAccessContext {
  allowed: boolean;
  mode: 'full' | 'summary_only';
  patientId: string;
  encounterId?: string;
  accessPath?: string;
}

declare global {
  namespace Express {
    interface Request {
      patientAccess?: PatientAccessContext;
    }
  }
}

/**
 * Resolves ward IDs for a given bed location (bed -> room -> ward)
 */
async function resolveLocationHierarchyIds(hospitalId: string, bedId: string): Promise<string[]> {
  const ids: string[] = [bedId];
  const bed = await prisma.location.findFirst({
    where: { id: bedId, hospitalId },
    select: { parentId: true },
  });

  if (bed?.parentId) {
    ids.push(bed.parentId);
    const room = await prisma.location.findFirst({
      where: { id: bed.parentId, hospitalId },
      select: { parentId: true },
    });
    if (room?.parentId) {
      ids.push(room.parentId);
    }
  }
  return ids;
}

/**
 * Checks if doctor has natural or granted access to the patient / encounter (PART T2).
 */
export async function evaluatePatientAccess(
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

  // Path 0: Check active break-glass grant for this patient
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

  // Fetch all open encounters for this patient
  const openEncounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      patientId: patientId!,
      status: { in: ['open', 'admitted', 'in_consultation', 'awaiting_results', 'discharge_advised', 'booked'] },
    },
    select: {
      id: true,
      doctorUserId: true,
      careTeam: true,
      currentBedId: true,
      encounterType: true,
      status: true,
    },
  });

  // Path 1: User is encounters.doctor_user_id or in care_team of an open encounter
  for (const enc of openEncounters) {
    if (enc.doctorUserId === userId) {
      return { allowed: true, accessPath: 'primary_doctor', patientId: patientId!, encounterId: enc.id };
    }
    const careTeam = Array.isArray(enc.careTeam) ? enc.careTeam : [];
    const inCareTeam = careTeam.some((member: any) => {
      if (member.user_id !== userId) return false;
      const from = member.from ? new Date(member.from) : null;
      const to = member.to ? new Date(member.to) : null;
      if (from && from > now) return false;
      if (to && to < now) return false;
      return true;
    });
    if (inCareTeam) {
      return { allowed: true, accessPath: 'care_team', patientId: patientId!, encounterId: enc.id };
    }
  }

  // Path 2: User is on duty now (duty_roster) for the ward of the patient's current bed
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

  if (activeRosters.length > 0) {
    const coveredWardIds = new Set<string>();
    activeRosters.forEach((r) => {
      if (Array.isArray(r.wardIds)) {
        r.wardIds.forEach((w) => coveredWardIds.add(w));
      }
    });

    for (const enc of openEncounters) {
      if (enc.currentBedId) {
        const hierarchyIds = await resolveLocationHierarchyIds(hospitalId, enc.currentBedId);
        const matchesWard = hierarchyIds.some((id) => coveredWardIds.has(id));
        if (matchesWard) {
          return { allowed: true, accessPath: 'duty_roster_ward', patientId: patientId!, encounterId: enc.id };
        }
      }
    }
  }

  // Path 3: Emergency doctor assigned / on duty in emergency for an emergency encounter
  const emergencyEncounters = openEncounters.filter((e) => e.encounterType === 'emergency');
  if (emergencyEncounters.length > 0) {
    const isEmergencyDuty = activeRosters.some(
      (r) => r.roleGroup === 'emergency_doctor' || r.roleGroup === 'duty_doctor',
    );
    if (isEmergencyDuty) {
      return { allowed: true, accessPath: 'emergency_duty', patientId: patientId!, encounterId: emergencyEncounters[0].id };
    }
  }

  // Path 4: User is the consultant of an open consult order on the patient
  const openConsult = await prisma.serviceOrder.findFirst({
    where: {
      hospitalId,
      patientId: patientId!,
      orderType: 'consult',
      consultToUserId: userId,
      status: { notIn: ['cancelled', 'completed'] },
    },
    select: { id: true, encounterId: true },
  });

  if (openConsult) {
    return { allowed: true, accessPath: 'consult_order', patientId: patientId!, encounterId: openConsult.encounterId };
  }

  // Path 5: Active delegation from a doctor who has access
  const activeDelegations = await prisma.accessGrant.findMany({
    where: {
      hospitalId,
      toUserId: userId,
      grantType: 'delegation',
      status: 'active',
      validFrom: { lte: now },
      validTo: { gte: now },
    },
    select: { fromUserId: true },
  });

  for (const del of activeDelegations) {
    if (del.fromUserId) {
      const delegatorAccess = await evaluatePatientAccess(hospitalId, del.fromUserId, {
        patientId,
        encounterId,
      });
      if (delegatorAccess.allowed && delegatorAccess.accessPath !== 'delegation') {
        return { allowed: true, accessPath: 'delegation', patientId: patientId!, encounterId };
      }
    }
  }

  // Path 6: OPD - visit in user's queue today or patient had a prior visit with the user (history read access)
  const opdOrPriorVisit = await prisma.encounter.findFirst({
    where: {
      hospitalId,
      patientId: patientId!,
      doctorUserId: userId,
    },
    select: { id: true },
  });

  if (opdOrPriorVisit) {
    return { allowed: true, accessPath: 'opd_or_prior_visit', patientId: patientId!, encounterId: opdOrPriorVisit.id };
  }

  return { allowed: false, patientId: patientId!, encounterId };
}

/**
 * Express Middleware enforcing patient access rules (PART T2)
 */
export function patientAccess(mode: 'full' | 'summary_only' = 'full') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.hospitalUser?.sub ?? req.user?.sub;
    const hospitalId = req.hospitalId ?? req.user?.hospitalId;

    if (!userId || !hospitalId) {
      res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required' });
      return;
    }

    // Extract target ID
    const url = `${req.baseUrl || ''}${req.path || ''}${req.originalUrl || ''}`;
    const targetPatientId =
      (typeof req.params.patientId === 'string' ? req.params.patientId : undefined) ||
      (typeof req.params.id === 'string' && url.includes('/patients') ? req.params.id : undefined) ||
      (typeof req.query.patientId === 'string' ? req.query.patientId : undefined) ||
      (typeof req.body?.patientId === 'string' ? req.body.patientId : undefined);

    const targetEncounterId =
      (typeof req.params.encounterId === 'string' ? req.params.encounterId : undefined) ||
      (typeof req.params.id === 'string' && url.includes('/encounters') ? req.params.id : undefined) ||
      (typeof req.query.encounterId === 'string' ? req.query.encounterId : undefined) ||
      (typeof req.body?.encounterId === 'string' ? req.body.encounterId : undefined);

    if (!targetPatientId && !targetEncounterId) {
      // If neither is present on this route, continue
      next();
      return;
    }

    try {
      const evaluation = await evaluatePatientAccess(hospitalId, userId, {
        patientId: targetPatientId,
        encounterId: targetEncounterId,
      });

      // Verify restricted patient status (flags VIP / MLC / restricted)
      const patient = await prisma.patient.findFirst({
        where: { id: evaluation.patientId, hospitalId },
        select: { id: true, flags: true },
      });

      if (patient) {
        const flags = Array.isArray(patient.flags) ? patient.flags : [];
        const isRestricted = flags.some((f) => ['vip', 'VIP', 'mlc', 'MLC', 'restricted', 'RESTRICTED'].includes(f));

        if (isRestricted) {
          const accessReason =
            (req.headers['x-access-reason'] as string) ||
            req.body?.accessReason ||
            req.body?.reason ||
            (req.query.accessReason as string);

          if (!accessReason || accessReason.trim().length === 0) {
            res.status(403).json({
              success: false,
              code: 'RESTRICTED_PATIENT_REASON_REQUIRED',
              message: 'This patient has restricted status (VIP / MLC / Restricted). An explicit access reason is required.',
            });
            return;
          }

          // Audit restricted access
          await audit({
            userId,
            hospitalId,
            action: 'patient.restricted.accessed',
            module: 'clinical',
            entityId: patient.id,
            newValues: { reason: accessReason, path: req.originalUrl },
          });
        }
      }

      if (evaluation.allowed) {
        req.patientAccess = {
          allowed: true,
          mode: 'full',
          patientId: evaluation.patientId,
          encounterId: evaluation.encounterId,
          accessPath: evaluation.accessPath,
        };
        next();
        return;
      }

      // If full access requested but user only qualifies for summary or break-glass
      if (mode === 'summary_only') {
        req.patientAccess = {
          allowed: true,
          mode: 'summary_only',
          patientId: evaluation.patientId,
          encounterId: evaluation.encounterId,
        };
        next();
        return;
      }

      // Access denied
      res.status(403).json({
        success: false,
        code: 'NO_PATIENT_ACCESS',
        message: 'No direct patient access. Use break-glass to request emergency 4-hour clinical access.',
        details: { patientId: evaluation.patientId },
      });
    } catch (err) {
      next(err);
    }
  };
}
