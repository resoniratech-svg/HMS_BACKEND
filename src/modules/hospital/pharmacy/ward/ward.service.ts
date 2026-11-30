import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { lockAndVerifyStock, pickFefoBatches } from '../../core/stock/stock.service';
import { hasValidClinicalRegistration } from '../../common/hospitalAuthorize';
import { executeSale } from '../billing/billing.service';
import {
  GetWardQueueQueryInput,
  VerifyOrderInput,
  QueryOrderInput,
  SupplyIpdOrdersInput,
  FulfillWardIndentInput,
  DispenseDischargeInput,
} from './ward.schemas';

/**
 * Retrieves the IPD ward medication queue for admitted patients.
 * Grouped by ward / bed / patient / schedule (PART T4 Module 2).
 */
export async function getWardOrdersQueue(
  hospitalId: string,
  query: GetWardQueueQueryInput,
  storeId?: string
) {
  // 1. Find admitted encounters
  const encounterWhere: Prisma.EncounterWhereInput = {
    hospitalId,
    status: { in: ['admitted', 'in_consultation', 'open'] },
    encounterType: { in: ['ipd', 'emergency'] },
  };

  const encounters = await prisma.encounter.findMany({
    where: encounterWhere,
    include: {
      patient: true,
      currentBed: {
        include: {
          parent: true,
        },
      },
      locations: {
        where: { status: 'occupied' },
        include: {
          bed: {
            include: {
              parent: true,
            },
          },
        },
      },
    },
  });

  if (encounters.length === 0) {
    return [];
  }

  const encounterIds = encounters.map((e) => e.id);
  const patientIds = encounters.map((e) => e.patientId);

  // 2. Fetch active/pending medication orders for these encounters
  const orderWhere: Prisma.MedicationOrderWhereInput = {
    hospitalId,
    encounterId: { in: encounterIds },
    status: { in: ['active', 'signed'] }, // stopped/discontinued excluded
  };

  if (query.isStat) {
    orderWhere.orderKind = 'stat';
  }

  if (query.status && query.status !== 'all') {
    if (query.status === 'stat') {
      orderWhere.orderKind = 'stat';
    } else {
      orderWhere.pharmacyStatus = query.status;
    }
  }

  const orders = await prisma.medicationOrder.findMany({
    where: orderWhere,
    orderBy: [
      { orderKind: 'desc' }, // stat orders first
      { createdAt: 'desc' },
    ],
  });

  // 3. Clinical information: Allergies and Observations (renal warning, weight)
  const allergies = await prisma.allergy.findMany({
    where: {
      hospitalId,
      patientId: { in: patientIds },
      status: 'active',
    },
  });

  const observations = await prisma.observation.findMany({
    where: {
      hospitalId,
      encounterId: { in: encounterIds },
      obsType: { in: ['weight', 'creatinine', 'egfr', 'renal'] },
    },
    orderBy: { recordedAt: 'desc' },
  });

  const allergyMap = new Map<string, string[]>();
  allergies.forEach((a) => {
    const arr = allergyMap.get(a.patientId) || [];
    arr.push(a.substance);
    allergyMap.set(a.patientId, arr);
  });

  const obsMap = new Map<string, { weight?: number; renalAlert: boolean; creatinine?: number }>();
  encounters.forEach((enc) => {
    const encObs = observations.filter((o) => o.encounterId === enc.id);
    const weightObs = encObs.find((o) => o.obsType === 'weight');
    const creatObs = encObs.find((o) => o.obsType === 'creatinine');
    const egfrObs = encObs.find((o) => o.obsType === 'egfr');

    const creatVal = creatObs?.valueNum ? Number(creatObs.valueNum) : undefined;
    const egfrVal = egfrObs?.valueNum ? Number(egfrObs.valueNum) : undefined;
    const renalAlert = (creatVal !== undefined && creatVal > 1.4) || (egfrVal !== undefined && egfrVal < 60);

    obsMap.set(enc.id, {
      weight: weightObs?.valueNum ? Number(weightObs.valueNum) : undefined,
      renalAlert,
      creatinine: creatVal,
    });
  });

  // 4. Group orders by Encounter / Patient / Ward
  const result: any[] = [];

  for (const enc of encounters) {
    const encOrders = orders.filter((o) => o.encounterId === enc.id);
    if (encOrders.length === 0) continue;

    const currentLoc = (enc.locations as any[])?.[0];
    const bedName = enc.currentBed?.name ?? currentLoc?.bed?.name ?? 'Unassigned Bed';
    const wardName = enc.currentBed?.parent?.name ?? currentLoc?.bed?.parent?.name ?? 'General Ward';
    const wardId = enc.currentBed?.parent?.id ?? currentLoc?.bed?.parent?.id;

    if (query.wardId && wardId !== query.wardId) {
      continue;
    }

    if (query.search && query.search.trim().length > 0) {
      const s = query.search.toLowerCase().trim();
      const matchPatient =
        enc.patient.fullName.toLowerCase().includes(s) ||
        enc.patient.patientNo.toLowerCase().includes(s);
      const matchBed = bedName.toLowerCase().includes(s) || wardName.toLowerCase().includes(s);
      const matchOrder = encOrders.some(
        (o) => o.name.toLowerCase().includes(s) || (o.drugCode && o.drugCode.toLowerCase().includes(s))
      );
      if (!matchPatient && !matchBed && !matchOrder) {
        continue;
      }
    }

    const patientAllergies = allergyMap.get(enc.patientId) || [];
    const obs = obsMap.get(enc.id) || { renalAlert: false };

    // Batch suggestions for each order if storeId is provided
    const enrichedOrders = await Promise.all(
      encOrders.map(async (ord) => {
        let suggestedBatches: any[] = [];
        if (storeId && ord.drugCode) {
          const item = await prisma.item.findFirst({
            where: { hospitalId, code: ord.drugCode },
          });
          if (item) {
            try {
              const reqQty = ord.quantity ? Number(ord.quantity) : 1;
              const fefo = await pickFefoBatches(hospitalId, storeId, item.id, reqQty);
              suggestedBatches = fefo.batches;
            } catch {
              suggestedBatches = [];
            }
          }
        }

        return {
          id: ord.id,
          prescriptionNo: ord.prescriptionNo,
          name: ord.name,
          drugCode: ord.drugCode,
          dose: ord.dose,
          doseUnit: ord.doseUnit,
          frequencyCode: ord.frequencyCode,
          route: ord.route,
          durationValue: ord.durationValue,
          durationUnit: ord.durationUnit,
          instruction: ord.instruction,
          orderKind: ord.orderKind,
          isStat: ord.orderKind === 'stat',
          substitutionOk: ord.substitutionOk,
          controlledDrug: ord.controlledDrug,
          pharmacyStatus: ord.pharmacyStatus ?? 'pending',
          pharmacyQuery: ord.pharmacyQuery,
          suppliedUntil: ord.suppliedUntil,
          suggestedBatches,
        };
      })
    );

    const patientAge = enc.patient.dob
      ? Math.floor((Date.now() - new Date(enc.patient.dob).getTime()) / (365.25 * 24 * 3600 * 1000))
      : undefined;

    result.push({
      encounterId: enc.id,
      patient: {
        id: enc.patient.id,
        name: enc.patient.fullName,
        mrn: enc.patient.patientNo,
        age: patientAge,
        gender: enc.patient.gender,
        mobile: enc.patient.mobile,
      },
      ward: {
        id: wardId,
        name: wardName,
        bed: bedName,
      },
      clinicalStrip: {
        allergies: patientAllergies,
        weight: obs.weight,
        renalAlert: obs.renalAlert,
        creatinine: obs.creatinine,
      },
      orders: enrichedOrders,
    });
  }

  return result;
}

