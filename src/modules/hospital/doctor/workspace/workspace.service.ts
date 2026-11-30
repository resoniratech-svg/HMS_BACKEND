import { prisma } from '../../../../db/prisma';
import { serializeObservation } from '../../clinical/observations/observations.service';

/**
 * Calculates human-readable age from date of birth.
 */
function calculateAge(dob?: Date | null): string {
  if (!dob) return 'Unknown';
  const birth = new Date(dob);
  const now = new Date();
  let years = now.getFullYear() - birth.getFullYear();
  let months = now.getMonth() - birth.getMonth();
  if (months < 0 || (months === 0 && now.getDate() < birth.getDate())) {
    years--;
    months += 12;
  }
  if (years > 2) return `${years} y`;
  if (years > 0) return `${years} y ${months} m`;
  const diffDays = Math.floor((now.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24));
  return `${diffDays} d`;
}

/**
 * 1. Sticky Workspace Header
 */
export async function getPatientHeader(hospitalId: string, patientId: string, encounterId?: string) {
  const patient = await prisma.patient.findFirst({
    where: { id: patientId, hospitalId },
    select: {
      id: true,
      patientNo: true,
      title: true,
      fullName: true,
      dob: true,
      gender: true,
      bloodGroup: true,
      flags: true,
      payer: true,
    },
  });

  if (!patient) {
    throw new Error('PATIENT_NOT_FOUND');
  }

  // Find target encounter (either explicit, or latest open encounter)
  let encounter: any = null;
  if (encounterId) {
    encounter = await prisma.encounter.findFirst({
      where: { id: encounterId, hospitalId, patientId },
      include: {
        doctorUser: { select: { id: true, name: true, profile: true } },
        currentBed: { select: { id: true, name: true, code: true, parentId: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    });
  } else {
    encounter = await prisma.encounter.findFirst({
      where: {
        hospitalId,
        patientId,
        status: { in: ['open', 'admitted', 'in_consultation', 'awaiting_results', 'discharge_advised', 'booked'] },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        doctorUser: { select: { id: true, name: true, profile: true } },
        currentBed: { select: { id: true, name: true, code: true, parentId: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    });
  }

  // Active allergies (for Red Banner)
  const allergies = await prisma.allergy.findMany({
    where: { hospitalId, patientId, status: 'active' },
    select: { id: true, category: true, substance: true, severity: true, reaction: true },
    orderBy: { createdAt: 'desc' },
  });

  const redBannerAllergies = allergies.map((a) => ({
    id: a.id,
    substance: a.substance,
    category: a.category,
    severity: a.severity,
    reaction: a.reaction,
    isSevere: a.severity === 'severe' || a.category === 'drug',
  }));

  // Diet / NPO status from latest active diet order
  let dietStatus = 'Regular Diet';
  let isNpo = false;
  let npoFrom = null;
  let npoTo = null;

  if (encounter) {
    const dietOrder = await prisma.serviceOrder.findFirst({
      where: {
        hospitalId,
        encounterId: encounter.id,
        orderType: 'diet',
        status: { notIn: ['cancelled'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (dietOrder) {
      const details = (dietOrder.details as any) || {};
      dietStatus = details.diet_type || dietOrder.serviceName;
      isNpo = dietStatus.toLowerCase().includes('npo') || Boolean(details.npo_from);
      npoFrom = details.npo_from || null;
      npoTo = details.npo_to || null;
    }
  }

  // Location hierarchy: Bed -> Room -> Ward
  let locationInfo: any = null;
  if (encounter?.currentBed) {
    const bed = encounter.currentBed;
    let room = null;
    let ward = null;

    if (bed.parentId) {
      const parentLoc = await prisma.location.findFirst({
        where: { id: bed.parentId, hospitalId },
        select: { id: true, name: true, code: true, locationType: true, parentId: true },
      });

      if (parentLoc?.locationType === 'ward') {
        ward = { id: parentLoc.id, name: parentLoc.name, code: parentLoc.code };
      } else if (parentLoc?.locationType === 'room') {
        room = { id: parentLoc.id, name: parentLoc.name, code: parentLoc.code };
        if (parentLoc.parentId) {
          const grandParent = await prisma.location.findFirst({
            where: { id: parentLoc.parentId, hospitalId },
            select: { id: true, name: true, code: true },
          });
          if (grandParent) {
            ward = { id: grandParent.id, name: grandParent.name, code: grandParent.code };
          }
        }
      } else if (parentLoc) {
        ward = { id: parentLoc.id, name: parentLoc.name, code: parentLoc.code };
      }
    }

    locationInfo = {
      bed: { id: bed.id, name: bed.name, code: bed.code },
      room: room ? { id: room.id, name: room.name, code: room.code } : null,
      ward: ward ? { id: ward.id, name: ward.name, code: ward.code } : null,
      department: encounter.department ? { id: encounter.department.id, name: encounter.department.name } : null,
    };
  }

  // Length of stay
  let lengthOfStay = '0 days';
  if (encounter?.admittedAt || encounter?.arrivedAt) {
    const startTime = new Date(encounter.admittedAt || encounter.arrivedAt).getTime();
    const diffHours = Math.floor((Date.now() - startTime) / (1000 * 60 * 60));
    const days = Math.floor(diffHours / 24);
    const remainingHours = diffHours % 24;
    lengthOfStay = days > 0 ? `${days}d ${remainingHours}h` : `${remainingHours}h`;
  }

  // Active flags
  const flags = Array.isArray(patient.flags) ? [...patient.flags] : [];
  if (encounter?.mlc && !flags.includes('MLC')) flags.push('MLC');
  if (encounter?.triageLevel) flags.push(`Triage: ${encounter.triageLevel}`);

  // Payer
  const payer = (encounter?.payer as any) || (patient.payer as any) || { type: 'cash' };

  return {
    patient: {
      id: patient.id,
      uhid: patient.patientNo,
      fullName: `${patient.title ? patient.title + ' ' : ''}${patient.fullName}`.trim(),
      age: calculateAge(patient.dob),
      dob: patient.dob,
      gender: patient.gender,
      bloodGroup: patient.bloodGroup ?? 'Unknown',
    },
    encounter: encounter
      ? {
          id: encounter.id,
          encounterNo: encounter.encounterNo,
          encounterType: encounter.encounterType,
          status: encounter.status,
          primaryConsultant: encounter.doctorUser
            ? {
                id: encounter.doctorUser.id,
                fullName: encounter.doctorUser.name,
                speciality: (encounter.doctorUser.profile as any)?.clinical?.speciality ?? null,
              }
            : null,
          location: locationInfo,
          lengthOfStay,
        }
      : null,
    redBannerAllergies,
    flags,
    diet: {
      dietStatus,
      isNpo,
      npoFrom,
      npoTo,
    },
    payer: {
      type: payer.type || 'cash',
      tpaName: payer.tpaName || null,
      claimNo: payer.claimNo || null,
      approvalLimit: payer.preAuthAmount ? Number(payer.preAuthAmount) : null,
    },
  };
}

/**
 * 2. Summary Tab
 */
export async function getPatientSummary(
  hospitalId: string,
  patientId: string,
  encounterId?: string,
  currentUserId?: string,
) {
  // 1. Active Diagnoses
  const diagnoses = await prisma.diagnosis.findMany({
    where: {
      hospitalId,
      patientId,
      status: 'active',
      ...(encounterId ? { encounterId } : {}),
    },
    orderBy: [{ isPrimary: 'desc' }, { recordedAt: 'desc' }],
    include: { recorder: { select: { id: true, name: true } } },
  });

  // 2. Active Medications
  const medications = await prisma.medicationOrder.findMany({
    where: {
      hospitalId,
      patientId,
      status: { in: ['active', 'signed'] },
      ...(encounterId ? { encounterId } : {}),
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      dose: true,
      doseUnit: true,
      frequencyCode: true,
      route: true,
      timing: true,
      instruction: true,
      orderKind: true,
      startAt: true,
      stopAt: true,
      prescriber: { select: { id: true, name: true } },
    },
  });

  // 3. Latest Vitals with Trends (last 3 observation sets)
  const recentObservations = await prisma.observation.findMany({
    where: {
      hospitalId,
      patientId,
      status: 'valid',
      ...(encounterId ? { encounterId } : {}),
    },
    orderBy: { recordedAt: 'desc' },
    take: 30,
  });

  // Group by setId or timestamp
  const setsMap = new Map<string, any>();
  for (const obs of recentObservations) {
    const key = obs.setId || obs.recordedAt.toISOString();
    if (!setsMap.has(key)) {
      setsMap.set(key, {
        setId: obs.setId,
        recordedAt: obs.recordedAt,
        readings: {},
      });
    }
    const set = setsMap.get(key);
    set.readings[obs.obsType] = {
      valueNum: obs.valueNum !== null ? Number(obs.valueNum) : null,
      valueText: obs.valueText,
      unit: obs.unit,
      abnormal: obs.abnormal,
    };
  }
  const lastSets = Array.from(setsMap.values()).slice(0, 3);

  // 4. Key Diagnostic Results (last 48h)
  const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const keyResults = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      patientId,
      orderType: { in: ['lab', 'radiology', 'procedure'] },
      resultStatus: { in: ['preliminary', 'final', 'amended'] },
      updatedAt: { gte: fortyEightHoursAgo },
      ...(encounterId ? { encounterId } : {}),
    },
    orderBy: { resultReadyAt: 'desc' },
    select: {
      id: true,
      orderNo: true,
      orderType: true,
      serviceCode: true,
      serviceName: true,
      resultStatus: true,
      resultReadyAt: true,
      isCritical: true,
      clinical: true,
      reviewedAt: true,
      reviewedByUser: { select: { id: true, name: true } },
    },
    take: 10,
  });

  // 5. Pending Items Counters
  const [pendingOrdersCount, unsignedNotesCount, consultRepliesCount] = await Promise.all([
    prisma.serviceOrder.count({
      where: {
        hospitalId,
        patientId,
        resultStatus: { in: ['none', 'pending'] },
        status: { notIn: ['cancelled', 'completed'] },
        ...(encounterId ? { encounterId } : {}),
      },
    }),
    prisma.clinicalNote.count({
      where: {
        hospitalId,
        patientId,
        status: { in: ['draft', 'cosign_pending'] },
        ...(encounterId ? { encounterId } : {}),
      },
    }),
    prisma.serviceOrder.count({
      where: {
        hospitalId,
        patientId,
        orderType: 'consult',
        status: 'placed',
        ...(currentUserId ? { consultToUserId: currentUserId } : {}),
        ...(encounterId ? { encounterId } : {}),
      },
    }),
  ]);

  return {
    diagnoses,
    medications,
    vitals: {
      latest: lastSets[0] ?? null,
      history: lastSets,
    },
    keyResults,
    pendingItems: {
      ordersAwaitingResults: pendingOrdersCount,
      unsignedNotes: unsignedNotesCount,
      consultRepliesDue: consultRepliesCount,
    },
  };
}

/**
 * 3. Timeline Tab
 */
export async function getEncounterTimeline(
  hospitalId: string,
  encounterId: string,
  currentUserId: string,
  filters: { types?: string[]; since?: Date; limit?: number },
) {
  // Get doctor's last viewed timestamp for visual "NEW" badging
  const lastViewed = await prisma.lastViewed.findUnique({
    where: { userId_encounterId: { userId: currentUserId, encounterId } },
  });
  const viewedAt = lastViewed?.viewedAt ?? new Date(0);

  const selectedTypes = filters.types && filters.types.length > 0 ? filters.types : null;
  const sinceFilter = filters.since;

  const timelineEvents: Array<{
    id: string;
    type: string;
    title: string;
    subtitle?: string;
    timestamp: Date;
    author?: string;
    status?: string;
    isNew: boolean;
    data: any;
  }> = [];

  // 1. Clinical Notes
  if (!selectedTypes || selectedTypes.includes('notes')) {
    const notes = await prisma.clinicalNote.findMany({
      where: {
        hospitalId,
        encounterId,
        ...(sinceFilter ? { createdAt: { gte: sinceFilter } } : {}),
      },
      include: { author: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: filters.limit ?? 50,
    });
    notes.forEach((n) => {
      timelineEvents.push({
        id: n.id,
        type: 'note',
        title: `Clinical Note (${n.noteType})`,
        subtitle: n.author.name,
        timestamp: n.createdAt,
        author: n.author.name,
        status: n.status,
        isNew: n.createdAt > viewedAt,
        data: { noteType: n.noteType, content: n.content, lateEntry: n.lateEntry },
      });
    });
  }

  // 2. Service Orders & Results
  if (!selectedTypes || selectedTypes.includes('orders') || selectedTypes.includes('results')) {
    const orders = await prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        encounterId,
        ...(sinceFilter ? { createdAt: { gte: sinceFilter } } : {}),
      },
      include: {
        doctor: { select: { id: true, name: true } },
        reviewedByUser: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: filters.limit ?? 50,
    });
    orders.forEach((o) => {
      timelineEvents.push({
        id: o.id,
        type: o.resultStatus !== 'none' ? 'result' : 'order',
        title: `${o.orderType.toUpperCase()}: ${o.serviceName}`,
        subtitle: `Status: ${o.status} | Results: ${o.resultStatus}`,
        timestamp: o.createdAt,
        author: o.doctor?.name,
        status: o.status,
        isNew: o.createdAt > viewedAt,
        data: {
          orderNo: o.orderNo,
          orderType: o.orderType,
          resultStatus: o.resultStatus,
          isCritical: o.isCritical,
          clinicalQuestion: o.clinicalQuestion,
          reviewedBy: o.reviewedByUser?.name ?? null,
        },
      });
    });
  }

  // 3. Observations / Vitals sets
  if (!selectedTypes || selectedTypes.includes('vitals')) {
    const observations = await prisma.observation.findMany({
      where: {
        hospitalId,
        encounterId,
        status: 'valid',
        ...(sinceFilter ? { recordedAt: { gte: sinceFilter } } : {}),
      },
      include: { recorder: { select: { id: true, name: true } } },
      orderBy: { recordedAt: 'desc' },
      take: 50,
    });

    const sets = new Map<string, any>();
    observations.forEach((o) => {
      const key = o.setId || o.recordedAt.toISOString();
      if (!sets.has(key)) {
        sets.set(key, {
          id: key,
          recordedAt: o.recordedAt,
          recorder: o.recorder.name,
          items: [],
          hasAbnormal: false,
        });
      }
      const set = sets.get(key);
      set.items.push(serializeObservation(o));
      if (o.abnormal) set.hasAbnormal = true;
    });

    sets.forEach((set) => {
      timelineEvents.push({
        id: set.id,
        type: 'vital_set',
        title: `Vitals Recorded (${set.items.length} readings)`,
        subtitle: set.recorder,
        timestamp: set.recordedAt,
        author: set.recorder,
        status: set.hasAbnormal ? 'abnormal' : 'normal',
        isNew: set.recordedAt > viewedAt,
        data: { items: set.items },
      });
    });
  }

  // 4. Diagnoses
  if (!selectedTypes || selectedTypes.includes('diagnoses')) {
    const diagnoses = await prisma.diagnosis.findMany({
      where: {
        hospitalId,
        encounterId,
        ...(sinceFilter ? { recordedAt: { gte: sinceFilter } } : {}),
      },
      include: { recorder: { select: { id: true, name: true } } },
      orderBy: { recordedAt: 'desc' },
    });
    diagnoses.forEach((d) => {
      timelineEvents.push({
        id: d.id,
        type: 'diagnosis',
        title: `Diagnosis: ${d.text} (${d.dxType})`,
        subtitle: d.code ? `ICD: ${d.code}` : undefined,
        timestamp: d.recordedAt,
        author: d.recorder.name,
        status: d.status,
        isNew: d.recordedAt > viewedAt,
        data: { code: d.code, dxType: d.dxType, isPrimary: d.isPrimary },
      });
    });
  }

  // Sort reverse-chronological
  timelineEvents.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

  return {
    encounterId,
    lastViewedAt: viewedAt,
    count: timelineEvents.length,
    events: timelineEvents,
  };
}

/**
 * 4. Vitals Tab
 */
export async function getEncounterVitals(
  hospitalId: string,
  encounterId: string,
  from?: Date,
  to?: Date,
) {
  const where: any = { hospitalId, encounterId, status: 'valid' };
  if (from || to) {
    where.recordedAt = {};
    if (from) where.recordedAt.gte = from;
    if (to) where.recordedAt.lte = to;
  }

  const observations = await prisma.observation.findMany({
    where,
    orderBy: { recordedAt: 'asc' },
    include: { recorder: { select: { id: true, name: true } } },
  });

  const setsMap = new Map<string, any>();
  for (const o of observations) {
    const key = o.setId || o.recordedAt.toISOString();
    if (!setsMap.has(key)) {
      setsMap.set(key, {
        setId: o.setId,
        recordedAt: o.recordedAt,
        recordedBy: o.recorder.name,
        readings: {},
        abnormal: false,
      });
    }
    const set = setsMap.get(key);
    set.readings[o.obsType] = {
      id: String(o.id),
      valueNum: o.valueNum !== null ? Number(o.valueNum) : null,
      valueText: o.valueText,
      unit: o.unit,
      abnormal: o.abnormal,
    };
    if (o.abnormal) set.abnormal = true;
  }

  return {
    encounterId,
    sets: Array.from(setsMap.values()).reverse(), // newest first
  };
}

/**
 * 5. Intake / Output Tab
 */
export async function getIntakeOutput(
  hospitalId: string,
  encounterId: string,
  targetDate?: Date,
) {
  const startOfDay = targetDate ? new Date(targetDate) : new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay);
  endOfDay.setHours(23, 59, 59, 999);

  const ioObservations = await prisma.observation.findMany({
    where: {
      hospitalId,
      encounterId,
      obsType: { in: ['intake', 'output'] },
      status: 'valid',
      recordedAt: { gte: startOfDay, lte: endOfDay },
    },
    orderBy: { recordedAt: 'asc' },
  });

  let totalIntake = 0;
  let totalOutput = 0;

  const morningShift = { intake: 0, output: 0 }; // 08:00 - 14:00
  const eveningShift = { intake: 0, output: 0 }; // 14:00 - 20:00
  const nightShift = { intake: 0, output: 0 };   // 20:00 - 08:00

  const entries: any[] = [];

  ioObservations.forEach((obs) => {
    const val = obs.valueNum !== null ? Number(obs.valueNum) : 0;
    const hour = obs.recordedAt.getHours();

    if (obs.obsType === 'intake') {
      totalIntake += val;
      if (hour >= 8 && hour < 14) morningShift.intake += val;
      else if (hour >= 14 && hour < 20) eveningShift.intake += val;
      else nightShift.intake += val;
    } else {
      totalOutput += val;
      if (hour >= 8 && hour < 14) morningShift.output += val;
      else if (hour >= 14 && hour < 20) eveningShift.output += val;
      else nightShift.output += val;
    }

    entries.push({
      id: String(obs.id),
      obsType: obs.obsType,
      valueNum: val,
      unit: obs.unit || 'mL',
      notes: obs.valueText,
      recordedAt: obs.recordedAt,
    });
  });

  return {
    encounterId,
    date: startOfDay.toISOString().slice(0, 10),
    balance24h: totalIntake - totalOutput,
    totalIntake,
    totalOutput,
    shifts: {
      morning: { ...morningShift, balance: morningShift.intake - morningShift.output },
      evening: { ...eveningShift, balance: eveningShift.intake - eveningShift.output },
      night: { ...nightShift, balance: nightShift.intake - nightShift.output },
    },
    entries,
  };
}

/**
 * 6. Documents & Scans
 */
export async function getEncounterDocuments(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    select: {
      id: true,
      patientId: true,
      patient: { select: { documents: true } },
    },
  });

  if (!encounter) {
    throw new Error('ENCOUNTER_NOT_FOUND');
  }

  // Documents attached in patient.documents or files
  const patientDocs = Array.isArray(encounter.patient.documents) ? (encounter.patient.documents as any[]) : [];
  const encounterDocs = patientDocs.filter((d) => !d.encounterId || d.encounterId === encounterId);

  return {
    encounterId,
    documents: encounterDocs,
  };
}

export async function addEncounterDocument(
  hospitalId: string,
  encounterId: string,
  userId: string,
  data: { title: string; category: string; fileUrl: string; fileId?: string; notes?: string },
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    select: {
      id: true,
      patientId: true,
      patient: { select: { documents: true } },
    },
  });

  if (!encounter) {
    throw new Error('ENCOUNTER_NOT_FOUND');
  }

  const currentDocs = Array.isArray(encounter.patient.documents) ? [...(encounter.patient.documents as any[])] : [];
  const newDoc = {
    id: data.fileId || `doc_${Date.now()}`,
    encounterId,
    title: data.title,
    category: data.category,
    fileUrl: data.fileUrl,
    notes: data.notes ?? null,
    uploadedBy: userId,
    uploadedAt: new Date().toISOString(),
  };

  currentDocs.push(newDoc);

  await prisma.patient.update({
    where: { id: encounter.patientId },
    data: { documents: currentDocs as any },
  });

  return newDoc;
}
