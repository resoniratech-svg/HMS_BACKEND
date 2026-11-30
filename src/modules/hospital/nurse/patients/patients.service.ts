import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';

/**
 * Returns the list of patients in beds assigned to this nurse for the active shift.
 */
export async function getMyPatients(hospitalId: string, nurseUserId: string) {
  const now = new Date();

  // 1. Fetch active assignments for this nurse
  const assignments = await prisma.nurseAssignment.findMany({
    where: {
      hospitalId,
      nurseUserId,
      status: 'active',
      validFrom: { lte: now },
      validTo: { gte: now },
    },
    include: {
      ward: { select: { id: true, code: true, name: true } },
    },
  });

  const bedIds = new Set<string>();
  assignments.forEach((a) => a.bedIds.forEach((bId) => bedIds.add(bId)));

  if (bedIds.size === 0) {
    return {
      activeShift: null,
      assignedBedsCount: 0,
      patients: [],
    };
  }

  // 2. Fetch occupied encounters in these beds
  const encounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      currentBedId: { in: Array.from(bedIds) },
      status: { in: ['admitted', 'open', 'in_consultation'] },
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
      doctorUser: { select: { id: true, name: true } },
      currentBed: {
        select: {
          id: true,
          code: true,
          name: true,
          parent: { select: { id: true, code: true, name: true, parent: { select: { id: true, code: true, name: true } } } },
        },
      },
    },
  });

  const encounterIds = encounters.map((e) => e.id);
  const patientIds = encounters.map((e) => e.patientId);

  // 3. Fetch active allergies (red allergy alert)
  const allergies = await prisma.allergy.findMany({
    where: {
      hospitalId,
      patientId: { in: patientIds },
      status: 'active',
    },
    select: {
      patientId: true,
      substance: true,
      severity: true,
      reaction: true,
    },
  });
  const allergiesByPatient = new Map<string, any[]>();
  allergies.forEach((a) => {
    const list = allergiesByPatient.get(a.patientId) || [];
    list.push(a);
    allergiesByPatient.set(a.patientId, list);
  });

  // 4. Fetch latest vitals for each encounter
  const vitals = await prisma.observation.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      status: 'valid',
    },
    orderBy: { recordedAt: 'desc' },
  });

  const latestVitalsByEncounter = new Map<string, any>();
  vitals.forEach((v) => {
    const current = latestVitalsByEncounter.get(v.encounterId) || {};
    if (!current[v.obsType]) {
      current[v.obsType] = {
        valueNum: v.valueNum,
        valueText: v.valueText,
        unit: v.unit,
        abnormal: v.abnormal,
        recordedAt: v.recordedAt,
        recordedRole: v.recordedRole,
      };
      latestVitalsByEncounter.set(v.encounterId, current);
    }
  });

  // 5. Carried-over and pending tasks
  const pendingTasks = await prisma.task.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      status: 'pending',
    },
    select: {
      id: true,
      encounterId: true,
      title: true,
      dueAt: true,
      carriedOverCount: true,
      notDoneReason: true,
    },
  });

  const tasksByEncounter = new Map<string, { total: number; carriedOver: any[] }>();
  pendingTasks.forEach((t) => {
    const obj = tasksByEncounter.get(t.encounterId!) || { total: 0, carriedOver: [] };
    obj.total++;
    if (t.carriedOverCount > 0) {
      obj.carriedOver.push(t);
    }
    tasksByEncounter.set(t.encounterId!, obj);
  });

  // 6. Doses due soon
  const dueDoses = await prisma.medicationAdministration.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      status: 'due',
      dueAt: { lte: new Date(now.getTime() + 2 * 3600000) }, // next 2 hours
    },
    include: {
      medicationOrder: { select: { name: true, strength: true, route: true } },
    },
    orderBy: { dueAt: 'asc' },
  });

  const dueDosesByEncounter = new Map<string, any[]>();
  dueDoses.forEach((d) => {
    const list = dueDosesByEncounter.get(d.encounterId) || [];
    list.push({
      id: d.id,
      medicationName: d.medicationOrder?.name || 'Medication',
      strength: d.medicationOrder?.strength,
      route: d.medicationOrder?.route,
      dueAt: d.dueAt,
      isOverdue: d.dueAt ? d.dueAt < now : false,
      changeFlag: d.changeFlag,
    });
    dueDosesByEncounter.set(d.encounterId, list);
  });

  // 7. Open alerts
  const alerts = await prisma.alert.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      status: { notIn: ['acknowledged', 'resolved'] },
    },
    orderBy: { level: 'desc' },
  });
  const alertsByEncounter = new Map<string, any[]>();
  alerts.forEach((a) => {
    const list = alertsByEncounter.get(a.encounterId!) || [];
    list.push(a);
    alertsByEncounter.set(a.encounterId!, list);
  });

  // Format patient cards
  const patients = encounters.map((enc) => {
    const p = enc.patient;
    const flags = Array.isArray(p.flags) ? p.flags : [];

    let age: number | null = null;
    if (p.dob) {
      const diff = now.getTime() - new Date(p.dob).getTime();
      age = Math.floor(diff / (365.25 * 24 * 3600000));
    }

    const patientAllergies = allergiesByPatient.get(p.id) || [];
    const vitalsObj = latestVitalsByEncounter.get(enc.id) || {};
    const taskInfo = tasksByEncounter.get(enc.id) || { total: 0, carriedOver: [] };
    const nextDoses = dueDosesByEncounter.get(enc.id) || [];
    const openAlerts = alertsByEncounter.get(enc.id) || [];

    const room = (enc.currentBed as any)?.parent;
    const ward = room?.parent;

    return {
      encounterId: enc.id,
      encounterNo: enc.encounterNo,
      patientId: p.id,
      patientNo: p.patientNo,
      fullName: p.fullName,
      gender: p.gender,
      age,
      admittedAt: enc.admittedAt,
      consultant: enc.doctorUser ? enc.doctorUser.name : null,
      location: {
        bedId: enc.currentBed?.id,
        bedCode: enc.currentBed?.code,
        roomCode: room?.code,
        wardCode: ward?.code,
        wardName: ward?.name,
      },
      allergies: patientAllergies,
      hasAllergies: patientAllergies.length > 0,
      flags: {
        isVip: flags.some((f) => ['vip', 'VIP'].includes(f)),
        isMlc: flags.some((f) => ['mlc', 'MLC'].includes(f)),
        isRestricted: flags.some((f) => ['restricted', 'RESTRICTED'].includes(f)),
        isDnr: flags.some((f) => ['dnr', 'DNR'].includes(f)),
        isIsolation: flags.some((f) => ['isolation', 'ISOLATION'].includes(f)),
        isFallRisk: flags.some((f) => ['fall_risk', 'FALL_RISK'].includes(f)),
      },
      latestVitals: vitalsObj,
      tasksSummary: {
        pendingCount: taskInfo.total,
        carriedOverCount: taskInfo.carriedOver.length,
        carriedOverTasks: taskInfo.carriedOver,
      },
      nextDosesDue: nextDoses,
      openAlerts,
    };
  });

  return {
    shiftName: assignments[0]?.shiftName || 'Current Shift',
    assignedBedsCount: bedIds.size,
    patients,
  };
}

