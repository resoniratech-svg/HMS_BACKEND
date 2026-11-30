import { prisma } from '../../../../db/prisma';
import { FACTORY_HOSPITAL_DEFAULTS } from '../../../../config/hospitalDefaults';
import { createNotification } from '../../notifications/notifications.service';
import { resolveBedWardId } from '../../nurse/common/nurseAccess';
import { getModOnDuty } from '../../core/mod-on-duty.service';
import { invalidateDashboardCache } from '../../mod/dashboard/dashboard.service';

/**
 * Shared alert escalation (Nurse PART C3, Module 12; Doctor portal alerts):
 * an alert goes to the first role of hospital_settings 'escalation'.chain that has a person on duty;
 * if it is not acknowledged within the window for its type, escalateOverdueAlerts moves it up the chain.
 */

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Db = typeof prisma | Tx;

export type EscalationRole =
  | 'assigned_nurse'
  | 'charge_nurse'
  | 'duty_doctor'
  | 'primary_consultant'
  | 'treating_doctor'
  | 'nursing_superintendent'
  | 'manager_on_duty'
  | 'hospital_admin';

/** Keys of hospital_settings 'escalation' holding acknowledgement windows in minutes */
export type EscalationWindow =
  | 'abnormal_vitals'
  | 'dose_overdue'
  | 'nurse_to_doctor'
  | 'critical_lab_value'
  | 'critical_radiology';

export interface EscalationSettings {
  chain: EscalationRole[];
  windows: Record<EscalationWindow, number>;
}

export interface EscalationEntry {
  role: EscalationRole;
  userId: string | null;
  at: string;
  skipped?: EscalationRole[];
}

export async function getEscalationSettings(hospitalId: string, db: Db = prisma): Promise<EscalationSettings> {
  const row = await db.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'escalation' } },
  });
  const value = { ...FACTORY_HOSPITAL_DEFAULTS.escalation, ...((row?.value ?? {}) as Record<string, any>) };
  return {
    chain: (Array.isArray(value.chain) && value.chain.length ? value.chain : FACTORY_HOSPITAL_DEFAULTS.escalation.chain) as EscalationRole[],
    windows: {
      abnormal_vitals: Number(value.abnormal_vitals) || 10,
      dose_overdue: Number(value.dose_overdue) || 30,
      nurse_to_doctor: Number(value.nurse_to_doctor) || 15,
      critical_lab_value: Number(value.critical_lab_value) || 15,
      critical_radiology: Number(value.critical_radiology) || 15,
    },
  };
}

// Roster role groups that hold each escalation role (duty_roster.role_group is varchar(20))
const ROSTER_GROUPS: Partial<Record<EscalationRole, string[]>> = {
  charge_nurse: ['charge_nurse'],
  duty_doctor: ['duty_doctor'],
  nursing_superintendent: ['superintendent', 'nursing_superintendent'],
  manager_on_duty: ['mod'],
};

async function onDutyUser(
  db: Db,
  hospitalId: string,
  groups: string[],
  wardId: string | null,
  at: Date,
): Promise<string | null> {
  const rosters = await db.dutyRoster.findMany({
    where: { hospitalId, roleGroup: { in: groups }, status: 'published', absent: false, startsAt: { lte: at }, endsAt: { gte: at } },
    orderBy: { startsAt: 'asc' },
    select: { userId: true, wardIds: true },
  });
  // Prefer someone rostered for this ward; a roster without wards covers the whole hospital
  const forWard = wardId ? rosters.find((r) => r.wardIds.includes(wardId)) : undefined;
  return (forWard ?? rosters.find((r) => r.wardIds.length === 0) ?? (wardId ? undefined : rosters[0]))?.userId ?? null;
}

