import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';

export interface PreAlertInput {
  ambulanceNo?: string;
  incomingFrom?: string;
  etaMinutes?: number;
  caseType?: string;
  vitals?: {
    bp?: string;
    pulse?: string;
    spo2?: string;
    temperature?: string;
    gcs?: string;
  };
  paramedicName?: string;
  paramedicMobile?: string;
  notes?: string;
}

export interface EmergencyRegisterInput {
  isUnknown?: boolean;
  estimatedAge?: number;
  gender?: 'male' | 'female' | 'other' | 'unknown';
  patientId?: string;
  title?: 'Mr' | 'Mrs' | 'Ms' | 'Master' | 'Baby' | 'Dr';
  fullName?: string;
  mobile?: string;
  dob?: string;
  triageLevel?: 'red' | 'yellow' | 'green' | 'black';
  departmentId?: string;
  doctorUserId?: string;
  bedId?: string;
  chiefComplaint?: string;
  preAlertId?: string;
  mlc?: boolean;
  mlcDetails?: {
    policeStation: string;
    constableName?: string;
    constableBeltNo?: string;
    firGdNo?: string;
    incidentType?: string;
    incidentLocation?: string;
    incidentTime?: string;
    broughtBy?: {
      name: string;
      mobile?: string;
      category?: string;
    };
  };
}

/**
 * Creates an emergency pre-alert (incoming ambulance or trauma notification)
 */
export async function createPreAlert(
  hospitalId: string,
  input: PreAlertInput,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  const etaTime = new Date(Date.now() + (input.etaMinutes || 15) * 60 * 1000);

  const encounterNo = await getNextSequenceNumber(hospitalId, 'emergency');

  let tempPatient = await prisma.patient.findFirst({
    where: {
      hospitalId,
      patientNo: 'INCOMING-PREALERT',
    },
  });

  if (!tempPatient) {
    tempPatient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: 'INCOMING-PREALERT',
        title: 'Emergency',
        fullName: 'Incoming Ambulance / Pre-Alert',
        gender: 'unknown',
        flags: ['incoming_prealert'],
      },
    });
  }

  const preAlertData = {
    active: true,
    ambulanceNo: input.ambulanceNo || null,
    incomingFrom: input.incomingFrom || null,
    etaMinutes: input.etaMinutes || 15,
    etaTime: etaTime.toISOString(),
    caseType: input.caseType || 'trauma',
    vitals: input.vitals || {},
    paramedicName: input.paramedicName || null,
    paramedicMobile: input.paramedicMobile || null,
    notes: input.notes || null,
    receivedAt: new Date().toISOString(),
  };

  const encounter = await prisma.encounter.create({
    data: {
      hospitalId,
      branchId: actor.branchId || null,
      patientId: tempPatient.id,
      encounterType: 'emergency',
      encounterNo,
      triageLevel: input.caseType === 'cardiac' || input.caseType === 'trauma' ? 'red' : 'yellow',
      queueStatus: 'waiting',
      status: 'open',
      preAlert: preAlertData,
      createdBy: actor.sub,
    },
  });

  await audit({
    hospitalId,
    userId: actor.sub,
    userRole: actor.role,
    action: 'emergency.pre_alert.created',
    module: 'reception',
    entityId: encounter.id,
    newValues: preAlertData,
  });

  return encounter;
}

/**
 * Lists active incoming emergency pre-alerts
 */
export async function listPreAlerts(hospitalId: string) {
  const encounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      encounterType: 'emergency',
      status: 'open',
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return encounters
    .filter((e) => {
      const pa = e.preAlert as any;
      return pa && pa.active !== false;
    })
    .map((e) => ({
      id: e.id,
      encounterNo: e.encounterNo,
      triageLevel: e.triageLevel,
      preAlert: e.preAlert,
      createdAt: e.createdAt,
    }));
}

