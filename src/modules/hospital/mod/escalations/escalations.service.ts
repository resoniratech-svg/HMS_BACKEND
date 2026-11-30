import { prisma } from '../../../../db/prisma';
import { writeModLog } from '../../core/mod-log.service';
import { invalidateDashboardCache } from '../dashboard/dashboard.service';
import { createNotification } from '../../notifications/notifications.service';
import {
  ListEscalationsQuery,
  CallEscalationInput,
  AssignEscalationInput,
  ActionEscalationInput,
  CloseEscalationInput,
} from './escalations.schemas';

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code });
}

export async function listEscalations(hospitalId: string, query: ListEscalationsQuery) {
  const where: any = {
    hospitalId,
    OR: [{ toRoleCode: 'manager_on_duty' }, { modLevelAt: { not: null } }],
  };

  if (query.status === 'open' || query.status === 'acknowledged' || query.status === 'closed') {
    where.status = query.status;
  } else if (query.status !== 'all') {
    where.status = { in: ['open', 'acknowledged'] };
  }

  if (query.type) {
    where.alertType = query.type;
  }

  if (query.area) {
    const areaLower = query.area.toLowerCase();
    if (areaLower === 'er' || areaLower === 'emergency') {
      where.encounter = { encounterType: 'emergency' };
    } else if (areaLower === 'ot') {
      where.encounter = {
        OR: [
          { surgeries: { some: { status: { in: ['in_preop', 'in_ot', 'in_recovery', 'scheduled'] } } } },
          { department: { name: { contains: 'OT', mode: 'insensitive' } } },
        ],
      };
    } else if (areaLower === 'icu') {
      where.encounter = {
        OR: [
          { currentBed: { name: { contains: 'ICU', mode: 'insensitive' } } },
          { currentBed: { parent: { name: { contains: 'ICU', mode: 'insensitive' } } } },
        ],
      };
    } else if (areaLower === 'ward') {
      where.encounter = {
        encounterType: 'ipd',
      };
    }
  }

  const [alerts, total] = await Promise.all([
    prisma.alert.findMany({
      where,
      orderBy: [{ level: 'desc' }, { createdAt: 'desc' }],
      take: query.limit,
      skip: query.offset,
      include: {
        patient: {
          select: {
            id: true,
            patientNo: true,
            fullName: true,
            gender: true,
            dob: true,
          },
        },
        encounter: {
          select: {
            id: true,
            encounterNo: true,
            status: true,
            department: {
              select: {
                id: true,
                name: true,
              },
            },
            currentBed: {
              select: {
                id: true,
                name: true,
                parent: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
          },
        },
        assignedTo: {
          select: {
            id: true,
            name: true,
          },
        },
        closedBy: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    }),
    prisma.alert.count({ where }),
  ]);

  const now = Date.now();
  const escalations = alerts.map((alert) => {
    const escalatedAt = alert.modLevelAt || alert.createdAt;
    const waitMins = Math.floor((now - new Date(escalatedAt).getTime()) / 60000);
    return {
      id: alert.id,
      alert_type: alert.alertType,
      level: alert.level,
      message: alert.message,
      status: alert.status,
      ack_due_at: alert.ackDueAt,
      acknowledged_at: alert.acknowledgedAt,
      mod_level_at: alert.modLevelAt,
      escalated_at: escalatedAt,
      wait_mins: waitMins,
      action_note: alert.actionNote,
      patient: alert.patient
        ? {
            id: alert.patient.id,
            mrn: alert.patient.patientNo,
            name: alert.patient.fullName,
            gender: alert.patient.gender,
            bed: alert.encounter?.currentBed?.name || null,
            ward: alert.encounter?.currentBed?.parent?.name || null,
          }
        : null,
      encounter: alert.encounter
        ? {
            id: alert.encounter.id,
            encounter_no: alert.encounter.encounterNo,
            status: alert.encounter.status,
            department: alert.encounter.department?.name || null,
          }
        : null,
      assigned_to: alert.assignedTo ? { id: alert.assignedTo.id, name: alert.assignedTo.name } : null,
      closed_by: alert.closedBy ? { id: alert.closedBy.id, name: alert.closedBy.name } : null,
      closed_at: alert.closedAt,
    };
  });

  return {
    escalations,
    total,
    limit: query.limit,
    offset: query.offset,
  };
}

export async function getEscalationDetails(hospitalId: string, alertId: string, now: Date = new Date()) {
  const alert = await prisma.alert.findFirst({
    where: {
      id: alertId,
      hospitalId,
      OR: [{ toRoleCode: 'manager_on_duty' }, { modLevelAt: { not: null } }],
    },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
        },
      },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          status: true,
          departmentId: true,
          doctorUserId: true,
          department: {
            select: {
              id: true,
              name: true,
              specialityCode: true,
              headUserId: true,
              headUser: {
                select: {
                  id: true,
                  name: true,
                  mobile: true,
                },
              },
            },
          },
          currentBed: {
            select: {
              id: true,
              name: true,
              parentId: true,
              parent: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
        },
      },
      assignedTo: {
        select: {
          id: true,
          name: true,
          mobile: true,
        },
      },
      closedBy: {
        select: {
          id: true,
          name: true,
        },
      },
      acknowledgedUser: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  if (!alert) {
    throw httpError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found or not at MOD level');
  }

  // Parse alert escalations chain
  const history = (Array.isArray(alert.escalations) ? alert.escalations : []) as any[];
  const alertChain = history.map((entry) => ({
    role: entry.role,
    user_id: entry.userId || null,
    at: entry.at,
    skipped: entry.skipped || [],
  }));

  // Resolve Contact Directory dynamically from duty_roster
  const wardId = alert.encounter?.currentBed?.parentId || null;
  const specialtyCode = alert.encounter?.department?.specialityCode || null;

  const contacts: any[] = [];

  // 1. Duty doctor of patient's ward
  if (wardId) {
    const dutyDocRoster = await prisma.dutyRoster.findFirst({
      where: {
        hospitalId,
        status: 'published',
        absent: false,
        startsAt: { lte: now },
        endsAt: { gte: now },
        roleGroup: 'duty_doctor',
        wardIds: { has: wardId },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            mobile: true,
          },
        },
      },
    });
    if (dutyDocRoster?.user) {
      contacts.push({
        role: 'Duty Doctor (Ward)',
        userId: dutyDocRoster.user.id,
        name: dutyDocRoster.user.name,
        mobile: dutyDocRoster.user.mobile,
        onCall: dutyDocRoster.onCall,
      });
    }
  }

  // 2. Charge nurse on duty in that ward
  if (wardId) {
    const chargeNurseRoster = await prisma.dutyRoster.findFirst({
      where: {
        hospitalId,
        status: 'published',
        absent: false,
        startsAt: { lte: now },
        endsAt: { gte: now },
        roleGroup: 'charge_nurse',
        wardIds: { has: wardId },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            mobile: true,
          },
        },
      },
    });
    if (chargeNurseRoster?.user) {
      contacts.push({
        role: 'Charge Nurse (Ward)',
        userId: chargeNurseRoster.user.id,
        name: chargeNurseRoster.user.name,
        mobile: chargeNurseRoster.user.mobile,
        onCall: chargeNurseRoster.onCall,
      });
    }
  }

  // 3. On-call consultant of specialty
  const consultantRoster = await prisma.dutyRoster.findFirst({
    where: {
      hospitalId,
      status: 'published',
      absent: false,
      startsAt: { lte: now },
      endsAt: { gte: now },
      onCall: true,
      ...(specialtyCode ? { specialityCode: specialtyCode } : {}),
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          mobile: true,
        },
      },
    },
  });
  if (consultantRoster?.user) {
    contacts.push({
      role: 'On-Call Consultant',
      userId: consultantRoster.user.id,
      name: consultantRoster.user.name,
      mobile: consultantRoster.user.mobile,
      onCall: true,
    });
  }

  // 4. Department head
  if (alert.encounter?.department?.headUser) {
    contacts.push({
      role: 'Department Head',
      userId: alert.encounter.department.headUser.id,
      name: alert.encounter.department.headUser.name,
      mobile: alert.encounter.department.headUser.mobile,
      onCall: false,
    });
  }

  return {
    alert: {
      id: alert.id,
      alert_type: alert.alertType,
      level: alert.level,
      message: alert.message,
      status: alert.status,
      ack_due_at: alert.ackDueAt,
      acknowledged_at: alert.acknowledgedAt,
      acknowledged_by: alert.acknowledgedUser ? { id: alert.acknowledgedUser.id, name: alert.acknowledgedUser.name } : null,
      mod_level_at: alert.modLevelAt,
      action_note: alert.actionNote,
      assigned_to: alert.assignedTo ? { id: alert.assignedTo.id, name: alert.assignedTo.name } : null,
      closed_by: alert.closedBy ? { id: alert.closedBy.id, name: alert.closedBy.name } : null,
      closed_at: alert.closedAt,
    },
    alert_chain: alertChain,
    patient_summary: alert.patient
      ? {
          id: alert.patient.id,
          mrn: alert.patient.patientNo,
          name: alert.patient.fullName,
          gender: alert.patient.gender,
          date_of_birth: alert.patient.dob,
        }
      : null,
    encounter_summary: alert.encounter
      ? {
          id: alert.encounter.id,
          encounter_no: alert.encounter.encounterNo,
          status: alert.encounter.status,
          department: alert.encounter.department?.name || null,
          bed: alert.encounter.currentBed?.name || null,
          ward: alert.encounter.currentBed?.parent?.name || null,
        }
      : null,
    contact_directory: contacts,
  };
}

