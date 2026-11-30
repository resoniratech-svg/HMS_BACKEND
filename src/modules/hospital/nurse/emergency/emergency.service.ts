import { randomUUID } from 'crypto';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { verifyAndConsumeSecondPersonToken } from '../common/secondPersonToken';
import { alertOnAbnormalVitals } from '../common/vitalsAlerts';
import { getNextSequenceNumber } from '../../common/numbering';
import { createEscalatingAlert, resolveEscalationRecipient } from '../../clinical/escalation/escalation.service';
import { createNotification } from '../../notifications/notifications.service';
import {
  EmergencyTriageInput,
  CodeBlueEventInput,
  CrashCartInspectionInput,
} from './emergency.schemas';

// Helper error generator
function createError(message: string, status: number, code?: string) {
  return Object.assign(new Error(message), { status, code: code || 'BAD_REQUEST' });
}

/**
 * Triage rank weighting for live board sorting:
 * 0: Untriaged (immediate nurse attention required)
 * 1: Red (Immediate / Resuscitation)
 * 2: Orange (Very urgent)
 * 3: Yellow (Urgent)
 * 4: Green (Standard)
 * 5: Blue (Non-urgent)
 * 6: Black (Expectant / Deceased)
 */
function getTriageRank(level?: string | null): number {
  switch (level?.toLowerCase()) {
    case 'red':
      return 1;
    case 'orange':
      return 2;
    case 'yellow':
      return 3;
    case 'green':
      return 4;
    case 'blue':
      return 5;
    case 'black':
      return 6;
    default:
      return 0; // untriaged
  }
}

/**
 * Live Emergency Room Board
 * Returns active emergency encounters sorted by clinical acuity and wait time.
 */