/**
 * Pharmacist verifies an IPD medication order.
 */
export async function verifyOrder(
  hospitalId: string,
  input: VerifyOrderInput,
  actor: { sub: string; role: string }
) {
  const user = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  if (!hasValidClinicalRegistration(user?.profile as any)) {
    throw Object.assign(
      new Error('Valid Pharmacy Council registration number with future expiry required to verify orders.'),
      { status: 403, code: 'CREDENTIAL_INVALID' }
    );
  }

  const order = await prisma.medicationOrder.findFirstOrThrow({
    where: { id: input.orderId, hospitalId },
  });

  if (['stopped', 'discontinued', 'cancelled'].includes(order.status)) {
    throw Object.assign(new Error('Cannot verify an order that has been stopped by the doctor.'), {
      status: 400,
      code: 'MEDICATION_ORDER_STOPPED',
    });
  }

  const updated = await prisma.medicationOrder.update({
    where: { id: order.id },
    data: {
      pharmacyStatus: 'verified',
      pharmacyNote: input.note ?? 'Verified by pharmacist',
    },
  });

  await audit({
    hospitalId,
    userId: actor.sub,
    module: 'pharmacy',
    entityId: order.id,
    action: 'VERIFY_ORDER',
    oldValues: { pharmacyStatus: order.pharmacyStatus },
    newValues: { pharmacyStatus: 'verified' },
  });

  return updated;
}

