import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getStudyById } from '../scheduling/scheduling.service';
import { getProcedureByCode } from '../equipment/equipment.service';
import { verifyRadiologyPatientIdentity } from '../common/radiologyAccess';

/**
 * Checks in a patient for an imaging study (PART E Module 4).
 * Enforces two-point identity verification and records weight and preparation adherence.
 */
export async function checkInPatient(
  hospitalId: string,
  userId: string,
  studyId: string,
  input: {
    identityMethod: 'scan' | 'manual';
    scannedValue?: string;
    confirmedFields?: any;
    weight_kg?: number;
    preparation_followed?: boolean;
    old_films_received?: boolean;
  },
) {
  const study = await getStudyById(hospitalId, studyId);

  // Validate identity verification
  const idMethod = input.identityMethod || (input as any).identity_method || 'manual';
  const scannedVal = input.scannedValue || (input as any).scanned_value;

  await verifyRadiologyPatientIdentity(
    hospitalId,
    userId,
    study.id,
    study.patient,
    {
      identityMethod: idMethod,
      scannedValue: scannedVal,
      confirmedFields: input.confirmedFields,
    },
  );

  const now = new Date();
  const prep = (study.preparation as any) || {};

  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.imagingStudy.update({
      where: { id: study.id },
      data: {
        checkedInAt: now,
        checkedInBy: userId,
        identityMethod: idMethod,
        weightKg: input.weight_kg ?? study.weightKg,
        preparation: {
          ...prep,
          preparation_followed: input.preparation_followed ?? true,
          old_films_received: input.old_films_received ?? false,
        },
        status: study.status === 'on_hold' ? 'on_hold' : 'checked_in',
      },
    });

    await tx.serviceOrder.updateMany({
      where: { id: { in: study.orderIds } },
      data: {
        radStatus: study.status === 'on_hold' ? 'on_hold' : 'checked_in',
      },
    });

    return s;
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.study.checked_in',
    module: 'radiology',
    entityId: study.id,
    newValues: {
      accessionNo: study.accessionNo,
      identityMethod: input.identityMethod,
      weightKg: input.weight_kg,
    },
  });

  return updated;
}

/**
 * Compiles the pre-scan safety checklist for the study (PART E Module 4).
 * Gathers automated clinical inputs (creatinine/eGFR from lab_results, allergies, pregnancy risk).
 */