export async function getEmergencyBoard(hospitalId: string, branchId?: string) {
  const whereClause: any = {
    hospitalId,
    encounterType: 'emergency',
    status: { in: ['open', 'admitted', 'in_consultation'] },
  };

  if (branchId) {
    whereClause.branchId = branchId;
  }

  const encounters = await prisma.encounter.findMany({
    where: whereClause,
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          mobile: true,
          bloodGroup: true,
        },
      },
      currentBed: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },
      doctorUser: {
        select: {
          id: true,
          name: true,
          role: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  const now = Date.now();

  // Enhance encounters with calculated wait times and latest vitals
  const enhancedList = await Promise.all(
    encounters.map(async (enc) => {
      const arrival = enc.arrivedAt || enc.createdAt;
      const waitTimeMinutes = Math.max(0, Math.floor((now - new Date(arrival).getTime()) / 60000));

      // Latest triage note if exists
      const latestTriageNote = await prisma.clinicalNote.findFirst({
        where: {
          hospitalId,
          encounterId: enc.id,
          noteType: 'triage',
        },
        orderBy: { createdAt: 'desc' },
      });

      // Latest vital observations
      const latestObs = await prisma.observation.findMany({
        where: {
          hospitalId,
          encounterId: enc.id,
          obsType: { in: ['pulse', 'bp_sys', 'bp_dia', 'spo2', 'temp', 'rr', 'gcs'] },
        },
        orderBy: { recordedAt: 'desc' },
        take: 10,
      });

      const vitalsMap: Record<string, any> = {};
      for (const obs of latestObs) {
        if (!vitalsMap[obs.obsType]) {
          vitalsMap[obs.obsType] = {
            value: obs.valueNum !== null ? Number(obs.valueNum) : obs.valueText,
            unit: obs.unit,
            observedAt: obs.recordedAt,
          };
        }
      }

      return {
        encounterId: enc.id,
        encounterNo: enc.encounterNo,
        patient: enc.patient,
        currentBed: enc.currentBed,
        doctor: enc.doctorUser,
        triageLevel: enc.triageLevel,
        triageRank: getTriageRank(enc.triageLevel),
        priority: enc.priority,
        queueStatus: enc.queueStatus,
        status: enc.status,
        mlc: enc.mlc,
        mlcNo: enc.mlcNo,
        arrivedAt: enc.arrivedAt,
        waitTimeMinutes,
        chiefComplaint: (latestTriageNote?.content as any)?.chiefComplaint || null,
        vitals: vitalsMap,
      };
    }),
  );

  // Sort: Triage Rank (0 first for untriaged, then 1-6), then wait time descending
  enhancedList.sort((a, b) => {
    if (a.triageRank !== b.triageRank) {
      return a.triageRank - b.triageRank;
    }
    return b.waitTimeMinutes - a.waitTimeMinutes;
  });

  return enhancedList;
}

/**
 * Record Emergency Triage Assessment (Module 15). Saves the triage note and vitals (abnormal values alert),
 * sets the category, and registers an MLC: the MLC number comes from the hospital counter, an existing MLC is
 * never cleared by a later triage, and a new MLC alerts the manager on duty.
 */
export async function recordTriageAssessment(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: EmergencyTriageInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });
  if (!encounter) throw createError('Encounter not found', 404, 'NOT_FOUND');
  if (['closed', 'cancelled', 'discharged', 'expired', 'merged'].includes(encounter.status)) {
    throw createError(`Encounter is ${encounter.status}`, 409, 'ENCOUNTER_CLOSED');
  }

  const now = new Date();
  const downtime = input.downtimeEntry ?? false;
  const newMlc = input.mlc === true && !encounter.mlc;
  const mlc = encounter.mlc || input.mlc === true;
  const mlcNumber = encounter.mlcNo ?? (mlc ? await getNextSequenceNumber(hospitalId, 'mlc') : null);

  // Temperatures above 45 are taken as °F and stored in °C like every other chart
  const tempC = input.vitals?.temp === undefined ? undefined : input.vitals.temp > 45 ? Number((((input.vitals.temp - 32) * 5) / 9).toFixed(1)) : input.vitals.temp;
  const readings: Array<{ obsType: string; valueNum: number; unit: string }> = [];
  const push = (obsType: string, v: number | undefined, unit: string) => v !== undefined && readings.push({ obsType, valueNum: v, unit });
  push('temp', tempC, '°C');
  push('pulse', input.vitals?.pulse, 'bpm');
  push('bp_sys', input.vitals?.bpSys, 'mmHg');
  push('bp_dia', input.vitals?.bpDia, 'mmHg');
  push('rr', input.vitals?.rr, '/min');
  push('spo2', input.vitals?.spo2, '%');
  push('gcs', input.gcs, '/15');
  push('pain', input.painScore, '/10');

  const isStat = input.category === 'red' || input.category === 'orange';
  const assignedPriority = isStat ? 'stat' : input.category === 'yellow' ? 'urgent' : 'routine';

  const { note, updatedEncounter } = await prisma.$transaction(async (tx) => {
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'triage',
        freeText: `Emergency Triage: Category ${input.category.toUpperCase()}`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          category: input.category,
          chiefComplaint: input.chiefComplaint,
          mechanismOfInjury: input.mechanismOfInjury ?? null,
          painScore: input.painScore ?? null,
          avpu: input.avpu ?? null,
          gcs: input.gcs ?? null,
          mobility: input.mobility ?? null,
          pregnancy: input.pregnancy ?? false,
          gestationWeeks: input.gestationWeeks ?? null,
          mlc,
          mlcNo: mlcNumber,
          mlcDetails: input.mlcDetails ?? null,
          vitalsSummary: input.vitals ? { ...input.vitals, temp: tempC } : null,
        },
        downtimeEntry: downtime,
        status: 'signed',
        signedAt: now,
      },
    });

    if (readings.length > 0) {
      await tx.observation.createMany({
        data: readings.map((r) => ({
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          obsType: r.obsType,
          valueNum: r.valueNum,
          unit: r.unit,
          note: 'Triage',
          recordedAt: now,
          recordedBy: nurseUserId,
          recordedRole: userRole,
          downtimeEntry: downtime,
        })),
      });
    }

    const updatedEncounter = await tx.encounter.update({
      where: { id: encounter.id },
      data: {
        triageLevel: input.category,
        priority: assignedPriority,
        // a patient already with the doctor keeps their place in the flow
        ...([null, 'booked', 'arrived', 'waiting', 'vitals_done'].includes(encounter.queueStatus as any) ? { queueStatus: 'waiting' } : {}),
        mlc,
        mlcNo: mlcNumber,
      },
    });
    return { note, updatedEncounter };
  });

  const alerts: string[] = [];
  if (isStat && !downtime) {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: 'emergency_red_triage',
      level: input.category === 'red' ? 3 : 2,
      message: `TRIAGE ${input.category.toUpperCase()}: immediate attention for ${encounter.patient.fullName}. Complaint: ${input.chiefComplaint}.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      sourceType: 'triage',
      sourceId: note.id,
    });
    alerts.push(alert.id);
  }
  if (newMlc) {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: 'mlc_case_registered',
      level: 2,
      message: `MLC ${mlcNumber} registered for ${encounter.patient.fullName}. Police intimation and MLC documentation pending.`,
      window: 'nurse_to_doctor',
      startRole: 'manager_on_duty',
      alsoNotify: ['duty_doctor'],
      sourceType: 'triage',
      sourceId: note.id,
    });
    alerts.push(alert.id);
  }
  const vitalsAlert = await alertOnAbnormalVitals(hospitalId, encounter.id, readings.filter((r) => r.obsType !== 'pain'), {
    source: 'triage',
    sourceId: note.id,
    downtimeEntry: downtime,
  });
  if (vitalsAlert.alertId) alerts.push(vitalsAlert.alertId);

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.triage_assessment_recorded',
    entityId: encounter.id,
    oldValues: { triageLevel: encounter.triageLevel, mlc: encounter.mlc, mlcNo: encounter.mlcNo },
    newValues: { category: input.category, chiefComplaint: input.chiefComplaint, mlc, mlcNo: mlcNumber, abnormal: vitalsAlert.abnormal },
  });

  return { success: true, triageNoteId: note.id, encounter: updatedEncounter, alertIds: alerts, abnormal: vitalsAlert.abnormal };
}

// Drugs a resuscitation record may contain (hospital_settings 'clinical'.resuscitation_drugs overrides)
const DEFAULT_RESUSCITATION_DRUGS = [
  'adrenaline', 'epinephrine', 'amiodarone', 'atropine', 'lidocaine', 'lignocaine', 'sodium bicarbonate',
  'calcium gluconate', 'calcium chloride', 'magnesium sulphate', 'magnesium sulfate', 'adenosine', 'naloxone',
  'dextrose', 'vasopressin', 'noradrenaline', 'dopamine', 'normal saline', 'ringer lactate',
];

async function resuscitationDrugs(hospitalId: string): Promise<string[]> {
  const row = await prisma.hospitalSetting.findUnique({ where: { hospitalId_section: { hospitalId, section: 'clinical' } } });
  const list = ((row?.value ?? {}) as any).resuscitation_drugs;
  return Array.isArray(list) && list.length ? list.map((d: unknown) => String(d).toLowerCase()) : DEFAULT_RESUSCITATION_DRUGS;
}

/**
 * Resuscitation & Code Blue Event Logging (Module 16). The first record of an event alerts the duty doctor,
 * the manager on duty, the treating doctor and the rostered code team at once. Every person named must be an
 * active user of this hospital and every drug a resuscitation drug; adrenaline is timed every 3-5 minutes.
 */
export async function recordCodeBlueEvent(
  hospitalId: string,
  encounterId: string,
  nurseUserId: string,
  userRole: string,
  input: CodeBlueEventInput,
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: { patient: true },
  });
  if (!encounter) throw createError('Encounter not found', 404, 'NOT_FOUND');

  const now = new Date();
  const eventTime = input.eventAt ? new Date(input.eventAt) : now;
  if (eventTime.getTime() > now.getTime() + 5 * 60000) throw createError('Event time cannot be in the future', 400, 'VALIDATION_ERROR');

  // People named on the record must be real staff of this hospital
  const meds = input.medications ?? [];
  const peopleIds = [input.teamLeaderId, input.airwayNurseId, input.compressorId, ...meds.map((m) => m.givenBy)].filter(Boolean) as string[];
  if (peopleIds.length) {
    const found = await prisma.user.findMany({ where: { id: { in: [...new Set(peopleIds)] }, hospitalId, status: 'active' }, select: { id: true } });
    const known = new Set(found.map((u) => u.id));
    const unknown = [...new Set(peopleIds)].filter((id) => !known.has(id));
    if (unknown.length) throw createError('Team members and drug givers must be active staff of this hospital', 400, 'VALIDATION_ERROR');
  }

  const allowed = await resuscitationDrugs(hospitalId);
  for (const med of meds) {
    const drug = med.drug.trim().toLowerCase();
    if (!allowed.some((a) => drug.includes(a))) {
      throw createError(`${med.drug} is not on the resuscitation drug list`, 400, 'VALIDATION_ERROR');
    }
    const at = new Date(med.givenAt);
    if (Number.isNaN(at.getTime())) throw createError(`Invalid time for ${med.drug}`, 400, 'VALIDATION_ERROR');
    if (at.getTime() > now.getTime() + 5 * 60000) throw createError(`${med.drug} time cannot be in the future`, 400, 'VALIDATION_ERROR');
    if (at.getTime() < eventTime.getTime() - 60000) throw createError(`${med.drug} was given before the event started`, 400, 'VALIDATION_ERROR');
  }

  let lastAdrenalineTime: Date | null = null;
  const adrenalineAlerts: string[] = [];
  const sortedMeds = [...meds].sort((a, b) => new Date(a.givenAt).getTime() - new Date(b.givenAt).getTime());
  for (const med of sortedMeds) {
    if (/adrenaline|epinephrine/i.test(med.drug) && !/nor/i.test(med.drug)) {
      const medTime = new Date(med.givenAt);
      if (lastAdrenalineTime) {
        const diffMinutes = (medTime.getTime() - lastAdrenalineTime.getTime()) / 60000;
        if (diffMinutes < 3) {
          adrenalineAlerts.push(
            `Adrenaline dose at ${medTime.toISOString()} given ${diffMinutes.toFixed(1)} mins after previous dose (Guideline: Q3-5 mins).`,
          );
        }
      }
      lastAdrenalineTime = medTime;
    }
  }
  const nextAdrenalineDueAt = lastAdrenalineTime && input.outcome === 'ongoing' ? new Date(lastAdrenalineTime.getTime() + 3 * 60000) : null;

  // A record within the last two hours that is still ongoing is the same event
  const previous = await prisma.clinicalNote.findFirst({
    where: { hospitalId, encounterId: encounter.id, noteType: 'nursing_note', writtenAt: { gte: new Date(now.getTime() - 2 * 3600000) } },
    orderBy: { writtenAt: 'desc' },
  });
  const continuing = (previous?.content as any)?.subType === 'code_blue_resuscitation' && (previous?.content as any)?.outcome === 'ongoing';

  const resuscitationNote = await prisma.$transaction(async (tx) => {
    const note = await tx.clinicalNote.create({
      data: {
        hospitalId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        noteType: 'nursing_note',
        freeText: `Code Blue Resuscitation Record (${input.initialRhythm})`,
        authorId: nurseUserId,
        authorRole: userRole,
        content: {
          subType: 'code_blue_resuscitation',
          eventAt: eventTime.toISOString(),
          continuesNoteId: continuing ? previous!.id : null,
          teamLeaderId: input.teamLeaderId ?? null,
          airwayNurseId: input.airwayNurseId ?? null,
          compressorId: input.compressorId ?? null,
          initialRhythm: input.initialRhythm,
          cprCycles: input.cprCycles ?? [],
          defibrillations: input.defibrillations ?? [],
          medications: meds.map((m) => ({ ...m, givenBy: m.givenBy ?? nurseUserId })),
          airway: input.airway ?? null,
          outcome: input.outcome,
          outcomeAt: input.outcomeAt ?? now.toISOString(),
          notes: input.notes ?? null,
          adrenalineTimer: {
            lastGivenAt: lastAdrenalineTime?.toISOString() ?? null,
            nextDueAt: nextAdrenalineDueAt?.toISOString() ?? null,
            intervalWarnings: adrenalineAlerts,
          },
        },
        status: 'signed',
        signedAt: now,
      },
    });

    for (const med of meds) {
      await tx.medicationAdministration.create({
        data: {
          hospitalId,
          patientId: encounter.patientId,
          encounterId: encounter.id,
          kind: 'stat',
          status: 'given',
          givenAt: new Date(med.givenAt),
          givenBy: med.givenBy || nurseUserId,
          doseGiven: med.dose,
          route: med.route,
          reason: `Resuscitation STAT dose: ${med.drug}`,
        },
      });
    }
    return note;
  });

  const alertIds: string[] = [];
  if (!continuing) {
    const message = `CODE BLUE for ${encounter.patient.fullName} (${encounter.encounterNo}), rhythm ${input.initialRhythm}. Code team respond now.`;
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: 'code_blue',
      level: 3,
      message,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['manager_on_duty', 'treating_doctor', 'charge_nurse'],
      sourceType: 'code_blue',
      sourceId: resuscitationNote.id,
    });
    alertIds.push(alert.id);
    // Rostered code team members on duty now
    const team = await prisma.dutyRoster.findMany({
      where: { hospitalId, roleGroup: 'code_team', status: 'published', absent: false, startsAt: { lte: now }, endsAt: { gte: now } },
      select: { userId: true },
    });
    for (const member of new Set(team.map((t) => t.userId).filter((u): u is string => Boolean(u)))) {
      await createNotification(hospitalId, member, {
        type: 'ALERT_CODE_BLUE',
        title: 'CODE BLUE',
        body: message,
        data: { encounterId: encounter.id, alertId: alert.id },
      }).catch(() => {});
    }
  }

  if (input.outcome === 'declared_dead') {
    // Death is declared by the doctor (doctor death transaction closes the encounter); the nurse records
    // the code-blue outcome and asks the treating doctor to complete the death record
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: 'death_declaration_pending',
      level: 3,
      message: `Code blue ended without ROSC for ${encounter.patient?.fullName ?? 'patient'}. Doctor to record death.`,
      window: 'nurse_to_doctor',
      startRole: 'primary_consultant',
      alsoNotify: ['treating_doctor', 'manager_on_duty'],
      sourceType: 'encounter',
      sourceId: encounter.id,
    });
    alertIds.push(alert.id);
  } else if (input.outcome === 'ROSC_achieved') {
    const alert = await createEscalatingAlert(hospitalId, {
      encounterId: encounter.id,
      alertType: 'code_blue_rosc',
      level: 2,
      message: `ROSC achieved for ${encounter.patient.fullName} following code blue resuscitation. ICU transfer to be arranged.`,
      window: 'nurse_to_doctor',
      startRole: 'duty_doctor',
      alsoNotify: ['treating_doctor'],
      sourceType: 'code_blue',
      sourceId: resuscitationNote.id,
    });
    alertIds.push(alert.id);
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.code_blue_event_recorded',
    entityId: encounter.id,
    newValues: {
      initialRhythm: input.initialRhythm,
      cyclesCount: input.cprCycles?.length ?? 0,
      shocksCount: input.defibrillations?.length ?? 0,
      drugs: meds.map((m) => m.drug),
      outcome: input.outcome,
      continuing,
    },
  });

  return {
    success: true,
    resuscitationNoteId: resuscitationNote.id,
    outcome: input.outcome,
    alertIds,
    adrenalineTimer: { lastGivenAt: lastAdrenalineTime, nextDueAt: nextAdrenalineDueAt, intervalWarnings: adrenalineAlerts },
  };
}

/**
 * Retrieve Code Blue Resuscitation Timeline & Timers
 */
export async function getCodeBlueEvent(hospitalId: string, encounterId: string) {
  const note = await prisma.clinicalNote.findFirst({
    where: {
      hospitalId,
      encounterId,
      noteType: 'nursing_note',
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!note || (note.content as any)?.subType !== 'code_blue_resuscitation') {
    return null;
  }

  const statMeds = await prisma.medicationAdministration.findMany({
    where: {
      hospitalId,
      encounterId,
      kind: 'stat',
    },
    orderBy: { givenAt: 'desc' },
  });

  return {
    resuscitationNote: note,
    recordedStatAdministrations: statMeds,
  };
}

/**
 * Daily Crash Cart Inspection & Tamper-Evident Seal Verification
 * Enforces second-person confirmation token if narcotics verified or seal replaced/broken.
 */
export async function recordCrashCartInspection(
  hospitalId: string,
  nurseUserId: string,
  userRole: string,
  input: CrashCartInspectionInput,
) {
  // If narcotics are verified or tamper seal is broken/replaced, require second nurse witness token
  let secondNurseId: string | null = null;
  if (input.narcoticsVerified || !input.sealIntact) {
    if (!input.secondNurseConfirmationToken) {
      throw createError(
        'Dual-nurse verification token is required when verifying narcotics or replaced/broken crash cart seals',
        400,
        'SECOND_NURSE_TOKEN_REQUIRED',
      );
    }
    const tokenResult = verifyAndConsumeSecondPersonToken(
      input.secondNurseConfirmationToken,
      hospitalId,
      nurseUserId,
    );
    secondNurseId = tokenResult.secondUserId;
  }

  // Calculate audit score percentage
  let score = 0;
  if (input.defibrillatorStatus === 'pass') score += 40;
  if (input.oxygenCylinderPsi >= 1000) score += 20;
  if (input.suctionWorking) score += 20;
  if (input.airwayBoxChecked) score += 10;
  if (input.emergencyDrugsChecked) score += 10;

  // Determine compliance result
  let result: 'passed' | 'passed_with_observations' | 'failed' = 'passed';
  if (input.defibrillatorStatus === 'fail') {
    result = 'failed';
  } else if (input.oxygenCylinderPsi < 1000 || !input.suctionWorking || input.defibrillatorStatus === 'servicing_required') {
    result = 'passed_with_observations';
  }

  const now = new Date();
  const nextDueDate = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24 hours daily cycle

  const recordNo = await getNextSequenceNumber(hospitalId, 'inspection');

  const inspectionRecord = await prisma.$transaction(async (tx) => {
    const record = await tx.complianceRecord.create({
      data: {
        hospitalId,
        recordType: 'inspection',
        recordNo,
        category: 'internal',
        area: input.area,
        title: `Daily Crash Cart Inspection: ${input.cartIdentifier} (${input.area})`,
        checklistCode: 'CRASH_CART_DAILY',
        checklistAnswers: {
          cartIdentifier: input.cartIdentifier,
          tamperTagNo: input.tamperTagNo,
          previousTagNo: input.previousTagNo ?? null,
          sealIntact: input.sealIntact,
          defibrillatorStatus: input.defibrillatorStatus,
          defibrillatorBatteryPercent: input.defibrillatorBatteryPercent ?? null,
          oxygenCylinderPsi: input.oxygenCylinderPsi,
          suctionWorking: input.suctionWorking,
          airwayBoxChecked: input.airwayBoxChecked,
          emergencyDrugsChecked: input.emergencyDrugsChecked,
          earliestDrugExpiry: input.earliestDrugExpiry ?? null,
          narcoticsVerified: input.narcoticsVerified,
          witnessNurseId: secondNurseId,
          checklistNotes: input.checklistNotes ?? null,
        },
        scorePercent: score,
        result,
        status: 'closed',
        eventDate: now,
        nextDueDate,
        createdBy: nurseUserId,
      },
    });

    return record;
  });

  // A failed cart is not ready for a code blue: the manager on duty (else the superintendent) is alerted
  let alertId: string | null = null;
  if (result === 'failed' || !input.sealIntact) {
    const recipient =
      (await resolveEscalationRecipient(hospitalId, 'manager_on_duty', null)) ??
      (await resolveEscalationRecipient(hospitalId, 'nursing_superintendent', null));
    const message = `CRASH CART ${result === 'failed' ? 'FAILED INSPECTION' : 'SEAL BROKEN'}: ${input.cartIdentifier} in ${input.area}. Defibrillator: ${input.defibrillatorStatus}. Immediate check required.`;
    const alert = await prisma.alert.create({
      data: {
        hospitalId,
        alertType: 'crash_cart_deficiency',
        level: 2,
        message,
        sourceType: 'compliance_record',
        sourceId: inspectionRecord.id,
        toUserId: recipient,
        toRoleCode: 'manager_on_duty',
        ackDueAt: new Date(Date.now() + 15 * 60000),
        status: 'open',
      },
    });
    alertId = alert.id;
    if (recipient) {
      await createNotification(hospitalId, recipient, { type: 'ALERT_CRASH_CART_DEFICIENCY', title: 'Crash cart not ready', body: message, data: { recordId: inspectionRecord.id } }).catch(() => {});
    }
  }

  await audit({
    hospitalId,
    userId: nurseUserId,
    module: 'nurse',
    action: 'nurse.crash_cart_inspected',
    entityId: inspectionRecord.id,
    newValues: {
      cartIdentifier: input.cartIdentifier,
      tamperTagNo: input.tamperTagNo,
      score,
      result,
      witnessNurseId: secondNurseId,
    },
  });

  return {
    success: true,
    inspection: inspectionRecord,
    witnessNurseId: secondNurseId,
    alertId,
  };
}

/**
 * List historical Crash Cart inspections for an area or hospital
 */
export async function getCrashCartInspections(hospitalId: string, area?: string, limit = 20) {
  const where: any = {
    hospitalId,
    checklistCode: 'CRASH_CART_DAILY',
  };

  if (area) {
    where.area = area;
  }

  return prisma.complianceRecord.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}