export async function acknowledgeEscalation(
  hospitalId: string,
  alertId: string,
  user: { id: string; name?: string },
  modShift?: any,
) {
  const alert = await prisma.alert.findFirst({
    where: {
      id: alertId,
      hospitalId,
      OR: [{ toRoleCode: 'manager_on_duty' }, { modLevelAt: { not: null } }],
    },
  });

  if (!alert) {
    throw httpError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found or not at MOD level');
  }

  if (alert.status === 'closed') {
    throw httpError(400, 'ALERT_ALREADY_CLOSED', 'Closed alerts cannot be acknowledged');
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.alert.update({
      where: { id: alertId },
      data: {
        status: 'acknowledged',
        acknowledgedBy: user.id,
        acknowledgedAt: now,
      },
    });

    await writeModLog(
      {
        hospitalId,
        modShiftId: modShift?.id ?? null,
        entryType: 'escalation',
        title: 'Escalation acknowledged by MOD',
        description: `Alert ${alert.alertType} (level ${alert.level}) acknowledged`,
        linkedType: 'alert',
        linkedId: alert.id,
        patientId: alert.patientId,
        encounterId: alert.encounterId,
        createdBy: user.id,
        details: {
          alertId: alert.id,
          alertType: alert.alertType,
          level: alert.level,
        },
      },
      tx,
    );

    return res;
  });

  invalidateDashboardCache(hospitalId);

  return updated;
}

