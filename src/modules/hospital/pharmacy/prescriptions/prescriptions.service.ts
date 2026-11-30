import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { pickFefoBatches } from '../../core/stock/stock.service';
import { sanitizePrescriptionForPharmacy } from '../common/pharmacyAccess';
import { PrescriptionQueueQueryInput, QueryDoctorInput, AnswerQueryInput } from './prescriptions.schemas';

// In-memory locks for counter dispensing session (15-min TTL)
// Key: hospitalId:prescriptionNo -> { userId, userName, openedAt, expiresAt }
interface PrescriptionLock {
  userId: string;
  userName: string;
  openedAt: Date;
  expiresAt: Date;
}
const prescriptionLocks = new Map<string, PrescriptionLock>();

export function getPrescriptionLock(hospitalId: string, prescriptionNo: string): PrescriptionLock | null {
  const key = `${hospitalId}:${prescriptionNo}`;
  const lock = prescriptionLocks.get(key);
  if (!lock) return null;
  if (lock.expiresAt < new Date()) {
    prescriptionLocks.delete(key);
    return null;
  }
  return lock;
}

export function setPrescriptionLock(
  hospitalId: string,
  prescriptionNo: string,
  userId: string,
  userName: string,
  ttlMinutes = 15
): PrescriptionLock {
  const key = `${hospitalId}:${prescriptionNo}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);
  const lock: PrescriptionLock = { userId, userName, openedAt: now, expiresAt };
  prescriptionLocks.set(key, lock);
  return lock;
}

export function releasePrescriptionLock(hospitalId: string, prescriptionNo: string, userId: string): boolean {
  const key = `${hospitalId}:${prescriptionNo}`;
  const lock = prescriptionLocks.get(key);
  if (lock && lock.userId === userId) {
    prescriptionLocks.delete(key);
    return true;
  }
  return false;
}

/**
 * Lists OPD prescription queue for the counter's branch/store.
 */
export async function listPrescriptionQueue(hospitalId: string, query: PrescriptionQueueQueryInput) {
  const where: any = {
    hospitalId,
    context: 'opd',
    status: { in: ['signed', 'active', 'completed'] },
  };

  if (query.doctorId) {
    where.prescriberId = query.doctorId;
  }

  if (query.date) {
    const start = new Date(`${query.date}T00:00:00.000Z`);
    const end = new Date(`${query.date}T23:59:59.999Z`);
    where.createdAt = { gte: start, lte: end };
  }

  if (query.search) {
    where.OR = [
      { prescriptionNo: { contains: query.search, mode: 'insensitive' } },
      { patient: { fullName: { contains: query.search, mode: 'insensitive' } } },
      { patient: { patientNo: { contains: query.search, mode: 'insensitive' } } },
      { patient: { mobile: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const orders = await prisma.medicationOrder.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          mobile: true,
        },
      },
      prescriber: {
        select: {
          id: true,
          name: true,
        },
      },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          department: { select: { id: true, name: true } },
        },
      },
    },
  });

  // Group orders by prescriptionNo
  const groupMap = new Map<string, typeof orders>();
  for (const order of orders) {
    const rxNo = order.prescriptionNo;
    if (!groupMap.has(rxNo)) groupMap.set(rxNo, []);
    groupMap.get(rxNo)!.push(order);
  }

  const patientIds = [...new Set(orders.map((o) => o.patientId))];

  // Fetch active allergies
  const allergies = await prisma.allergy.findMany({
    where: { hospitalId, patientId: { in: patientIds }, status: 'active' },
    select: { patientId: true, substance: true, severity: true },
  });
  const allergyMap = new Map<string, Array<{ substance: string; severity: string }>>();
  allergies.forEach((a) => {
    if (!allergyMap.has(a.patientId)) allergyMap.set(a.patientId, []);
    allergyMap.get(a.patientId)!.push({ substance: a.substance, severity: a.severity ?? 'moderate' });
  });

  // Check renal impairment indicators from observations (e.g. Creatinine > 1.5 or eGFR < 60)
  const observations = await prisma.observation.findMany({
    where: {
      hospitalId,
      patientId: { in: patientIds },
      obsType: { in: ['creatinine', 'serum_creatinine', 'egfr', 'eGFR', 'renal', 'lab_result'] },
    },
    orderBy: { recordedAt: 'desc' },
    select: { patientId: true, obsType: true, subType: true, valueNum: true, valueText: true },
  });
  const renalWarningMap = new Map<string, boolean>();
  observations.forEach((obs) => {
    const num = obs.valueNum !== null ? Number(obs.valueNum) : null;
    const lowerType = (obs.obsType + ' ' + (obs.subType ?? '')).toLowerCase();
    if (lowerType.includes('egfr') && num !== null && num < 60) {
      renalWarningMap.set(obs.patientId, true);
    } else if (lowerType.includes('creatinine') && num !== null && num > 1.4) {
      renalWarningMap.set(obs.patientId, true);
    }
  });

  // Fetch completed dispensations to determine dispensed status
  const rxNos = Array.from(groupMap.keys());
  const dispensations = await prisma.dispensation.findMany({
    where: { hospitalId, prescriptionNo: { in: rxNos }, status: 'completed' },
    select: { prescriptionNo: true },
  });
  const completedRxSet = new Set(dispensations.map((d) => d.prescriptionNo!));

  const resultQueue: any[] = [];

  for (const [prescriptionNo, rxOrders] of groupMap.entries()) {
    const first = rxOrders[0];
    const isCompleted = completedRxSet.has(prescriptionNo);
    const hasQueried = rxOrders.some((o) => o.pharmacyStatus === 'queried');
    const hasPartial = rxOrders.some((o) => o.pharmacyStatus === 'partially_dispensed');
    const hasDispensed = rxOrders.some((o) => o.pharmacyStatus === 'dispensed');

    let aggregateStatus = 'pending';
    if (hasQueried) aggregateStatus = 'queried';
    else if (isCompleted || (hasDispensed && !rxOrders.some((o) => !o.pharmacyStatus || o.pharmacyStatus === 'pending'))) {
      aggregateStatus = 'dispensed';
    } else if (hasPartial || hasDispensed) {
      aggregateStatus = 'partial';
    }

    // Urgency: 'stat' if any order is stat
    const isStat = rxOrders.some((o) => o.orderKind === 'stat');
    const rxUrgency = isStat ? 'stat' : 'normal';

    if (query.status && query.status !== 'all') {
      if (query.status === 'stat') {
        if (!isStat) continue;
      } else if (query.status !== aggregateStatus) {
        continue;
      }
    }

    if (query.urgency && query.urgency !== 'all' && query.urgency !== rxUrgency) {
      continue;
    }

    const lock = getPrescriptionLock(hospitalId, prescriptionNo);

    // Compute patient age
    let age: number | null = null;
    if (first.patient.dob) {
      const birth = new Date(first.patient.dob);
      age = Math.floor((Date.now() - birth.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
    }

    resultQueue.push({
      prescriptionNo,
      encounterId: first.encounterId,
      encounterNo: first.encounter.encounterNo,
      department: first.encounter.department?.name ?? null,
      orderedAt: first.signedAt ?? first.createdAt,
      urgency: isStat ? 'stat' : 'normal',
      pharmacyStatus: aggregateStatus,
      totalLines: rxOrders.length,
      patient: {
        id: first.patient.id,
        uhid: first.patient.patientNo,
        name: first.patient.fullName,
        age,
        gender: first.patient.gender,
        mobile: first.patient.mobile,
        allergies: allergyMap.get(first.patient.id) ?? [],
        renalWarning: Boolean(renalWarningMap.get(first.patient.id)),
      },
      doctor: {
        id: first.prescriber.id,
        name: first.prescriber.name,
      },
      lock: lock
        ? {
            isLocked: true,
            lockedBy: lock.userName,
            userId: lock.userId,
            openedAt: lock.openedAt,
            expiresAt: lock.expiresAt,
          }
        : { isLocked: false },
    });
  }

  // Urgency prioritization: STAT orders at the top, then orderedAt descending
  resultQueue.sort((a, b) => {
    if (a.urgency === 'stat' && b.urgency !== 'stat') return -1;
    if (a.urgency !== 'stat' && b.urgency === 'stat') return 1;
    return new Date(b.orderedAt).getTime() - new Date(a.orderedAt).getTime();
  });

  // Pagination
  const page = query.page ?? 1;
  const limit = query.limit ?? 50;
  const total = resultQueue.length;
  const paginated = resultQueue.slice((page - 1) * limit, page * limit);

  return {
    prescriptions: paginated,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Opens / locks a prescription for dispensing by a pharmacist counter.
 */
export async function openPrescriptionForDispensing(
  hospitalId: string,
  prescriptionNo: string,
  actor: { sub: string; name?: string }
) {
  const currentLock = getPrescriptionLock(hospitalId, prescriptionNo);
  if (currentLock && currentLock.userId !== actor.sub) {
    return {
      success: false,
      isLocked: true,
      lockedBy: currentLock.userName,
      openedAt: currentLock.openedAt,
      message: `Prescription is currently being processed by ${currentLock.userName}.`,
    };
  }

  const lock = setPrescriptionLock(
    hospitalId,
    prescriptionNo,
    actor.sub,
    actor.name ?? 'Pharmacist',
    15
  );

  return {
    success: true,
    isLocked: true,
    lockedBy: lock.userName,
    openedAt: lock.openedAt,
    expiresAt: lock.expiresAt,
    message: 'Prescription opened and locked for dispensing (15-min session).',
  };
}

/**
 * Loads prescription details with FEFO suggested batches and substitutes (One-Call).
 */
export async function loadPrescriptionWithBatchSuggestions(
  hospitalId: string,
  prescriptionNo: string,
  counterStoreId: string
) {
  // 1. Fetch medication orders
  const orders = await prisma.medicationOrder.findMany({
    where: { hospitalId, prescriptionNo },
    orderBy: { lineNo: 'asc' },
    include: {
      prescriber: { select: { id: true, name: true, profile: true } },
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          encounterType: true,
          department: { select: { id: true, name: true } },
        },
      },
      patient: {
        select: {
          id: true,
          patientNo: true,
          fullName: true,
          gender: true,
          dob: true,
          mobile: true,
          allergies: {
            where: { status: 'active' },
            select: { substance: true, severity: true },
          },
        },
      },
    },
  });

  if (orders.length === 0) {
    throw Object.assign(new Error(`Prescription "${prescriptionNo}" not found`), {
      status: 404,
      code: 'PRESCRIPTION_NOT_FOUND',
    });
  }

  const first = orders[0];
  const patient = first.patient;

  // Compute patient age
  let age: number | null = null;
  if (patient.dob) {
    const birth = new Date(patient.dob);
    age = Math.floor((Date.now() - birth.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
  }

  // Check renal alert from observations
  const renalObs = await prisma.observation.findFirst({
    where: {
      hospitalId,
      patientId: patient.id,
      obsType: { in: ['creatinine', 'serum_creatinine', 'egfr', 'eGFR'] },
      OR: [
        { obsType: { in: ['egfr', 'eGFR'] }, valueNum: { lt: 60 } },
        { obsType: { in: ['creatinine', 'serum_creatinine'] }, valueNum: { gt: 1.4 } },
      ],
    },
  });

  // Find central pharmacy store for fallback stock visibility
  const centralStore = await prisma.location.findFirst({
    where: {
      hospitalId,
      locationType: 'store',
      attributes: { path: ['store_type'], equals: 'main_pharmacy' },
    },
  });

  // Fetch already dispensed quantities from completed dispensations
  const completedDispensations = await prisma.dispensation.findMany({
    where: { hospitalId, prescriptionNo, status: 'completed' },
    select: { lines: true },
  });

  const dispensedQtyMap = new Map<string, number>(); // key: orderId or itemId
  for (const d of completedDispensations) {
    const lines = (d.lines as any[]) ?? [];
    for (const l of lines) {
      const key = l.orderId ?? l.itemId;
      dispensedQtyMap.set(key, (dispensedQtyMap.get(key) ?? 0) + Number(l.qty));
    }
  }

  // 2. Process each prescription line
  const lines: any[] = [];

  for (const order of orders) {
    const drugCode = order.drugCode;
    let item: any = null;

    if (drugCode) {
      item = await prisma.item.findFirst({
        where: { hospitalId, code: drugCode, itemType: 'drug' },
      });
    }

    if (!item && order.name) {
      item = await prisma.item.findFirst({
        where: {
          hospitalId,
          itemType: 'drug',
          OR: [
            { name: { contains: order.name, mode: 'insensitive' } },
            { attributes: { path: ['brand'], equals: order.name } },
            { attributes: { path: ['generic'], equals: order.name } },
          ],
        },
      });
    }

    const prescribedQty = Number(order.quantity ?? 1);
    const dispensedQty = dispensedQtyMap.get(order.id) ?? (item ? dispensedQtyMap.get(item.id) ?? 0 : 0);
    const pendingQty = Math.max(0, prescribedQty - dispensedQty);

    let suggestedBatches: any[] = [];
    let counterStoreStock = 0;
    let centralStoreStock = 0;
    let substitutes: any[] = [];

    if (item) {
      // Counter store FEFO pick
      try {
        const fefo = await pickFefoBatches(hospitalId, counterStoreId, item.id, pendingQty);
        suggestedBatches = fefo.batches.map((b) => ({
          batchNo: b.batchNo,
          expiryDate: b.expiryDate,
          mrp: b.mrp,
          purchaseRate: b.purchaseRate,
          schedule: b.schedule,
          availableQty: b.availableInBatch,
          suggestedQty: b.allocatedQty,
        }));
        counterStoreStock = fefo.batches.reduce((sum: number, b) => sum + b.availableInBatch, 0);
      } catch (err: any) {
        suggestedBatches = [];
      }

      // Central store stock lookup if counter store is deficient
      if (centralStore && centralStore.id !== counterStoreId) {
        const centralBatches = await prisma.$queryRawUnsafe<any[]>(
          `SELECT COALESCE(SUM(available_qty), 0)::float as qty
           FROM stock_balances_view
           WHERE hospital_id = $1::uuid AND item_id = $2::uuid AND store_id = $3::uuid
             AND expiry_status != 'expired'`,
          hospitalId,
          item.id,
          centralStore.id
        );
        centralStoreStock = centralBatches[0]?.qty ?? 0;
      }

      // If counter store is deficient and item allows substitution, fetch substitutes
      if (pendingQty > counterStoreStock && order.substitutionOk) {
        const subIds = (item.attributes as any)?.substitutes as string[] | undefined;
        if (Array.isArray(subIds) && subIds.length > 0) {
          const subItems = await prisma.item.findMany({
            where: { hospitalId, id: { in: subIds }, status: 'active' },
          });

          for (const subItem of subItems) {
            const subBatches = await prisma.$queryRawUnsafe<any[]>(
              `SELECT COALESCE(SUM(available_qty), 0)::float as qty, MAX(mrp)::float as mrp
               FROM stock_balances_view
               WHERE hospital_id = $1::uuid AND item_id = $2::uuid AND store_id = $3::uuid
                 AND expiry_status != 'expired'`,
              hospitalId,
              subItem.id,
              counterStoreId
            );
            const avail = subBatches[0]?.qty ?? 0;
            substitutes.push({
              itemId: subItem.id,
              code: subItem.code,
              name: subItem.name,
              brand: (subItem.attributes as any)?.brand ?? subItem.name,
              strength: (subItem.attributes as any)?.strength ?? '',
              availableQty: avail,
              mrp: subBatches[0]?.mrp ?? 0,
            });
          }
        }

        // Automatic formulary lookup by generic salt if no explicit substitutes defined
        if (substitutes.length === 0) {
          const generic = (item.attributes as any)?.generic;
          if (generic && typeof generic === 'string' && generic.trim().length > 0) {
            const genericMatches = await prisma.item.findMany({
              where: {
                hospitalId,
                id: { not: item.id },
                status: 'active',
                itemType: 'drug',
                attributes: { path: ['generic'], equals: generic.trim() },
              },
              take: 5,
            });

            for (const subItem of genericMatches) {
              const subBatches = await prisma.$queryRawUnsafe<any[]>(
                `SELECT COALESCE(SUM(available_qty), 0)::float as qty, MAX(mrp)::float as mrp
                 FROM stock_balances_view
                 WHERE hospital_id = $1::uuid AND item_id = $2::uuid AND store_id = $3::uuid
                   AND expiry_status != 'expired'`,
                hospitalId,
                subItem.id,
                counterStoreId
              );
              const avail = subBatches[0]?.qty ?? 0;
              substitutes.push({
                itemId: subItem.id,
                code: subItem.code,
                name: subItem.name,
                brand: (subItem.attributes as any)?.brand ?? subItem.name,
                strength: (subItem.attributes as any)?.strength ?? '',
                availableQty: avail,
                mrp: subBatches[0]?.mrp ?? 0,
              });
            }
          }
        }
      }
    }

    const itemAttrs = (item?.attributes as any) || {};

    lines.push({
      orderId: order.id,
      lineNo: order.lineNo,
      item: item
        ? {
            id: item.id,
            code: item.code,
            name: item.name,
            brand: itemAttrs.brand ?? item.name,
            generic: itemAttrs.generic ?? '',
            strength: itemAttrs.strength ?? order.strength ?? '',
            dosageForm: itemAttrs.dosage_form ?? order.formPrefix ?? '',
            schedule: itemAttrs.schedule ?? 'OTC',
            highAlert: Boolean(itemAttrs.high_alert),
            controlled: Boolean(itemAttrs.controlled || order.controlledDrug),
            barcode: itemAttrs.barcode ?? null,
          }
        : {
            id: null,
            code: null,
            name: order.name,
            brand: order.name,
            generic: '',
            strength: order.strength ?? '',
            dosageForm: order.formPrefix ?? '',
            schedule: 'OTC',
            highAlert: false,
            controlled: Boolean(order.controlledDrug),
            barcode: null,
          },
      prescribed: {
        dose: order.dose,
        frequencyCode: order.frequencyCode,
        duration: `${order.durationValue ?? ''} ${order.durationUnit ?? ''}`.trim(),
        instruction: order.instruction,
        substitutionOk: order.substitutionOk,
      },
      prescribedQty,
      dispensedQty,
      pendingQty,
      counterStoreStock,
      centralStoreStock,
      suggestedBatches,
      substitutes,
      pharmacyStatus: order.pharmacyStatus ?? 'pending',
      pharmacyQuery: order.pharmacyQuery ?? null,
    });
  }

  // Doctor reg info from profile
  const prescriberProfile = (first.prescriber.profile as any) || {};
  const doctorRegNo = prescriberProfile.clinical?.registration_no ?? null;

  return {
    prescriptionNo,
    orderedAt: first.signedAt ?? first.createdAt,
    patient: {
      id: patient.id,
      uhid: patient.patientNo,
      name: patient.fullName,
      age,
      gender: patient.gender,
      mobile: patient.mobile,
      allergies: (patient.allergies ?? []).map((a) => ({
        substance: a.substance,
        severity: a.severity ?? 'moderate',
      })),
      renalWarning: Boolean(renalObs),
    },
    doctor: {
      id: first.prescriber.id,
      name: first.prescriber.name,
      registrationNo: doctorRegNo,
    },
    encounter: {
      id: first.encounter.id,
      encounterNo: first.encounter.encounterNo,
      type: first.encounter.encounterType,
      department: first.encounter.department?.name ?? null,
    },
    lines,
  };
}

/**
 * Sends a query to the doctor regarding a medication order (PART T4 Module 2).
 */
export async function queryDoctor(
  hospitalId: string,
  orderId: string,
  input: QueryDoctorInput,
  actor: { sub: string; name?: string }
) {
  const order = await prisma.medicationOrder.findFirstOrThrow({
    where: { id: orderId, hospitalId },
    include: { prescriber: true, patient: true },
  });

  const queryPayload = {
    question: input.question,
    reason: input.reason,
    by: actor.sub,
    byName: actor.name ?? 'Pharmacist',
    at: new Date().toISOString(),
  };

  const updatedOrder = await prisma.medicationOrder.update({
    where: { id: orderId },
    data: {
      pharmacyStatus: 'queried',
      pharmacyQuery: queryPayload,
    },
  });

  // Post alert to ordering doctor
  await prisma.alert.create({
    data: {
      hospitalId,
      patientId: order.patientId,
      encounterId: order.encounterId,
      alertType: 'pharmacy_query',
      level: 2,
      message: `Pharmacy query from ${actor.name ?? 'Pharmacist'} for ${order.name}: "${input.question}" (${input.reason})`,
      sourceType: 'medication_order',
      sourceId: order.id,
      toUserId: order.prescriberId,
      status: 'open',
    },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: 'pharmacy.prescription.queried',
    module: 'pharmacy',
    entityId: order.id,
    newValues: {
      prescriptionNo: order.prescriptionNo,
      drugName: order.name,
      question: input.question,
      reason: input.reason,
    },
  });

  return updatedOrder;
}

/**
 * Doctor answers the pharmacy query.
 */
export async function answerDoctorQuery(
  hospitalId: string,
  orderId: string,
  input: AnswerQueryInput,
  actor: { sub: string; name?: string }
) {
  const order = await prisma.medicationOrder.findFirstOrThrow({
    where: { id: orderId, hospitalId },
  });

  const existingQuery = (order.pharmacyQuery as Record<string, any>) || {};
  const updatedQuery = {
    ...existingQuery,
    answer: input.answer,
    answeredBy: actor.sub,
    answeredByName: actor.name ?? 'Doctor',
    answeredAt: new Date().toISOString(),
  };

  const updatedOrder = await prisma.medicationOrder.update({
    where: { id: orderId },
    data: {
      pharmacyStatus: input.newStatus,
      pharmacyQuery: updatedQuery,
    },
  });

  await audit({
    userId: actor.sub,
    hospitalId,
    action: 'pharmacy.prescription.query_answered',
    module: 'pharmacy',
    entityId: order.id,
    newValues: {
      answer: input.answer,
      newStatus: input.newStatus,
    },
  });

  return updatedOrder;
}