export async function getSafetyChecklist(hospitalId: string, studyId: string) {
  const study = await getStudyById(hospitalId, studyId);

  // 1. Fetch procedure configuration
  let procData: any = {};
  try {
    const p = await getProcedureByCode(hospitalId, study.procedureCode);
    procData = p.data || {};
  } catch {
    procData = {
      modality: study.modality,
      contrast_default: 'none',
      ionising: ['xray', 'ct', 'mammography', 'fluoroscopy', 'dexa'].includes(study.modality.toLowerCase()),
    };
  }

  // 2. Fetch radiology hospital settings
  let radConfig: any = {};
  try {
    const radSetting = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'radiology' } },
    });
    if (radSetting?.value) {
      radConfig = radSetting.value as any;
    } else {
      const h = await prisma.hospital.findUnique({ where: { id: hospitalId }, select: { settings: true } });
      radConfig = (h?.settings as any)?.radiology || {};
    }
  } catch {
    radConfig = {};
  }
  const egfrThreshold = Number(radConfig.egfr_threshold ?? 30.0);
  const lookbackDays = Number(radConfig.egfr_lookback_days ?? 30);
  const minPregAge = Number(radConfig.pregnancy_check_min_age ?? 12);
  const maxPregAge = Number(radConfig.pregnancy_check_max_age ?? 55);

  // 3. Kidney function lookup (Rule 4)
  const lookbackDate = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000);
  const latestKidney = await prisma.labResult.findFirst({
    where: {
      patientId: study.patientId,
      parameterCode: { in: ['CREAT', 'EGFR', 'CREATININE', 'SERUM_CREATININE'] },
      status: 'approved',
    },
    orderBy: [{ enteredAt: 'desc' }],
  });

  let kidneySummary: any = {
    test_found: false,
    parameter: null,
    value: null,
    unit: null,
    date: null,
    is_stale: false,
    below_threshold: false,
    threshold: egfrThreshold,
  };

  if (latestKidney) {
    const val = Number(latestKidney.valueNum);
    const resultDate = latestKidney.enteredAt;
    const isStale = resultDate < lookbackDate;
    const isBelow = latestKidney.parameterCode.toUpperCase().includes('EGFR')
      ? val < egfrThreshold
      : false;

    kidneySummary = {
      test_found: true,
      parameter: latestKidney.parameterName,
      value: val,
      unit: latestKidney.unit,
      date: resultDate,
      is_stale: isStale,
      below_threshold: isBelow,
      threshold: egfrThreshold,
    };
  }

  // 4. Pregnancy check gate (Rule 6)
  let ageYears = 30;
  if (study.patient.dob) {
    ageYears = Math.floor((Date.now() - new Date(study.patient.dob).getTime()) / (365.25 * 24 * 60 * 60 * 1000));
  }
  const isFemale = study.patient.gender?.toLowerCase() === 'female';
  const isInChildBearingRange = isFemale && ageYears >= minPregAge && ageYears <= maxPregAge;
  const isIonising = Boolean(procData.ionising);
  const pregnancyCheckRequired = isIonising && isInChildBearingRange;

  // 5. Active patient allergies
  const allergies = await prisma.allergy.findMany({
    where: { patientId: study.patientId, status: 'active' },
    select: { substance: true, reaction: true, severity: true },
  });

  const contrastAllergy = allergies.some((a) => {
    const s = (a.substance || '').toLowerCase();
    return s.includes('contrast') || s.includes('iodine') || s.includes('gadolinium');
  });

  return {
    studyId: study.id,
    accessionNo: study.accessionNo,
    modality: study.modality,
    procedureName: study.procedureName,
    contrastDefault: procData.contrast_default || 'none',
    ionising: isIonising,
    safety: study.safety,
    screeningQuestions: {
      kidneyCheck: {
        required: procData.contrast_default === 'required' || procData.contrast_default === 'optional',
        data: kidneySummary,
      },
      pregnancyCheck: {
        required: pregnancyCheckRequired,
        patientAge: ageYears,
        patientGender: study.patient.gender,
      },
      mriCheck: {
        required: study.modality.toLowerCase() === 'mri',
        implantQuestions: [
          'Cardiac Pacemaker or Implantable Cardioverter Defibrillator (ICD)?',
          'Aneurysm clip in the brain?',
          'Cochlear implant or neurostimulator?',
          'Metallic foreign body or shrapnel in eyes/body?',
          'Severe claustrophobia?',
        ],
      },
      allergyCheck: {
        knownAllergies: allergies,
        contrastAllergyDetected: contrastAllergy,
      },
      sedationCheck: {
        fastingRequired: Boolean(procData.fasting_hours),
        fastingHours: procData.fasting_hours || 0,
      },
    },
  };
}

/**
 * Submits safety screening answers and calculates clearance or hold (Rule 4, 5, 6).
 */
export async function submitSafetyScreening(
  hospitalId: string,
  userId: string,
  studyId: string,
  input: {
    checklist_code?: string;
    answers?: Record<string, any>;
    pregnancy?: any;
    kidney?: any;
    mri?: any;
    sedation?: any;
  },
) {
  const study = await getStudyById(hospitalId, studyId);

  // Determine safety result
  let result: 'cleared' | 'on_hold' = 'cleared';
  let holdReason: string | null = null;

  // 1. Kidney check evaluation for contrast studies
  const kidneyBelow = input.kidney?.below_threshold || (typeof input.kidney?.value === 'number' && input.kidney.value < 30);
  if (kidneyBelow) {
    result = 'on_hold';
    holdReason = `Low eGFR / impaired kidney function (${input.kidney?.value ?? '<30'} ${input.kidney?.unit ?? 'mL/min/1.73m2'}); requires radiologist clearance or hydration protocol.`;
  }

  // 2. MRI non-safe implant evaluation
  if (input.mri?.device_found && !input.mri.mri_safe) {
    result = 'on_hold';
    holdReason = `Implanted device detected (${input.mri.device_details || 'Device'}); MRI-safety clearance required before scanning.`;
  }

  // 3. Pregnancy check for ionising study
  if (input.pregnancy?.status === 'pregnant' || input.pregnancy?.status === 'possible') {
    result = 'on_hold';
    holdReason = 'Patient is pregnant or possibly pregnant undergoing ionising procedure; requires radiologist shielding decision or alternative imaging.';
  }

  const safetyData = {
    checklist_code: input.checklist_code || 'STANDARD_SAFETY_V1',
    answers: input.answers || {},
    pregnancy: input.pregnancy || null,
    kidney: input.kidney || null,
    mri: input.mri || null,
    sedation: input.sedation || null,
    result,
    hold_reason: holdReason,
    screened_by: userId,
    screened_at: new Date().toISOString(),
  };

  const newStatus = result === 'on_hold' ? 'on_hold' : (study.status === 'on_hold' ? 'checked_in' : study.status);

  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.imagingStudy.update({
      where: { id: study.id },
      data: {
        safety: safetyData,
        status: newStatus,
      },
    });

    await tx.serviceOrder.updateMany({
      where: { id: { in: study.orderIds } },
      data: { radStatus: newStatus },
    });

    return s;
  });

  await audit({
    userId,
    hospitalId,
    action: `radiology.safety.${result}`,
    module: 'radiology',
    entityId: study.id,
    newValues: {
      accessionNo: study.accessionNo,
      result,
      holdReason,
    },
  });

  return updated;
}