/**
 * Emergency Quick Registration: handles both known and unknown patients,
 * assigns triage level, handles MLC police details, and allocates emergency bed immediately.
 */
export async function registerEmergencyCase(
  hospitalId: string,
  input: EmergencyRegisterInput,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  let patient: any;

  if (input.isUnknown) {
    const tempSeq = await getNextSequenceNumber(hospitalId, 'patient');
    const gender = input.gender || 'unknown';
    const ageStr = input.estimatedAge != null ? `~${input.estimatedAge}y` : '~age';
    const genderTitle = gender === 'female' ? 'Female' : gender === 'male' ? 'Male' : 'Person';
    const defaultTitle = gender === 'female' ? 'Ms' : 'Mr';

    const flags: string[] = ['unknown'];
    if (input.mlc) flags.push('mlc');

    patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo: `TEMP-${tempSeq}`,
        title: defaultTitle,
        fullName: `Unknown ${genderTitle} ${ageStr}`,
        gender,
        dobEstimated: true,
        flags,
        profile: {
          estimatedAge: input.estimatedAge,
          isUnknownEmergency: true,
        },
        createdBy: actor.sub,
      },
    });
  } else if (input.patientId) {
    patient = await prisma.patient.findFirst({
      where: { id: input.patientId, hospitalId },
    });
    if (!patient) {
      throw Object.assign(new Error('Patient record not found'), { status: 404, code: 'PATIENT_NOT_FOUND' });
    }

    if (input.mlc && !patient.flags.includes('mlc')) {
      patient = await prisma.patient.update({
        where: { id: patient.id },
        data: { flags: [...patient.flags, 'mlc'] },
      });
    }
  } else {
    if (!input.fullName) {
      throw Object.assign(new Error('Full name is required for known emergency patient'), {
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    }
    const patientNo = await getNextSequenceNumber(hospitalId, 'patient');
    const flags: string[] = [];
    if (input.mlc) flags.push('mlc');

    patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientNo,
        title: input.title || 'Mr',
        fullName: input.fullName,
        gender: input.gender || 'unknown',
        mobile: input.mobile || null,
        dob: input.dob ? new Date(input.dob) : null,
        flags,
        createdBy: actor.sub,
      },
    });
  }

  const encounterNo = await getNextSequenceNumber(hospitalId, 'emergency');

  let mlcNo: string | null = null;
  if (input.mlc) {
    const mlcSeq = Math.floor(1000 + Math.random() * 9000);
    mlcNo = `MLC-${new Date().getFullYear()}-${mlcSeq}`;
  }

  let preAlertData: any = null;
  if (input.preAlertId) {
    const existingPreAlert = await prisma.encounter.findUnique({
      where: { id: input.preAlertId },
    });
    if (existingPreAlert?.preAlert) {
      preAlertData = existingPreAlert.preAlert;
      await prisma.encounter.update({
        where: { id: existingPreAlert.id },
        data: {
          status: 'closed',
          preAlert: { ...(existingPreAlert.preAlert as any), active: false, convertedToEncounterNo: encounterNo },
        },
      });
    }
  }

  const admissionData: any = {
    chiefComplaint: input.chiefComplaint || 'Emergency Admission',
    emergencyArrival: true,
  };

  if (input.mlc && input.mlcDetails) {
    admissionData.mlcDetails = {
      policeStation: input.mlcDetails.policeStation,
      constableName: input.mlcDetails.constableName || null,
      constableBeltNo: input.mlcDetails.constableBeltNo || null,
      firGdNo: input.mlcDetails.firGdNo || null,
      incidentType: input.mlcDetails.incidentType || 'rta',
      incidentLocation: input.mlcDetails.incidentLocation || null,
      incidentTime: input.mlcDetails.incidentTime || null,
      broughtBy: input.mlcDetails.broughtBy || null,
      recordedAt: new Date().toISOString(),
      recordedBy: actor.sub,
    };
  }

  const encounter = await prisma.$transaction(async (tx) => {
    let bed: any = null;
    const now = new Date();

    if (input.bedId) {
      bed = await tx.location.findFirstOrThrow({
        where: { id: input.bedId, hospitalId, locationType: 'bed' },
      });

      if (bed.bedStatus !== 'available') {
        throw Object.assign(new Error(`Bed ${bed.code} is currently ${bed.bedStatus}`), {
          status: 409,
          code: 'BED_NOT_AVAILABLE',
        });
      }

      await tx.location.update({
        where: { id: bed.id },
        data: {
          bedStatus: 'occupied',
          bedStatusAt: now,
        },
      });
    }

    const createdEncounter = await tx.encounter.create({
      data: {
        hospitalId,
        branchId: actor.branchId || null,
        patientId: patient.id,
        encounterType: 'emergency',
        encounterNo,
        triageLevel: input.triageLevel || 'yellow',
        departmentId: input.departmentId || null,
        doctorUserId: input.doctorUserId || null,
        currentBedId: bed ? bed.id : null,
        queueStatus: 'with_doctor',
        status: 'open',
        arrivedAt: now,
        mlc: !!input.mlc,
        mlcNo,
        preAlert: preAlertData,
        admission: admissionData,
        createdBy: actor.sub,
      },
      include: {
        patient: true,
        department: { select: { id: true, name: true, code: true } },
        doctorUser: { select: { id: true, name: true } },
        currentBed: { select: { id: true, code: true, name: true, bedStatus: true } },
      },
    });

    if (bed) {
      await tx.encounterLocation.create({
        data: {
          hospitalId,
          encounterId: createdEncounter.id,
          bedId: bed.id,
          status: 'occupied',
          occupiedAt: now,
          occupiedBy: actor.sub,
          reason: 'Emergency Triage Admission',
        },
      });
    }

    return createdEncounter;
  });

  await audit({
    hospitalId,
    userId: actor.sub,
    userRole: actor.role,
    action: 'emergency.patient.registered',
    module: 'reception',
    entityId: encounter.id,
    newValues: {
      encounterNo,
      patientNo: patient.patientNo,
      patientName: patient.fullName,
      isUnknown: !!input.isUnknown,
      mlc: !!input.mlc,
      mlcNo,
      triageLevel: input.triageLevel,
      bedId: input.bedId,
    },
  });

  return {
    encounter,
    patient,
    bed: encounter.currentBed,
  };
}