/**
 * Pharmacist queries a medication order and raises an alert to the prescribing doctor.
 */
export async function queryOrder(
  hospitalId: string,
  input: QueryOrderInput,
  actor: { sub: string; role: string; name?: string }
) {
  const user = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  if (!hasValidClinicalRegistration(user?.profile as any)) {
    throw Object.assign(
      new Error('Valid Pharmacy Council registration number with future expiry required to query orders.'),
      { status: 403, code: 'CREDENTIAL_INVALID' }
    );
  }

  const order = await prisma.medicationOrder.findFirstOrThrow({
    where: { id: input.orderId, hospitalId },
  });

  const queryPayload = {
    question: input.question,
    by: actor.sub,
    byName: actor.name ?? 'Pharmacist',
    at: new Date().toISOString(),
  };

  const updated = await prisma.medicationOrder.update({
    where: { id: order.id },
    data: {
      pharmacyStatus: 'queried',
      pharmacyQuery: queryPayload as Prisma.InputJsonValue,
    },
  });

  // Raise alert to doctor
  await prisma.alert.create({
    data: {
      hospitalId,
      encounterId: order.encounterId,
      patientId: order.patientId,
      toUserId: order.prescriberId,
      alertType: 'pharmacy_query',
      level: 2,
      message: `Pharmacy Query on ${order.name}: "${input.question}" on prescription ${order.prescriptionNo}.`,
      status: 'open',
    },
  });

  await audit({
    hospitalId,
    userId: actor.sub,
    module: 'pharmacy',
    entityId: order.id,
    action: 'QUERY_ORDER',
    newValues: queryPayload,
  });

  return updated;
}

/**
 * Supplies IPD medication orders for an admitted patient (PART T4 Module 2).
 * Posts charges to running bill; NO bill or payment created.
 */