/**
 * Returns comprehensive Bedside Nursing Workspace for a patient encounter.
 */
export async function getNursingWorkspace(hospitalId: string, encounterId: string, userId: string) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: {
      patient: true,
      doctorUser: { select: { id: true, name: true, mobile: true } },
      currentBed: {
        include: {
          parent: {
            include: { parent: true },
          },
        },
      },
    },
  });

  const patient = encounter.patient;
  const now = new Date();

  // 1. Allergies
  const allergies = await prisma.allergy.findMany({
    where: { hospitalId, patientId: patient.id, status: 'active' },
  });

  // 2. Active diagnoses
  const diagnoses = await prisma.diagnosis.findMany({
    where: { hospitalId, patientId: patient.id, status: 'active' },
    orderBy: { isPrimary: 'desc' },
  });

  // 3. Active medication orders
  const medicationOrders = await prisma.medicationOrder.findMany({
    where: {
      hospitalId,
      encounterId: encounter.id,
      status: { in: ['signed', 'cosigned'] },
    },
    include: {
      administrations: {
        where: { dueAt: { gte: new Date(now.getTime() - 24 * 3600000) } },
        orderBy: { dueAt: 'asc' },
        take: 10,
      },
    },
  });

  // 4. Latest vital signs & observations
  const observations = await prisma.observation.findMany({
    where: { hospitalId, encounterId: encounter.id, status: 'valid' },
    orderBy: { recordedAt: 'desc' },
    take: 50,
  });

  // 5. Active lines, drains, and wounds
  const devices = await prisma.patientDevice.findMany({
    where: { hospitalId, encounterId: encounter.id, status: 'active' },
    orderBy: { insertedAt: 'desc' },
  });

  // 6. Pending and active nursing tasks
  const tasks = await prisma.task.findMany({
    where: {
      hospitalId,
      encounterId: encounter.id,
      status: { in: ['pending', 'in_progress'] },
    },
    orderBy: { dueAt: 'asc' },
  });

  // 7. Recent nursing notes
  const nursingNotes = await prisma.clinicalNote.findMany({
    where: {
      hospitalId,
      encounterId: encounter.id,
      noteType: {
        in: [
          'nursing_note',
          'nursing_admission_assessment',
          'risk_assessment',
          'care_plan',
          'care_plan_evaluation',
          'transfer_handover',
        ],
      },
    },
    include: {
      author: { select: { id: true, name: true, role: true } },
    },
    orderBy: { writtenAt: 'desc' },
    take: 10,
  });

  // 8. Pending results
  const diagnosticOrders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      encounterId: encounter.id,
      resultStatus: { in: ['preliminary', 'final', 'amended'] },
    },
    orderBy: { resultReadyAt: 'desc' },
    take: 10,
  });

  // 9. Active alerts
  const alerts = await prisma.alert.findMany({
    where: {
      hospitalId,
      encounterId: encounter.id,
      status: { notIn: ['acknowledged', 'resolved'] },
    },
    orderBy: { level: 'desc' },
  });

  // Location details
  const room = (encounter.currentBed as any)?.parent;
  const ward = room?.parent;

  return {
    patient: {
      id: patient.id,
      patientNo: patient.patientNo,
      fullName: patient.fullName,
      gender: patient.gender,
      dob: patient.dob,
      bloodGroup: patient.bloodGroup,
      flags: patient.flags,
      allergies,
    },
    encounter: {
      id: encounter.id,
      encounterNo: encounter.encounterNo,
      encounterType: encounter.encounterType,
      status: encounter.status,
      admittedAt: encounter.admittedAt,
      consultant: encounter.doctorUser ? encounter.doctorUser.name : null,
      payer: encounter.payer,
      location: {
        bedId: encounter.currentBed?.id,
        bedCode: encounter.currentBed?.code,
        roomCode: room?.code,
        wardCode: ward?.code,
        wardName: ward?.name,
      },
    },
    diagnoses,
    medicationOrders,
    observations,
    devices,
    tasks,
    nursingNotes,
    diagnosticOrders,
    alerts,
  };
}