/**
 * Fast-tracks diagnostic and clinical service orders for an emergency encounter without prepayment block (Rule 10)
 */
export async function createFastTrackOrders(
  hospitalId: string,
  input: {
    encounterId: string;
    orders: Array<{
      priceItemId: string;
      quantity?: number;
      priority?: 'stat' | 'urgent' | 'routine';
      clinicalInstructions?: string;
    }>;
  },
  actor: { sub: string; role: string },
) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: input.encounterId, hospitalId },
    include: { patient: true },
  });

  if (!encounter) {
    throw Object.assign(new Error('Emergency encounter not found'), {
      status: 404,
      code: 'ENCOUNTER_NOT_FOUND',
    });
  }

  const createdOrders: any[] = [];

  for (const item of input.orders) {
    const priceItem = await prisma.priceItem.findFirst({
      where: { id: item.priceItemId, hospitalId, status: 'active' },
    });

    if (!priceItem) {
      throw Object.assign(new Error(`Price item ${item.priceItemId} not found`), {
        status: 404,
        code: 'PRICE_ITEM_NOT_FOUND',
      });
    }

    const orderNo = await getNextSequenceNumber(hospitalId, 'order');
    const qty = item.quantity || 1;
    const unitPrice = Number(priceItem.amount);
    const amount = unitPrice * qty;

    const rawType = priceItem.priceType;
    const orderType = rawType.startsWith('lab') ? 'lab' : rawType.startsWith('rad') ? 'radiology' : 'procedure';

    const order = await prisma.serviceOrder.create({
      data: {
        hospitalId,
        encounterId: encounter.id,
        patientId: encounter.patientId,
        orderNo,
        orderType,
        serviceCode: priceItem.itemCode,
        serviceName: priceItem.name,
        priority: item.priority || 'stat',
        paymentStatus: 'unpaid',
        status: 'placed',
        clinical: {
          priceItemId: priceItem.id,
          quantity: qty,
          unitPrice,
          amount,
          instructions: item.clinicalInstructions || 'Emergency fast-track execution',
        },
        createdBy: actor.sub,
      },
    });

    createdOrders.push(order);
  }

  await audit({
    hospitalId,
    userId: actor.sub,
    userRole: actor.role,
    action: 'emergency.orders.fast_tracked',
    module: 'reception',
    entityId: encounter.id,
    newValues: {
      orderCount: createdOrders.length,
      encounterNo: encounter.encounterNo,
    },
  });

  return {
    encounterId: encounter.id,
    encounterNo: encounter.encounterNo,
    patientName: encounter.patient.fullName,
    orders: createdOrders,
  };
}