export async function supplyIpdOrders(
  hospitalId: string,
  input: SupplyIpdOrdersInput,
  actor: { sub: string; role: string }
) {
  // 1. Statutory registration check
  const user = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  if (!hasValidClinicalRegistration(user?.profile as any)) {
    throw Object.assign(
      new Error('Valid Pharmacy Council registration with future expiry required to supply ward medicines.'),
      { status: 403, code: 'CREDENTIAL_INVALID' }
    );
  }

  // 2. Fetch hospital setting for supply window hours
  const settingRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'pharmacy' } },
  });
  const pharmacyConfig = (settingRow?.value as Record<string, any>) ?? {};
  const supplyHours = input.supplyHours ?? pharmacyConfig.ipd_supply_hours ?? 24;

  // 3. Fetch orders and verify none are stopped
  const orderIds = input.lines.map((l) => l.orderId).filter(Boolean) as string[];
  const orders = await prisma.medicationOrder.findMany({
    where: { id: { in: orderIds }, hospitalId },
  });

  for (const ord of orders) {
    if (['stopped', 'discontinued', 'cancelled'].includes(ord.status)) {
      throw Object.assign(
        new Error(`Medication order "${ord.name}" was discontinued by the doctor and cannot be supplied.`),
        { status: 400, code: 'MEDICATION_ORDER_STOPPED' }
      );
    }
  }

  // 4. Fetch items to get rates, HSN, and names
  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, hospitalId },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  const dispenseNo = await getNextSequenceNumber(hospitalId, 'dispensation');

  // 5. Atomic supply transaction with concurrency locking
  return prisma.$transaction(async (tx) => {
    // A. Concurrency locking & stock check inside transaction
    for (const line of input.lines) {
      await lockAndVerifyStock(tx, hospitalId, input.storeId, line.itemId, line.batchNo, line.qty);
    }

    // Build dispensation lines
    const dispLines = input.lines.map((line) => {
      const item = itemMap.get(line.itemId);
      const mrp = line.mrp ?? 0;
      const purchaseRate = line.purchaseRate ?? 0;
      const lineTotal = Number((line.qty * mrp).toFixed(2));

      return {
        orderId: line.orderId ?? null,
        itemId: line.itemId,
        itemCode: item?.code ?? '',
        itemName: item?.name ?? '',
        batchNo: line.batchNo,
        qty: line.qty,
        rate: mrp,
        mrp,
        purchaseRate,
        lineTotal,
      };
    });

    // B. Insert Dispensation
    const dispensation = await tx.dispensation.create({
      data: {
        hospitalId,
        dispenseNo,
        kind: input.isStat ? 'stat' : 'ipd_supply',
        storeId: input.storeId,
        patientId: input.patientId,
        encounterId: input.encounterId,
        lines: dispLines as Prisma.InputJsonValue,
        chargesPosted: true,
        status: 'completed',
        dispensedBy: actor.sub,
      },
    });

    // C. Insert StockMovements (ipd_issue_out)
    for (const dl of dispLines) {
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: dl.itemId,
          locationId: input.storeId,
          batchNo: dl.batchNo,
          qty: new Prisma.Decimal(-dl.qty), // Negative: issue out
          rate: new Prisma.Decimal(dl.mrp),
          mrp: new Prisma.Decimal(dl.mrp),
          purchaseRate: new Prisma.Decimal(dl.purchaseRate),
          movementType: 'ipd_issue_out',
          referenceType: 'dispensation',
          referenceId: dispensation.id,
          reason: `IPD Ward Supply: ${dispensation.dispenseNo}`.slice(0, 60),
          createdBy: actor.sub,
        },
      });
    }

    // D. Post Charges to Running Bill (status 'unbilled', no payment at pharmacy)
    const charges: any[] = [];
    for (let idx = 0; idx < dispLines.length; idx++) {
      const dl = dispLines[idx];
      const item = itemMap.get(dl.itemId);
      const gstPercent = Number(item?.gstPercent ?? 0);
      const gross = dl.lineTotal;
      const net = gross;

      const charge = await tx.charge.create({
        data: {
          hospitalId,
          encounterId: input.encounterId,
          patientId: input.patientId,
          sourceType: 'pharmacy',
          sourceId: dispensation.id,
          sourceRef: String(idx),
          serviceCode: dl.itemCode,
          serviceName: dl.itemName,
          serviceDate: new Date(),
          qty: new Prisma.Decimal(dl.qty),
          rate: new Prisma.Decimal(dl.mrp),
          gross: new Prisma.Decimal(gross),
          net: new Prisma.Decimal(net),
          patientShare: new Prisma.Decimal(net),
          payerShare: new Prisma.Decimal(0),
          gstPercent: new Prisma.Decimal(gstPercent),
          status: 'unbilled',
          postedBy: actor.sub,
        },
      });
      charges.push(charge);
    }

    // E. Update MedicationOrders: pharmacyStatus = 'dispensed', suppliedUntil = now + supplyHours
    const suppliedUntil = new Date(Date.now() + supplyHours * 3600 * 1000);
    if (orderIds.length > 0) {
      await tx.medicationOrder.updateMany({
        where: { id: { in: orderIds }, hospitalId },
        data: {
          pharmacyStatus: 'dispensed',
          suppliedUntil,
        },
      });
    }

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: dispensation.id,
      action: input.isStat ? 'DISPENSE_STAT' : 'DISPENSE_IPD_SUPPLY',
      newValues: {
        dispenseNo: dispensation.dispenseNo,
        encounterId: input.encounterId,
        chargesCount: charges.length,
      },
    });

    return {
      dispensation,
      chargesCount: charges.length,
      charges,
      suppliedUntil,
    };
  }, { maxWait: 20000, timeout: 30000 });
}

/**
 * Retrieves the Ward Indents (Requisitions) queue.
 */