export async function recordCallForEscalation(
  hospitalId: string,
  alertId: string,
  input: CallEscalationInput,
  user: { id: string; name?: string },
  modShift?: any,
) {
  const alert = await prisma.alert.findFirst({
    where: {
      id: alertId,
      hospitalId,
      OR: [{ toRoleCode: 'manager_on_duty' }, { modLevelAt: { not: null } }],
    },
  });

  if (!alert) {
    throw httpError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found or not at MOD level');
  }

  const recipientLabel = input.recipientName || input.phoneNumber || input.toUserId || 'Staff';
  const callTitle = `Call to ${recipientLabel}: ${input.purpose}`;

  const entry = await prisma.$transaction(async (tx) => {
    const log = await writeModLog(
      {
        hospitalId,
        modShiftId: modShift?.id ?? null,
        entryType: 'call',
        title: callTitle,
        description: input.result,
        outcome: input.result,
        linkedType: 'alert',
        linkedId: alert.id,
        patientId: alert.patientId,
        encounterId: alert.encounterId,
        createdBy: user.id,
        details: {
          alertId: alert.id,
          toUserId: input.toUserId ?? null,
          phoneNumber: input.phoneNumber ?? null,
          recipientName: input.recipientName ?? null,
          purpose: input.purpose,
          result: input.result,
        },
      },
      tx,
    );

    // Also append to alert action notes for context
    const timestamp = new Date().toISOString();
    const callNote = `[${timestamp} Call by ${user.name || 'MOD'} to ${recipientLabel}]: ${input.purpose} -> ${input.result}`;
    const nextActionNote = alert.actionNote ? `${alert.actionNote}\n${callNote}` : callNote;

    await tx.alert.update({
      where: { id: alertId },
      data: { actionNote: nextActionNote },
    });

    return log;
  });

  invalidateDashboardCache(hospitalId);

  return { success: true, logEntryId: entry.id.toString() };
}