/**
 * Returns printable MLC Intimation form and police register record
 */
export async function getMlcIntimation(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirst({
    where: { id: encounterId, hospitalId },
    include: {
      patient: true,
      currentBed: { select: { id: true, code: true, name: true } },
      doctorUser: { select: { id: true, name: true, employeeCode: true } },
      hospital: { select: { id: true, name: true, phone: true } },
    },
  });

  if (!encounter) {
    throw Object.assign(new Error('Emergency encounter not found'), {
      status: 404,
      code: 'ENCOUNTER_NOT_FOUND',
    });
  }

  if (!encounter.mlc) {
    throw Object.assign(new Error('Encounter is not flagged as a Medico-Legal Case (MLC)'), {
      status: 400,
      code: 'NOT_MLC_CASE',
    });
  }

  const mlcDetails = (encounter.admission as any)?.mlcDetails || {};

  return {
    mlcNo: encounter.mlcNo,
    encounterNo: encounter.encounterNo,
    arrivalDateTime: encounter.arrivedAt || encounter.createdAt,
    hospital: encounter.hospital,
    patient: {
      patientNo: encounter.patient.patientNo,
      fullName: encounter.patient.fullName,
      gender: encounter.patient.gender,
      mobile: encounter.patient.mobile,
      flags: encounter.patient.flags,
    },
    bed: encounter.currentBed,
    examiningDoctor: encounter.doctorUser,
    mlcDetails: {
      policeStation: mlcDetails.policeStation || 'Local Police Station',
      constableName: mlcDetails.constableName,
      constableBeltNo: mlcDetails.constableBeltNo,
      firGdNo: mlcDetails.firGdNo,
      incidentType: mlcDetails.incidentType || 'Not specified',
      incidentLocation: mlcDetails.incidentLocation,
      incidentTime: mlcDetails.incidentTime,
      broughtBy: mlcDetails.broughtBy,
    },
    intimationFormattedText: `MEDICO-LEGAL CASE INTIMATION\n` +
      `To: Station House Officer, ${mlcDetails.policeStation || 'Local PS'}\n` +
      `MLC Ref: ${encounter.mlcNo} | Date: ${new Date().toLocaleDateString('en-IN')}\n` +
      `Patient: ${encounter.patient.fullName} (${encounter.patient.patientNo})\n` +
      `Brought by: ${mlcDetails.broughtBy?.name || 'Bystander'} (${mlcDetails.broughtBy?.category || 'General'})\n` +
      `Nature of Injury/Case: ${mlcDetails.incidentType || 'Trauma/Emergency'}\n` +
      `Status: Admitted in Emergency Triage. Attending Medical Officer notified.`,
  };
}