export async function getWardIndentsQueue(hospitalId: string, storeId: string) {
  return prisma.stockDocument.findMany({
    where: {
      hospitalId,
      toLocationId: storeId,
      docType: 'requisition',
      status: { in: ['submitted', 'approved', 'draft'] },
    },
    include: {
      fromLocation: true, // Ward location
    },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Fulfills a ward indent (PART T4 Module 2).
 * Handles both patient-specific medicines and ward floor-stock bulk replenishment.
 */
export async function fulfillWardIndent(
  hospitalId: string,
  input: FulfillWardIndentInput,
  actor: { sub: string; role: string }
) {
  const user = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  if (!hasValidClinicalRegistration(user?.profile as any)) {
    throw Object.assign(
      new Error('Valid Pharmacy Council registration with future expiry required to fulfill indents.'),
      { status: 403, code: 'CREDENTIAL_INVALID' }
    );
  }

  const indent = await prisma.stockDocument.findFirstOrThrow({
    where: { id: input.indentId, hospitalId, docType: 'requisition' },
    include: { fromLocation: true },
  });

  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, hospitalId },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  return prisma.$transaction(async (tx) => {
    // Concurrency locking & stock check inside transaction
    for (const line of input.lines) {
      await lockAndVerifyStock(tx, hospitalId, input.storeId, line.itemId, line.batchNo, line.qty);
    }

    const isPatientSpecific = Boolean((indent.lines as any[])?.some((l) => l.patientId));
    let dispensation: any = null;

    if (isPatientSpecific) {
      // Patient-specific ward indent -> Post charges to patient running bill
      const firstLine = (indent.lines as any[])[0];
      const patientId = firstLine?.patientId;
      const encounterId = firstLine?.encounterId;

      const dispenseNo = await getNextSequenceNumber(hospitalId, 'dispensation');
      const dispLines = input.lines.map((line) => {
        const item = itemMap.get(line.itemId);
        const mrp = line.mrp ?? 0;
        return {
          itemId: line.itemId,
          itemCode: item?.code ?? '',
          itemName: item?.name ?? '',
          batchNo: line.batchNo,
          qty: line.qty,
          rate: mrp,
          mrp,
          lineTotal: Number((line.qty * mrp).toFixed(2)),
        };
      });

      dispensation = await tx.dispensation.create({
        data: {
          hospitalId,
          dispenseNo,
          kind: 'ward_indent',
          storeId: input.storeId,
          patientId,
          encounterId,
          stockDocumentId: indent.id,
          lines: dispLines as Prisma.InputJsonValue,
          chargesPosted: true,
          status: 'completed',
          dispensedBy: actor.sub,
        },
      });

      // Post charges
      for (let idx = 0; idx < dispLines.length; idx++) {
        const dl = dispLines[idx];
        await tx.charge.create({
          data: {
            hospitalId,
            encounterId,
            patientId,
            sourceType: 'pharmacy',
            sourceId: dispensation.id,
            sourceRef: String(idx),
            serviceCode: dl.itemCode,
            serviceName: dl.itemName,
            serviceDate: new Date(),
            qty: new Prisma.Decimal(dl.qty),
            rate: new Prisma.Decimal(dl.mrp),
            gross: new Prisma.Decimal(dl.lineTotal),
            net: new Prisma.Decimal(dl.lineTotal),
            patientShare: new Prisma.Decimal(dl.lineTotal),
            status: 'unbilled',
            postedBy: actor.sub,
          },
        });
      }

      // Stock movement: issue out
      for (const dl of dispLines) {
        await tx.stockMovement.create({
          data: {
            hospitalId,
            itemId: dl.itemId,
            locationId: input.storeId,
            batchNo: dl.batchNo,
            qty: new Prisma.Decimal(-dl.qty),
            rate: new Prisma.Decimal(dl.mrp),
            movementType: 'ipd_issue_out',
            referenceType: 'dispensation',
            referenceId: dispensation.id,
            reason: `Ward Indent ${indent.docNo}`.slice(0, 60),
            createdBy: actor.sub,
          },
        });
      }
    } else {
      // Floor stock bulk replenishment: transfer from pharmacy to ward location
      const wardLocationId = indent.fromLocationId;
      if (!wardLocationId) {
        throw Object.assign(new Error('Indent missing fromLocation (ward store).'), {
          status: 400,
          code: 'INVALID_INDENT',
        });
      }

      for (const line of input.lines) {
        const rate = line.mrp ?? 0;

        // Issue out from pharmacy store
        await tx.stockMovement.create({
          data: {
            hospitalId,
            itemId: line.itemId,
            locationId: input.storeId,
            batchNo: line.batchNo,
            qty: new Prisma.Decimal(-line.qty),
            rate: new Prisma.Decimal(rate),
            movementType: 'ward_indent_out',
            referenceType: 'stock_document',
            referenceId: indent.id,
            reason: `Ward Stock Indent: ${indent.docNo}`.slice(0, 60),
            createdBy: actor.sub,
          },
        });

        // Transfer into ward store
        await tx.stockMovement.create({
          data: {
            hospitalId,
            itemId: line.itemId,
            locationId: wardLocationId,
            batchNo: line.batchNo,
            qty: new Prisma.Decimal(line.qty),
            rate: new Prisma.Decimal(rate),
            movementType: 'transfer_in',
            referenceType: 'stock_document',
            referenceId: indent.id,
            reason: `Ward Floor Stock Received: ${indent.docNo}`.slice(0, 60),
            createdBy: actor.sub,
          },
        });
      }
    }

    // Mark indent posted
    const updatedIndent = await tx.stockDocument.update({
      where: { id: indent.id },
      data: {
        status: 'posted',
        updatedBy: actor.sub,
      },
    });

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: indent.id,
      action: 'FULFILL_WARD_INDENT',
      newValues: { isPatientSpecific, status: 'posted' },
    });

    return {
      indent: updatedIndent,
      dispensation,
      isPatientSpecific,
    };
  });
}