/** The person who currently holds `role` for this encounter, or null when nobody does. */
export async function resolveEscalationRecipient(
  hospitalId: string,
  role: EscalationRole,
  encounter: { id: string; currentBedId: string | null; doctorUserId: string | null; careTeam?: unknown } | null,
  at: Date = new Date(),
  db: Db = prisma,
): Promise<string | null> {
  const bedId = encounter?.currentBedId ?? null;
  const wardId = bedId ? await resolveBedWardId(hospitalId, bedId) : null;

  switch (role) {
    case 'assigned_nurse': {
      if (!bedId) return null;
      const assignment = await db.nurseAssignment.findFirst({
        where: { hospitalId, status: 'active', bedIds: { has: bedId }, validFrom: { lte: at }, validTo: { gte: at } },
        // break cover / reassignment hold the bed over the primary while they last
        orderBy: { validFrom: 'desc' },
        select: { nurseUserId: true },
      });
      return assignment?.nurseUserId ?? null;
    }
    case 'primary_consultant':
    case 'treating_doctor': {
      const team = Array.isArray(encounter?.careTeam) ? (encounter!.careTeam as any[]) : [];
      // care_team members: { user_id, care_role, from, to }; an active member has no `to`
      const wanted = role === 'treating_doctor' ? ['treating_doctor', 'primary_consultant'] : ['primary_consultant'];
      const member = wanted.map((r) => team.find((m) => m?.care_role === r && !m?.to)).find(Boolean);
      return member?.user_id ?? encounter?.doctorUserId ?? null;
    }
    case 'nursing_superintendent': {
      const rostered = await onDutyUser(db, hospitalId, ROSTER_GROUPS.nursing_superintendent!, null, at);
      if (rostered) return rostered;
      const user = await db.user.findFirst({
        where: { hospitalId, status: 'active', subRole: 'nursing_superintendent' },
        select: { id: true },
      });
      return user?.id ?? null;
    }
    case 'hospital_admin': {
      const user = await db.user.findFirst({ where: { hospitalId, status: 'active', role: 'hospital_admin' }, select: { id: true } });
      return user?.id ?? null;
    }
    case 'manager_on_duty': {
      const mod = await getModOnDuty(hospitalId, null, at);
      if (mod.userId) return mod.userId;
      // Fallback chain from hospital_settings 'mod'
      const modSettingsRow = await db.hospitalSetting.findUnique({
        where: { hospitalId_section: { hospitalId, section: 'mod' } },
      });
      const modSettings = { ...((FACTORY_HOSPITAL_DEFAULTS as any).mod ?? {}), ...((modSettingsRow?.value ?? {}) as Record<string, any>) };
      const fallbackUsers = Array.isArray(modSettings.fallback_users) ? modSettings.fallback_users : [];
      if (fallbackUsers.length > 0 && typeof fallbackUsers[0] === 'string') {
        return fallbackUsers[0];
      }
      return null;
    }
    default:
      return onDutyUser(db, hospitalId, ROSTER_GROUPS[role] ?? [], wardId, at);
  }
}

/** First role at or after `fromIndex` in the chain that has a person; skipped roles are recorded. */
async function firstAvailable(
  hospitalId: string,
  chain: EscalationRole[],
  fromIndex: number,
  encounter: Parameters<typeof resolveEscalationRecipient>[2],
  at: Date,
  db: Db,
): Promise<{ role: EscalationRole; userId: string | null; skipped: EscalationRole[] } | null> {
  const skipped: EscalationRole[] = [];
  for (let i = fromIndex; i < chain.length; i++) {
    const userId = await resolveEscalationRecipient(hospitalId, chain[i], encounter, at, db);
    if (userId) return { role: chain[i], userId, skipped };
    skipped.push(chain[i]);
  }
  return null;
}

export interface EscalatingAlertInput {
  encounterId: string;
  patientId?: string;
  alertType: string;
  level: 1 | 2 | 3;
  message: string;
  window: EscalationWindow;
  /** Chain role to start at (default: first role of the chain). Doctor alerts start at duty_doctor. */
  startRole?: EscalationRole;
  /** Extra people notified (not escalated), e.g. the consultant alongside the duty doctor (PART C3) */
  alsoNotify?: EscalationRole[];
  sourceType?: string;
  sourceId?: string;
  /** One open alert per (alertType, sourceType, sourceId); a repeat returns the existing alert */
  dedupe?: boolean;
  /** Clock start, e.g. performed-at of a downtime back-entry; defaults to now */
  at?: Date;
}

/**
 * Creates an alert addressed to the first on-duty person in the escalation chain, with ack deadline from the
 * window for its type, and notifies them. Runs in `db` (pass a transaction to create it atomically).
 */