/**
 * Records a clinical safety decision on a held study by a radiologist or treating doctor.
 */
export async function recordSafetyDecision(
  hospitalId: string,
  userId: string,
  studyId: string,
  input: {
    decision: 'proceed' | 'alternative' | 'cancel';
    reason: string;
    alternative_procedure?: string;
  },
) {
  const study = await getStudyById(hospitalId, studyId);
  const currentSafety = (study.safety as any) || {};
  const now = new Date();

  if (input.decision === 'cancel') {
    // Cancel the study and orders
    await prisma.$transaction(async (tx) => {
      await tx.imagingStudy.update({
        where: { id: study.id },
        data: {
          status: 'cancelled',
          cancelReason: `Cancelled during safety review: ${input.reason}`,
          safety: {
            ...currentSafety,
            result: 'cancelled',
            decision: 'cancel',
            decided_by: userId,
            decided_at: now.toISOString(),
            decision_reason: input.reason,
          },
        },
      });

      await tx.serviceOrder.updateMany({
        where: { id: { in: study.orderIds } },
        data: { status: 'cancelled', radStatus: 'cancelled' },
      });
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.safety.cancelled',
      module: 'radiology',
      entityId: study.id,
      newValues: { decision: 'cancel', reason: input.reason },
    });

    return { success: true, decision: 'cancel', status: 'cancelled' };
  }

  // Decision: proceed or alternative
  const updatedSafety = {
    ...currentSafety,
    result: 'cleared',
    decision: input.decision,
    decided_by: userId,
    decided_at: now.toISOString(),
    decision_reason: input.reason,
    alternative_procedure: input.alternative_procedure || null,
  };

  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.imagingStudy.update({
      where: { id: study.id },
      data: {
        safety: updatedSafety,
        status: 'checked_in', // Unblocked to checked_in so scan can start
      },
    });

    await tx.serviceOrder.updateMany({
      where: { id: { in: study.orderIds } },
      data: { radStatus: 'checked_in' },
    });

    return s;
  });

  await audit({
    userId,
    hospitalId,
    action: `radiology.safety.decision_${input.decision}`,
    module: 'radiology',
    entityId: study.id,
    newValues: { decision: input.decision, reason: input.reason },
  });

  return updated;
}

/**
 * Uploads or records a signed patient consent form (contrast, interventional, sedation).
 */
export async function uploadConsent(
  hospitalId: string,
  userId: string,
  studyId: string,
  input: { type: 'contrast' | 'interventional' | 'sedation'; file?: any; notes?: string },
) {
  const study = await getStudyById(hospitalId, studyId);
  const currentConsents = Array.isArray(study.consents) ? [...study.consents] : [];
  const now = new Date();

  currentConsents.push({
    type: input.type,
    file: input.file || null,
    notes: input.notes || null,
    uploaded_by: userId,
    uploaded_at: now.toISOString(),
  });

  const updated = await prisma.imagingStudy.update({
    where: { id: study.id },
    data: { consents: currentConsents },
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.consent.uploaded',
    module: 'radiology',
    entityId: study.id,
    newValues: { type: input.type, accessionNo: study.accessionNo },
  });

  return updated;
}

/**
 * Protocols an imaging study (Radiologist action).
 */
export async function setStudyProtocol(
  hospitalId: string,
  userId: string,
  studyId: string,
  input: { protocol: string; contrast_needed?: boolean; notes?: string },
) {
  const study = await getStudyById(hospitalId, studyId);

  const updated = await prisma.imagingStudy.update({
    where: { id: study.id },
    data: {
      protocol: input.protocol,
      protocolledBy: userId,
    },
  });

  await audit({
    userId,
    hospitalId,
    action: 'radiology.study.protocolled',
    module: 'radiology',
    entityId: study.id,
    newValues: { protocol: input.protocol, accessionNo: study.accessionNo },
  });

  return updated;
}