/**
 * Dispenses discharge medicines.
 * Supports both 'ipd_final_bill' (posted to running bill) and 'pay_at_pharmacy' (billed and paid at pharmacy).
 */
export async function dispenseDischargeMedications(
  hospitalId: string,
  input: DispenseDischargeInput,
  actor: { sub: string; role: string; name?: string }
) {
  // 1. Setting check
  const settingRow = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'pharmacy' } },
  });
  const pharmacyConfig = (settingRow?.value as Record<string, any>) ?? {};
  const billingMode = pharmacyConfig.discharge_meds_billing ?? 'ipd_final_bill';

  if (billingMode === 'pay_at_pharmacy') {
    // Collect payment and generate pharmacy bill
    if (!input.payments || input.payments.length === 0) {
      throw Object.assign(
        new Error('Payment required at pharmacy counter for discharge medicines under hospital policy.'),
        { status: 400, code: 'PAYMENT_REQUIRED' }
      );
    }

    return executeSale(
      hospitalId,
      {
        kind: 'staff',
        storeId: input.storeId,
        counterId: input.counterId,
        patientId: input.patientId,
        encounterId: input.encounterId,
        prescriptionNo: input.prescriptionNo,
        lines: input.lines,
        payments: input.payments,
      },
      actor
    );
  }

  // Otherwise: 'ipd_final_bill' -> post charges to patient running bill (sourceRef: 'discharge')
  const user = await prisma.user.findFirst({ where: { id: actor.sub, hospitalId } });
  if (!hasValidClinicalRegistration(user?.profile as any)) {
    throw Object.assign(
      new Error('Valid Pharmacy Council registration with future expiry required to dispense discharge medicines.'),
      { status: 403, code: 'CREDENTIAL_INVALID' }
    );
  }

  const itemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const items = await prisma.item.findMany({
    where: { id: { in: itemIds }, hospitalId },
  });
  const itemMap = new Map(items.map((i) => [i.id, i]));

  return prisma.$transaction(async (tx) => {
    // Concurrency locking & stock check inside transaction
    for (const line of input.lines) {
      await lockAndVerifyStock(tx, hospitalId, input.storeId, line.itemId, line.batchNo, line.qty);
    }

    const dispenseNo = await getNextSequenceNumber(hospitalId, 'dispensation');

    const dispLines = input.lines.map((line) => {
      const item = itemMap.get(line.itemId);
      const mrp = line.mrp ?? 0;
      return {
        itemId: line.itemId,
        itemCode: item?.code ?? '',
        itemName: item?.name ?? '',
        batchNo: line.batchNo,
        qty: line.qty,
        rate: mrp,
        mrp,
        lineTotal: Number((line.qty * mrp).toFixed(2)),
      };
    });

    const dispensation = await tx.dispensation.create({
      data: {
        hospitalId,
        dispenseNo,
        kind: 'discharge',
        storeId: input.storeId,
        patientId: input.patientId,
        encounterId: input.encounterId,
        prescriptionNo: input.prescriptionNo ?? null,
        lines: dispLines as Prisma.InputJsonValue,
        chargesPosted: true,
        status: 'completed',
        dispensedBy: actor.sub,
      },
    });

    // Stock movements
    for (const dl of dispLines) {
      await tx.stockMovement.create({
        data: {
          hospitalId,
          itemId: dl.itemId,
          locationId: input.storeId,
          batchNo: dl.batchNo,
          qty: new Prisma.Decimal(-dl.qty),
          rate: new Prisma.Decimal(dl.mrp),
          movementType: 'sale_out',
          referenceType: 'dispensation',
          referenceId: dispensation.id,
          reason: `Discharge Supply: ${dispensation.dispenseNo}`.slice(0, 60),
          createdBy: actor.sub,
        },
      });
    }

    // Post charges with source_ref: 'discharge'
    for (let idx = 0; idx < dispLines.length; idx++) {
      const dl = dispLines[idx];
      await tx.charge.create({
        data: {
          hospitalId,
          encounterId: input.encounterId,
          patientId: input.patientId,
          sourceType: 'pharmacy',
          sourceId: dispensation.id,
          sourceRef: 'discharge',
          serviceCode: dl.itemCode,
          serviceName: dl.itemName,
          serviceDate: new Date(),
          qty: new Prisma.Decimal(dl.qty),
          rate: new Prisma.Decimal(dl.mrp),
          gross: new Prisma.Decimal(dl.lineTotal),
          net: new Prisma.Decimal(dl.lineTotal),
          patientShare: new Prisma.Decimal(dl.lineTotal),
          status: 'unbilled',
          postedBy: actor.sub,
        },
      });
    }

    // Update encounter discharge milestones
    const enc = await tx.encounter.findUnique({
      where: { id: input.encounterId },
      select: { discharge: true },
    });
    if (enc) {
      const curDischarge = (enc.discharge as Record<string, any>) || {};
      const curMilestones = curDischarge.milestones || {};
      await tx.encounter.update({
        where: { id: input.encounterId },
        data: {
          discharge: {
            ...curDischarge,
            milestones: {
              ...curMilestones,
              discharge_medicines_dispensed: true,
              discharge_medicines_dispensed_at: new Date().toISOString(),
            },
          },
        },
      });
    }

    await audit({
      hospitalId,
      userId: actor.sub,
      module: 'pharmacy',
      entityId: dispensation.id,
      action: 'DISPENSE_DISCHARGE',
      newValues: { dispenseNo: dispensation.dispenseNo, billingMode: 'ipd_final_bill' },
    });

    return {
      dispensation,
      billingMode: 'ipd_final_bill',
      chargesPosted: true,
    };
  });
}