export async function createEscalatingAlert(hospitalId: string, input: EscalatingAlertInput, db: Db = prisma) {
  if (input.dedupe && input.sourceType && input.sourceId) {
    const existing = await db.alert.findFirst({
      where: {
        hospitalId,
        alertType: input.alertType,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        status: { in: ['open', 'escalated'] },
      },
    });
    if (existing) return existing;
  }

  const encounter = await db.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
    select: { id: true, patientId: true, currentBedId: true, doctorUserId: true, careTeam: true },
  });
  const settings = await getEscalationSettings(hospitalId, db);
  const at = new Date();
  const startIndex = input.startRole ? settings.chain.indexOf(input.startRole) : 0;
  let target = startIndex >= 0 ? await firstAvailable(hospitalId, settings.chain, startIndex, encounter, at, db) : null;
  if (startIndex < 0) {
    // Start role outside the chain (e.g. nursing_superintendent): address it directly; the chain is only the fallback
    const userId = await resolveEscalationRecipient(hospitalId, input.startRole!, encounter, at, db);
    target = userId
      ? { role: input.startRole!, userId, skipped: [] }
      : await firstAvailable(hospitalId, settings.chain, 0, encounter, at, db);
  }
  const windowMin = settings.windows[input.window];

  const entry: EscalationEntry = {
    role: target?.role ?? settings.chain[settings.chain.length - 1],
    userId: target?.userId ?? null,
    at: at.toISOString(),
    ...(target?.skipped.length ? { skipped: target.skipped } : {}),
  };

  const isModLevel = entry.role === 'manager_on_duty';
  let modShiftId: string | null = null;
  if (isModLevel && entry.userId) {
    const activeShift = await db.modShift.findFirst({
      where: { hospitalId, modUserId: entry.userId, status: { in: ['open', 'acknowledged'] } },
      select: { id: true },
    });
    modShiftId = activeShift?.id ?? null;
  }

  const alert = await db.alert.create({
    data: {
      hospitalId,
      patientId: input.patientId ?? encounter?.patientId ?? null,
      encounterId: input.encounterId,
      alertType: input.alertType,
      level: input.level,
      message: input.message,
      sourceType: input.sourceType ?? null,
      sourceId: input.sourceId ?? null,
      toUserId: entry.userId,
      toRoleCode: entry.role,
      ackDueAt: new Date(at.getTime() + windowMin * 60000),
      escalations: [{ ...entry, window: input.window }] as any,
      status: 'open',
      modShiftId: isModLevel ? modShiftId : null,
      modLevelAt: isModLevel ? at : null,
    },
  });

  if (isModLevel) {
    invalidateDashboardCache(hospitalId);
  }

  const notifyIds = new Set<string>();
  if (entry.userId) notifyIds.add(entry.userId);
  for (const role of input.alsoNotify ?? []) {
    const id = await resolveEscalationRecipient(hospitalId, role, encounter, at, db);
    if (id) notifyIds.add(id);
  }
  for (const userId of notifyIds) {
    await createNotification(hospitalId, userId, {
      type: `ALERT_${input.alertType.toUpperCase()}`,
      title: input.level >= 3 ? 'Critical alert' : 'Clinical alert',
      body: input.message,
      data: { alertId: alert.id, encounterId: input.encounterId },
    }).catch(() => {});
  }

  return alert;
}

/**
 * Job (every 5 min): open / escalated alerts past their ack deadline move to the next on-duty role in the
 * chain. Idempotent: each alert is moved with a conditional update on its current deadline.
 */