/**
 * Returns timeline of what changed for the patient.
 */
export async function getEncounterTimeline(hospitalId: string, encounterId: string, since?: string) {
  const sinceDate = since ? new Date(since) : new Date(Date.now() - 24 * 3600000);

  const [notes, admins, obs, tasks, alerts] = await Promise.all([
    prisma.clinicalNote.findMany({
      where: { hospitalId, encounterId, writtenAt: { gte: sinceDate } },
      select: { id: true, noteType: true, writtenAt: true, author: { select: { name: true } } },
    }),
    prisma.medicationAdministration.findMany({
      where: { hospitalId, encounterId, createdAt: { gte: sinceDate } },
      select: { id: true, kind: true, status: true, givenAt: true, dueAt: true, doseGiven: true },
    }),
    prisma.observation.findMany({
      where: { hospitalId, encounterId, recordedAt: { gte: sinceDate }, status: 'valid' },
      select: { id: true, obsType: true, valueNum: true, valueText: true, recordedAt: true },
    }),
    prisma.task.findMany({
      where: { hospitalId, encounterId, updatedAt: { gte: sinceDate } },
      select: { id: true, title: true, status: true, updatedAt: true },
    }),
    prisma.alert.findMany({
      where: { hospitalId, encounterId, createdAt: { gte: sinceDate } },
      select: { id: true, alertType: true, message: true, level: true, createdAt: true },
    }),
  ]);

  const timeline = [
    ...notes.map((n) => ({ type: 'note', timestamp: n.writtenAt, data: n })),
    ...admins.map((a) => ({ type: 'medication', timestamp: a.givenAt || a.dueAt, data: a })),
    ...obs.map((o) => ({ type: 'observation', timestamp: o.recordedAt, data: o })),
    ...tasks.map((t) => ({ type: 'task', timestamp: t.updatedAt, data: t })),
    ...alerts.map((al) => ({ type: 'alert', timestamp: al.createdAt, data: al })),
  ].sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

  return timeline;
}

/**
 * Records an audit log and last_viewed entry when a nurse opens an encounter record.
 */
export async function recordEncounterViewed(hospitalId: string, encounterId: string, userId: string) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
  });

  await prisma.lastViewed.upsert({
    where: {
      userId_encounterId: {
        userId,
        encounterId,
      },
    },
    create: {
      hospitalId,
      userId,
      encounterId,
      viewedAt: new Date(),
    },
    update: {
      viewedAt: new Date(),
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'nurse.patient.viewed',
    module: 'nurse',
    entityId: encounter.id,
    newValues: { patientId: encounter.patientId, encounterNo: encounter.encounterNo },
  });

  return { success: true };
}