/**
 * Retrieves the pending Discharge Medications queue for preparing take-home packs.
 */
export async function getDischargeMedicinesQueue(
  hospitalId: string,
  query?: { search?: string; status?: string }
) {
  const encounters = await prisma.encounter.findMany({
    where: {
      hospitalId,
      status: { in: ['admitted', 'in_consultation', 'open'] },
      encounterType: { in: ['ipd', 'emergency'] },
    },
    include: {
      patient: true,
      currentBed: { include: { parent: true } },
      medicationOrders: {
        where: {
          context: { in: ['discharge', 'ipd'] },
          status: { in: ['active', 'signed'] },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  const queue: any[] = [];
  for (const enc of encounters) {
    const dischargeOrders = enc.medicationOrders.filter(
      (o) =>
        o.context === 'discharge' ||
        (o as any).isDischargeMed === true ||
        o.prescriptionNo.startsWith('DIS-') ||
        o.prescriptionNo.startsWith('RX-DIS-')
    );

    if (dischargeOrders.length === 0) continue;

    if (query?.search) {
      const s = query.search.toLowerCase().trim();
      const matchPatient =
        enc.patient.fullName.toLowerCase().includes(s) ||
        enc.patient.patientNo.toLowerCase().includes(s);
      const matchRx = dischargeOrders.some((o) => o.prescriptionNo.toLowerCase().includes(s));
      if (!matchPatient && !matchRx) continue;
    }

    queue.push({
      encounterId: enc.id,
      encounterNo: enc.encounterNo,
      patient: {
        id: enc.patient.id,
        name: enc.patient.fullName,
        uhid: enc.patient.patientNo,
        gender: enc.patient.gender,
        dob: enc.patient.dob,
      },
      bed: enc.currentBed?.name ?? 'Unassigned Bed',
      ward: enc.currentBed?.parent?.name ?? 'Ward',
      dischargeOrders: dischargeOrders.map((o) => ({
        id: o.id,
        prescriptionNo: o.prescriptionNo,
        name: o.name,
        drugCode: o.drugCode,
        dose: o.dose,
        frequencyCode: o.frequencyCode,
        route: o.route,
        quantity: o.quantity,
        pharmacyStatus: o.pharmacyStatus,
      })),
    });
  }

  return queue;
}