export async function assignEscalation(
  hospitalId: string,
  alertId: string,
  input: AssignEscalationInput,
  user: { id: string; name?: string },
  modShift?: any,
) {
  const alert = await prisma.alert.findFirst({
    where: {
      id: alertId,
      hospitalId,
      OR: [{ toRoleCode: 'manager_on_duty' }, { modLevelAt: { not: null } }],
    },
  });

  if (!alert) {
    throw httpError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found or not at MOD level');
  }

  const assignedUser = await prisma.user.findFirst({
    where: { id: input.userId, hospitalId },
    select: { id: true, name: true },
  });

  if (!assignedUser) {
    throw httpError(404, 'USER_NOT_FOUND', 'Assigned user does not exist in this hospital');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.alert.update({
      where: { id: alertId },
      data: {
        assignedToId: input.userId,
      },
    });

    await writeModLog(
      {
        hospitalId,
        modShiftId: modShift?.id ?? null,
        entryType: 'escalation',
        title: `Escalation assigned to ${assignedUser.name}`,
        description: input.note || null,
        linkedType: 'alert',
        linkedId: alert.id,
        patientId: alert.patientId,
        encounterId: alert.encounterId,
        createdBy: user.id,
        details: {
          alertId: alert.id,
          assignedToUserId: input.userId,
          assignedToName: assignedUser.name,
          note: input.note || null,
        },
      },
      tx,
    );

    return res;
  });

  // Notify assigned user
  await createNotification(hospitalId, input.userId, {
    type: 'ALERT_ASSIGNED_BY_MOD',
    title: 'Alert assigned by Manager on Duty',
    body: input.note || alert.message,
    data: { alertId: alert.id, sound: 'urgent' },
  }).catch(() => {});

  invalidateDashboardCache(hospitalId);

  return updated;
}

export async function actionEscalation(
  hospitalId: string,
  alertId: string,
  input: ActionEscalationInput,
  user: { id: string; name?: string },
  modShift?: any,
) {
  const alert = await prisma.alert.findFirst({
    where: {
      id: alertId,
      hospitalId,
      OR: [{ toRoleCode: 'manager_on_duty' }, { modLevelAt: { not: null } }],
    },
  });

  if (!alert) {
    throw httpError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found or not at MOD level');
  }

  const timestamp = new Date().toISOString();
  const newNoteLine = `[${timestamp} ${user.name || 'MOD'}]: ${input.note}`;
  const updatedActionNote = alert.actionNote ? `${alert.actionNote}\n${newNoteLine}` : newNoteLine;

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.alert.update({
      where: { id: alertId },
      data: {
        actionNote: updatedActionNote,
      },
    });

    await writeModLog(
      {
        hospitalId,
        modShiftId: modShift?.id ?? null,
        entryType: 'escalation',
        title: 'Action recorded on escalation',
        description: input.note,
        linkedType: 'alert',
        linkedId: alert.id,
        patientId: alert.patientId,
        encounterId: alert.encounterId,
        createdBy: user.id,
        details: {
          alertId: alert.id,
          actionNote: input.note,
        },
      },
      tx,
    );

    return res;
  });

  invalidateDashboardCache(hospitalId);

  return updated;
}

export async function closeEscalation(
  hospitalId: string,
  alertId: string,
  input: CloseEscalationInput,
  user: { id: string; name?: string },
  modShift?: any,
) {
  if (!input.actionNote || input.actionNote.trim().length === 0) {
    throw httpError(400, 'ACTION_NOTE_REQUIRED', 'Closing an alert at MOD level requires an actionNote');
  }

  const alert = await prisma.alert.findFirst({
    where: {
      id: alertId,
      hospitalId,
      OR: [{ toRoleCode: 'manager_on_duty' }, { modLevelAt: { not: null } }],
    },
  });

  if (!alert) {
    throw httpError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found or not at MOD level');
  }

  if (alert.status === 'closed') {
    throw httpError(400, 'ALERT_ALREADY_CLOSED', 'Alert is already closed');
  }

  const now = new Date();
  const timestamp = now.toISOString();
  const closeNoteLine = `[${timestamp} Closed by ${user.name || 'MOD'}]: ${input.actionNote}`;
  const finalActionNote = alert.actionNote ? `${alert.actionNote}\n${closeNoteLine}` : closeNoteLine;

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.alert.update({
      where: { id: alertId },
      data: {
        status: 'closed',
        closedById: user.id,
        closedAt: now,
        actionNote: finalActionNote,
      },
    });

    await writeModLog(
      {
        hospitalId,
        modShiftId: modShift?.id ?? null,
        entryType: 'escalation',
        title: 'Escalation closed by MOD',
        description: input.actionNote,
        outcome: 'closed',
        status: 'done',
        linkedType: 'alert',
        linkedId: alert.id,
        patientId: alert.patientId,
        encounterId: alert.encounterId,
        createdBy: user.id,
        details: {
          alertId: alert.id,
          actionNote: input.actionNote,
        },
      },
      tx,
    );

    return res;
  });

  invalidateDashboardCache(hospitalId);

  return updated;
}