export async function escalateOverdueAlerts(hospitalId?: string, now: Date = new Date()) {
  const overdue = await prisma.alert.findMany({
    where: {
      ...(hospitalId ? { hospitalId } : {}),
      status: { in: ['open', 'escalated'] },
      ackDueAt: { lt: now },
      toRoleCode: { not: null },
    },
    take: 500,
  });

  let escalated = 0;
  for (const alert of overdue) {
    const history = (Array.isArray(alert.escalations) ? alert.escalations : []) as any[];
    const window: EscalationWindow = history[0]?.window ?? 'abnormal_vitals';
    const settings = await getEscalationSettings(alert.hospitalId);
    const current = settings.chain.indexOf(alert.toRoleCode as EscalationRole);
    if (current < 0) continue; // not chain-managed
    if (current >= settings.chain.length - 1) {
      // Alert is at the top of the chain (manager_on_duty). Handle re-notification and fallback.
      if (alert.status === 'open' || alert.status === 'escalated') {
        const modReachedAt = alert.modLevelAt || alert.createdAt;
        const unackMins = Math.floor((now.getTime() - new Date(modReachedAt).getTime()) / 60000);
        const hasModRenotified = history.some((e: any) => e.role === 'mod_renotify');
        const hasFallbackNotified = history.some((e: any) => e.role === 'mod_fallback');

        if (unackMins >= 30 && !hasFallbackNotified) {
          const modSettingsRow = await prisma.hospitalSetting.findUnique({
            where: { hospitalId_section: { hospitalId: alert.hospitalId, section: 'mod' } },
          });
          const modSettings = { ...((FACTORY_HOSPITAL_DEFAULTS as any).mod ?? {}), ...((modSettingsRow?.value ?? {}) as Record<string, any>) };
          const fallbackUsers: string[] = Array.isArray(modSettings.fallback_users) ? modSettings.fallback_users : [];
          for (const fbUserId of fallbackUsers) {
            await createNotification(alert.hospitalId, fbUserId, {
              type: 'ALERT_MOD_FALLBACK',
              title: 'CRITICAL: MOD alert unacknowledged for >30m',
              body: alert.message,
              data: { alertId: alert.id, encounterId: alert.encounterId, sound: 'urgent' },
            }).catch(() => {});
          }
          await prisma.alert.update({
            where: { id: alert.id },
            data: {
              escalations: [...history, { role: 'mod_fallback', at: now.toISOString(), unackMins, fallbackUsers }] as any,
            },
          });
        } else if (unackMins >= 15 && !hasModRenotified) {
          if (alert.toUserId) {
            await createNotification(alert.hospitalId, alert.toUserId, {
              type: 'ALERT_MOD_RENOTIFY',
              title: 'URGENT: Alert awaiting MOD acknowledgement (>15m)',
              body: alert.message,
              data: { alertId: alert.id, encounterId: alert.encounterId, sound: 'urgent' },
            }).catch(() => {});
          }
          await prisma.alert.update({
            where: { id: alert.id },
            data: {
              escalations: [...history, { role: 'mod_renotify', at: now.toISOString(), unackMins }] as any,
            },
          });
        }
      }
      continue;
    }

    const encounter = alert.encounterId
      ? await prisma.encounter.findFirst({
          where: { id: alert.encounterId, hospitalId: alert.hospitalId },
          select: { id: true, currentBedId: true, doctorUserId: true, careTeam: true },
        })
      : null;
    const target = await firstAvailable(alert.hospitalId, settings.chain, current + 1, encounter, now, prisma);
    if (!target) continue;

    const entry: EscalationEntry = {
      role: target.role,
      userId: target.userId,
      at: now.toISOString(),
      ...(target.skipped.length ? { skipped: target.skipped } : {}),
    };

    const isTargetMod = target.role === 'manager_on_duty';
    let modShiftId: string | null = null;
    if (isTargetMod && target.userId) {
      const activeShift = await prisma.modShift.findFirst({
        where: { hospitalId: alert.hospitalId, modUserId: target.userId, status: { in: ['open', 'acknowledged'] } },
        select: { id: true },
      });
      modShiftId = activeShift?.id ?? null;
    }

    const moved = await prisma.alert.updateMany({
      where: { id: alert.id, ackDueAt: alert.ackDueAt, status: { in: ['open', 'escalated'] } },
      data: {
        toUserId: target.userId,
        toRoleCode: target.role,
        level: Math.min(3, alert.level + 1),
        status: 'escalated',
        ackDueAt: new Date(now.getTime() + settings.windows[window] * 60000),
        escalations: [...history, entry] as any,
        ...(isTargetMod ? { modLevelAt: now, modShiftId } : {}),
      },
    });
    if (moved.count === 0) continue;
    escalated++;
    if (isTargetMod) {
      invalidateDashboardCache(alert.hospitalId);
    }
    if (target.userId) {
      await createNotification(alert.hospitalId, target.userId, {
        type: isTargetMod ? 'ALERT_MOD_ESCALATION' : 'ALERT_ESCALATED',
        title: isTargetMod ? 'Critical alert: escalated to MOD' : 'Escalated alert: not acknowledged in time',
        body: alert.message,
        data: { alertId: alert.id, encounterId: alert.encounterId, sound: isTargetMod ? 'urgent' : undefined },
      }).catch(() => {});
    }
  }
  return { checked: overdue.length, escalated };
}
