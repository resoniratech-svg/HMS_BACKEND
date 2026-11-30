import { prisma } from '../../../../db/prisma';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import PDFDocument from 'pdfkit';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import {
  getBedBoardCore,
  reserveBedCore,
  cancelBedReservationCore,
  receiveBedCore,
  transferBedCore,
  releaseBedCore,
} from '../../core/bed-flow.core';
import { recordPaymentCore, PaymentSplit } from '../../core/payments.core';
import { getIpdDepositBalance } from '../billing/billing.service';
import {
  AdmitPatientInput,
  ReserveBedInput,
  TransferBedInput,
  ReleaseBedInput,
  BedBoardQueryInput,
} from './admissions.schemas';

/**
 * Retrieves the live Bed Board with category stats and visual status (Module 8a)
 */
export async function getLiveBedBoard(hospitalId: string, filter: BedBoardQueryInput) {
  const beds = await getBedBoardCore(hospitalId, {
    wardId: filter.wardId,
    bedType: filter.bedType,
    status: filter.status,
    gender: filter.gender,
    branchId: filter.branchId,
  });

  // Calculate stats
  const stats = {
    total: beds.length,
    available: beds.filter((b) => b.bedStatus === 'available').length,
    occupied: beds.filter((b) => b.bedStatus === 'occupied').length,
    reserved: beds.filter((b) => b.bedStatus === 'reserved').length,
    cleaning: beds.filter((b) => b.bedStatus === 'cleaning').length,
    blocked: beds.filter((b) => b.bedStatus === 'blocked').length,
  };

  // Group by Ward / Room
  const wardMap = new Map<string, any>();

  for (const bed of beds) {
    const wardName = bed.ward?.name ?? 'General Wards';
    const wardKey = bed.ward?.id ?? 'default';

    if (!wardMap.has(wardKey)) {
      wardMap.set(wardKey, {
        wardId: bed.ward?.id ?? null,
        wardCode: bed.ward?.code ?? 'WARD',
        wardName,
        beds: [],
      });
    }

    wardMap.get(wardKey).beds.push(bed);
  }

  return {
    stats,
    wards: Array.from(wardMap.values()),
    allBeds: beds,
  };
}

/**
 * Admits a patient (IPD Number, Bed Allocation, Attendant Passes, Initial Deposit) (Module 8b)
 */
export async function admitPatient(
  hospitalId: string,
  input: AdmitPatientInput,
  actor: { sub: string; role: string; branchId?: string | null },
) {
  const patient = await prisma.patient.findFirstOrThrow({
    where: { id: input.patientId, hospitalId, status: { not: 'merged' } },
  });

  return prisma.$transaction(async (tx) => {
    // 1. Verify target bed availability
    const bed = await tx.location.findFirstOrThrow({
      where: { id: input.bedId, hospitalId, locationType: 'bed' },
    });

    if (bed.bedStatus !== 'available') {
      throw Object.assign(
        new Error(`Bed ${bed.code} is currently ${bed.bedStatus}. Only available beds can be allocated.`),
        { status: 409, code: 'BED_NOT_AVAILABLE' },
      );
    }

    // 2. Generate IPD Number
    const encounterNo = await getNextSequenceNumber(hospitalId, 'ipd');

    const now = new Date();

    // 3. Create IPD Encounter
    const encounter = await tx.encounter.create({
      data: {
        hospitalId,
        branchId: actor.branchId ?? null,
        patientId: patient.id,
        encounterType: input.encounterType,
        encounterNo,
        departmentId: input.departmentId ?? null,
        doctorUserId: input.doctorId,
        currentBedId: bed.id,
        admittedAt: now,
        status: 'admitted',
        queueStatus: 'completed',
        payer: input.payer as any,
        admission: {
          admissionType: input.admissionType,
          admissionReason: input.admissionReason,
          attendants: input.attendants,
          remarks: input.remarks,
          admittedBy: actor.sub,
        },
        createdBy: actor.sub,
      },
      include: {
        patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true } },
        doctorUser: { select: { id: true, name: true, employeeCode: true } },
        currentBed: { select: { id: true, code: true, name: true } },
      },
    });

    // 4. Update Bed to Occupied
    const updatedBed = await tx.location.update({
      where: { id: bed.id },
      data: {
        bedStatus: 'occupied',
        bedStatusAt: now,
      },
    });

    // 5. Create active encounter_locations record
    const allocation = await tx.encounterLocation.create({
      data: {
        hospitalId,
        encounterId: encounter.id,
        bedId: bed.id,
        status: 'occupied',
        occupiedAt: now,
        occupiedBy: actor.sub,
        reason: input.admissionReason,
      },
    });

    await audit({
      userId: actor.sub,
      hospitalId,
      action: 'hospital.patient.admitted',
      module: 'admissions',
      entityId: encounter.id,
      newValues: {
        encounterNo: encounter.encounterNo,
        patientId: patient.id,
        bedCode: bed.code,
        admissionType: input.admissionType,
      },
    });

    return {
      encounter,
      bed: updatedBed,
      allocation,
    };
  }).then(async (result) => {
    // 6. Handle Initial Deposit if requested
    let depositPayment: any = null;
    if (input.initialDeposit && input.initialDeposit.amount > 0) {
      depositPayment = await recordPaymentCore(
        hospitalId,
        {
          paymentType: 'deposit',
          encounterId: result.encounter.id,
          patientId: patient.id,
          amount: input.initialDeposit.amount,
          splits: input.initialDeposit.paymentSplits as PaymentSplit[],
          counterId: input.initialDeposit.counterId,
          ledgerId: input.initialDeposit.ledgerId,
          remarks: input.initialDeposit.remarks ?? 'Initial admission advance deposit',
        },
        actor.sub,
      );
    }

    return {
      encounter: result.encounter,
      bed: result.bed,
      allocation: result.allocation,
      depositPayment,
    };
  });
}

/**
 * Reserves a bed for an upcoming admission
 */
export async function reserveBed(hospitalId: string, input: ReserveBedInput, actorId: string) {
  return reserveBedCore(hospitalId, input.encounterId, input.bedId, actorId);
}

/**
 * Cancels a bed reservation
 */
export async function cancelBedReservation(hospitalId: string, encounterId: string, actorId: string) {
  return cancelBedReservationCore(hospitalId, encounterId, actorId);
}

/**
 * Confirms receipt / check-in into a reserved bed
 */
export async function receiveBed(hospitalId: string, bedId: string, actorId: string) {
  return receiveBedCore(hospitalId, bedId, actorId);
}

/**
 * Transfers a patient to another bed (Module 8c & Rule 9)
 */
export async function transferBed(
  hospitalId: string,
  input: TransferBedInput,
  actorId: string,
) {
  return transferBedCore(hospitalId, input.encounterId, input.targetBedId, input.reason, actorId);
}

/**
 * Retrieves the discharge clearance checklist (Module 8d)
 */
export async function getDischargeChecklist(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: {
      patient: { select: { id: true, patientNo: true, fullName: true, mobile: true, gender: true } },
      currentBed: { select: { id: true, code: true, name: true, locationType: true } },
      doctorUser: { select: { id: true, name: true } },
      bills: {
        where: { billType: 'ipd_final' },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  // 1. Check pending active orders
  const activeOrders = await prisma.serviceOrder.findMany({
    where: {
      hospitalId,
      encounterId,
      status: { in: ['placed', 'in_progress'] },
    },
    select: { id: true, orderNo: true, serviceName: true, orderType: true, status: true },
  });

  // 2. Check final bill settlement
  const finalBill = encounter.bills[0] ?? null;
  const isBillSettled = finalBill && (finalBill.status === 'settled' || finalBill.status === 'paid' || finalBill.status === 'credit');

  // Check if credit discharge approved
  const creditApproval = await prisma.approval.findFirst({
    where: {
      hospitalId,
      sourceType: 'encounter',
      sourceId: encounterId,
      approvalType: 'credit_discharge',
      status: 'approved',
    },
  });

  // 3. Deposit summary
  const deposits = await getIpdDepositBalance(hospitalId, encounterId);

  const readyForRelease = activeOrders.length === 0 && (Boolean(isBillSettled) || Boolean(creditApproval));

  return {
    encounter: {
      id: encounter.id,
      encounterNo: encounter.encounterNo,
      status: encounter.status,
      admittedAt: encounter.admittedAt,
      doctor: encounter.doctorUser,
      currentBed: encounter.currentBed,
      patient: encounter.patient,
      payer: encounter.payer,
    },
    checklist: {
      pendingOrdersCount: activeOrders.length,
      pendingOrders: activeOrders,
      finalBillGenerated: Boolean(finalBill),
      finalBillNo: finalBill?.billNo ?? null,
      finalBillStatus: finalBill?.status ?? null,
      finalBillLocked: finalBill?.locked ?? false,
      isBillSettled: Boolean(isBillSettled),
      creditDischargeApproved: Boolean(creditApproval),
      deposits,
      readyForRelease,
    },
  };
}

/**
 * Releases bed upon discharge settlement (Module 8d, Rule 8 & Rule 9)
 */
export async function releaseBedAndDischarge(
  hospitalId: string,
  input: ReleaseBedInput,
  actor: { sub: string; role: string },
) {
  // Pre-discharge verification (Rule 8)
  const checklist = await getDischargeChecklist(hospitalId, input.encounterId);
  if (!checklist.checklist.readyForRelease) {
    throw Object.assign(
      new Error(
        'Bed release is strictly blocked until all pending orders are cleared and final bill is settled (Rule 8)',
      ),
      {
        status: 400,
        code: 'UNSETTLED_BILL_RELEASE_BLOCKED',
        details: checklist.checklist,
      },
    );
  }

  // Release bed and trigger housekeeping (Rule 9)
  const cleaningResult = await releaseBedCore(hospitalId, input.encounterId, actor.sub);

  // Update encounter discharge details
  await prisma.encounter.update({
    where: { id: input.encounterId },
    data: {
      discharge: {
        releasedBy: actor.sub,
        clearanceNotes: input.clearanceNotes,
        gatePassIssued: input.gatePassIssued,
        attendantPassesReturned: input.attendantPassesReturned,
        dischargedAt: new Date().toISOString(),
      },
    },
  });

  return {
    discharged: true,
    cleaningTask: cleaningResult.task,
    bed: cleaningResult.bed,
  };
}

/**
 * Marks a bed cleaning as complete, returning it to available status
 */
export async function markBedCleaningDone(hospitalId: string, bedId: string, actorId: string) {
  const bed = await prisma.location.findFirstOrThrow({
    where: { id: bedId, hospitalId, locationType: 'bed' },
  });

  const updatedBed = await prisma.location.update({
    where: { id: bed.id },
    data: {
      bedStatus: 'available',
      bedStatusAt: new Date(),
    },
  });

  // Complete any active cleaning task for this bed
  await prisma.task.updateMany({
    where: {
      hospitalId,
      locationId: bed.id,
      taskType: 'bed_cleaning',
      status: { in: ['pending', 'in_progress'] },
    },
    data: {
      status: 'done',
      completedAt: new Date(),
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.bed.cleaned',
    module: 'admissions',
    entityId: bed.id,
    newValues: { bedCode: bed.code, status: 'available' },
  });

  return updatedBed;
}

/**
 * Blocks a bed from admissions / reservations
 */
export async function blockBed(hospitalId: string, bedId: string, reason: string, actorId: string) {
  const bed = await prisma.location.findFirstOrThrow({
    where: { id: bedId, hospitalId, locationType: 'bed' },
  });

  if (bed.bedStatus === 'occupied') {
    throw Object.assign(
      new Error('Cannot block an occupied bed. Discharge or transfer the patient first.'),
      { status: 400, code: 'OCCUPIED_BED_BLOCK_DENIED' },
    );
  }

  const updatedBed = await prisma.location.update({
    where: { id: bed.id },
    data: {
      bedStatus: 'blocked',
      blockReason: reason.slice(0, 30),
      bedStatusAt: new Date(),
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.bed.blocked',
    module: 'admissions',
    entityId: bed.id,
    newValues: { bedCode: bed.code, status: 'blocked', reason },
  });

  return updatedBed;
}

/**
 * Unblocks a bed, returning it to available status
 */
export async function unblockBed(hospitalId: string, bedId: string, actorId: string) {
  const bed = await prisma.location.findFirstOrThrow({
    where: { id: bedId, hospitalId, locationType: 'bed' },
  });

  const updatedBed = await prisma.location.update({
    where: { id: bed.id },
    data: {
      bedStatus: 'available',
      blockReason: null,
      bedStatusAt: new Date(),
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.bed.unblocked',
    module: 'admissions',
    entityId: bed.id,
    newValues: { bedCode: bed.code, status: 'available' },
  });

  return updatedBed;
}

/**
 * Formats printable admission sheet and attendant passes (Module 8b)
 */
export async function getAdmissionPrintData(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: {
      patient: true,
      doctorUser: { select: { id: true, name: true, employeeCode: true } },
      department: { select: { id: true, name: true, code: true } },
      currentBed: {
        select: {
          id: true,
          code: true,
          name: true,
          parent: { select: { name: true, parent: { select: { name: true } } } },
        },
      },
    },
  });

  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    select: { name: true, phone: true, email: true, addressLine1: true, city: true, logoUrl: true },
  });

  const admissionData = (encounter.admission as any) || {};

  return {
    hospital,
    encounter: {
      id: encounter.id,
      ipdNumber: encounter.encounterNo,
      admittedAt: encounter.admittedAt,
      doctor: encounter.doctorUser,
      department: encounter.department,
      ward: encounter.currentBed?.parent?.parent?.name ?? 'Ward',
      room: encounter.currentBed?.parent?.name ?? 'Room',
      bedCode: encounter.currentBed?.code ?? 'Bed',
      payer: encounter.payer,
      admissionType: admissionData.admissionType ?? 'planned',
      admissionReason: admissionData.admissionReason ?? '',
      attendants: admissionData.attendants ?? [],
    },
    patient: {
      id: encounter.patient.id,
      patientNo: encounter.patient.patientNo,
      fullName: encounter.patient.fullName,
      gender: encounter.patient.gender,
      dob: encounter.patient.dob,
      mobile: encounter.patient.mobile,
      city: encounter.patient.city,
      bloodGroup: encounter.patient.bloodGroup,
    },
    printedAt: new Date().toISOString(),
  };
}

/**
 * Formats printable discharge clearance slip and gate pass (Module 8d)
 */
export async function getDischargePrintData(hospitalId: string, encounterId: string) {
  const encounter = await prisma.encounter.findFirstOrThrow({
    where: { id: encounterId, hospitalId },
    include: {
      patient: true,
      doctorUser: { select: { name: true, employeeCode: true } },
      department: { select: { name: true } },
      bills: { where: { billType: 'ipd_final' } },
    },
  });

  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    select: { name: true, phone: true, email: true, addressLine1: true, city: true, logoUrl: true },
  });

  const finalBill = encounter.bills[0] ?? null;
  const dischargeData = (encounter.discharge as any) || {};

  return {
    hospital,
    gatePass: {
      gatePassNo: `GP-${encounter.encounterNo}`,
      ipdNumber: encounter.encounterNo,
      patientNo: encounter.patient.patientNo,
      patientName: encounter.patient.fullName,
      gender: encounter.patient.gender,
      admittedAt: encounter.admittedAt,
      dischargedAt: encounter.dischargedAt,
      doctorName: encounter.doctorUser?.name,
      departmentName: encounter.department?.name,
      finalBillNo: finalBill?.billNo,
      finalBillStatus: finalBill?.status,
      clearanceNotes: dischargeData.clearanceNotes,
      gatePassIssued: dischargeData.gatePassIssued ?? true,
      attendantPassesReturned: dischargeData.attendantPassesReturned ?? true,
      issuedAt: new Date().toISOString(),
    },
  };
}

function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return 'N/A';
  const dt = new Date(d);
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function calculateAge(dob: Date | string | null | undefined): string {
  if (!dob) return 'N/A';
  const birth = new Date(dob);
  const diff = Date.now() - birth.getTime();
  const ageDate = new Date(diff);
  const years = Math.abs(ageDate.getUTCFullYear() - 1970);
  return `${years} Yrs`;
}

/**
 * Generates an Inpatient (IPD) Admission Form & Attendant Pass in PDF format
 */
export async function generateAdmissionFormPdf(hospitalId: string, encounterId: string): Promise<Buffer> {
  const data = await getAdmissionPrintData(hospitalId, encounterId);

  return new Promise<Buffer>((resolve, reject) => {
    // Standard A4: 595.28 x 841.89 points
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const left = 36;
    const width = 523;

    // Hospital Header Banner
    doc.rect(left, 36, width, 55).fill('#0f172a');
    doc.font('Helvetica-Bold').fillColor('#ffffff').fontSize(16).text(data.hospital.name, left + 15, 48);
    const hospitalContact = [
      data.hospital.addressLine1,
      data.hospital.city,
      data.hospital.phone ? `Phone: ${data.hospital.phone}` : null,
      data.hospital.email ? `Email: ${data.hospital.email}` : null,
    ].filter(Boolean).join(' | ');
    doc.font('Helvetica').fontSize(8).fillColor('#94a3b8').text(hospitalContact, left + 15, 70);

    // Form Title
    doc.rect(left, 96, width, 22).fill('#1d4ed8');
    doc.font('Helvetica-Bold').fillColor('#ffffff').fontSize(11).text('INPATIENT (IPD) ADMISSION RECORD & CONSENT FORM', left, 102, { align: 'center', width });

    // Section 1: Admission & Patient Details Box
    doc.rect(left, 125, width, 140).stroke('#cbd5e1');

    const col1X = left + 15;
    const col2X = left + 270;
    let y = 135;

    doc.fontSize(9).font('Helvetica').fillColor('#475569');

    doc.text('IPD Number:', col1X, y);
    doc.font('Helvetica-Bold').fillColor('#0f172a').text(data.encounter.ipdNumber, col1X + 80, y);
    doc.font('Helvetica').fillColor('#475569').text('Admission Date:', col2X, y);
    doc.fillColor('#0f172a').text(formatDateTime(data.encounter.admittedAt), col2X + 85, y);

    y += 18;
    doc.fillColor('#475569').text('UHID / MRN:', col1X, y);
    doc.font('Helvetica-Bold').fillColor('#0f172a').text(data.patient.patientNo, col1X + 80, y);
    doc.font('Helvetica').fillColor('#475569').text('Admission Type:', col2X, y);
    doc.fillColor('#0f172a').text(String(data.encounter.admissionType).toUpperCase(), col2X + 85, y);

    y += 18;
    doc.fillColor('#475569').text('Patient Name:', col1X, y);
    doc.font('Helvetica-Bold').fillColor('#0f172a').text(data.patient.fullName, col1X + 80, y);
    doc.font('Helvetica').fillColor('#475569').text('Admitting Doctor:', col2X, y);
    doc.fillColor('#0f172a').text(data.encounter.doctor?.name ? `${data.encounter.doctor.name} (${data.encounter.doctor.employeeCode || 'Consultant'})` : 'Attending Staff', col2X + 85, y);

    y += 18;
    doc.fillColor('#475569').text('Age / Gender:', col1X, y);
    doc.fillColor('#0f172a').text(`${calculateAge(data.patient.dob)} / ${String(data.patient.gender).toUpperCase()}`, col1X + 80, y);
    doc.fillColor('#475569').text('Department:', col2X, y);
    doc.fillColor('#0f172a').text(data.encounter.department?.name || 'General Medicine', col2X + 85, y);

    y += 18;
    doc.fillColor('#475569').text('Contact Mobile:', col1X, y);
    doc.fillColor('#0f172a').text(data.patient.mobile || 'N/A', col1X + 80, y);
    doc.fillColor('#475569').text('Ward / Room:', col2X, y);
    doc.fillColor('#0f172a').text(`${data.encounter.ward} / ${data.encounter.room}`, col2X + 85, y);

    y += 18;
    doc.fillColor('#475569').text('City / Area:', col1X, y);
    doc.fillColor('#0f172a').text(data.patient.city || 'N/A', col1X + 80, y);
    doc.fillColor('#475569').text('Assigned Bed:', col2X, y);
    doc.font('Helvetica-Bold').fillColor('#1d4ed8').text(data.encounter.bedCode, col2X + 85, y);

    y += 18;
    doc.font('Helvetica').fillColor('#475569').text('Blood Group:', col1X, y);
    doc.fillColor('#0f172a').text(data.patient.bloodGroup || 'Not Recorded', col1X + 80, y);
    doc.fillColor('#475569').text('Billing / Payer:', col2X, y);
    doc.fillColor('#0f172a').text(String((data.encounter.payer as any)?.type || 'Cash / Self Pay').toUpperCase(), col2X + 85, y);

    // Section 2: Clinical Reason / Diagnosis Box
    y = 275;
    doc.rect(left, y, width, 40).stroke('#cbd5e1');
    doc.font('Helvetica-Bold').fillColor('#1e293b').fontSize(8.5).text('Provisional Diagnosis / Reason for Admission:', col1X, y + 8);
    doc.font('Helvetica').fillColor('#334155').fontSize(9).text(data.encounter.admissionReason || 'Clinical evaluation and in-patient treatment as per consultant protocol.', col1X, y + 22, { width: width - 30 });

    // Section 3: Attendant / Guardian Details
    y = 325;
    doc.rect(left, y, width, 50).stroke('#cbd5e1');
    doc.font('Helvetica-Bold').fillColor('#1e293b').fontSize(8.5).text('Attendant / Next of Kin Details:', col1X, y + 8);
    const attendants = data.encounter.attendants;
    if (attendants && attendants.length > 0) {
      const attText = attendants.map((a: any) => `${a.name} (${a.relation || 'Relative'}) — Mobile: ${a.mobile || 'N/A'} — Passes: ${a.passCount || 1}`).join(' | ');
      doc.font('Helvetica').fillColor('#334155').fontSize(9).text(attText, col1X, y + 24, { width: width - 30 });
    } else {
      doc.font('Helvetica').fillColor('#334155').fontSize(9).text('No primary attendant recorded at time of admission.', col1X, y + 24);
    }

    // Section 4: Consent Declaration
    y = 385;
    doc.rect(left, y, width, 65).stroke('#cbd5e1');
    doc.font('Helvetica-Bold').fillColor('#1e293b').fontSize(8.5).text('Declaration & Informed Consent for Inpatient Care:', col1X, y + 8);
    const consentClause = 'I hereby give my informed consent for admission, medical evaluation, routine diagnostic investigations, and emergency treatment under the attending consultant and hospital clinical staff. I agree to abide by the hospital tariff schedules, bed charges, visiting rules, and attendant regulations.';
    doc.font('Helvetica').fillColor('#475569').fontSize(8).text(consentClause, col1X, y + 22, { width: width - 30 });

    // Section 5: Signature Blocks
    y = 475;
    doc.fontSize(8.5).fillColor('#0f172a');
    doc.moveTo(left + 15, y).lineTo(left + 155, y).stroke('#94a3b8');
    doc.text('Signature of Patient / Guardian', left + 15, y + 6);

    doc.moveTo(left + 185, y).lineTo(left + 335, y).stroke('#94a3b8');
    doc.text('Admitting Receptionist / Cashier', left + 185, y + 6);

    doc.moveTo(left + 365, y).lineTo(left + 505, y).stroke('#94a3b8');
    doc.text('Attending Medical Officer', left + 365, y + 6);

    // Section 6: Perforation / Cut Line for Attendant Pass
    y = 525;
    doc.dash(3, { space: 3 }).moveTo(left, y).lineTo(left + width, y).stroke('#94a3b8').undash();
    doc.fillColor('#64748b').fontSize(7.5).text('✂  - - - - - - - - - - - - - - - - - - - - - - - - - CUT HERE FOR ATTENDANT PASS - - - - - - - - - - - - - - - - - - - - - - - - -  ✂', left, y + 6, { align: 'center', width });

    // Section 7: Attendant Pass Card
    y = 548;
    doc.rect(left, y, width, 160).stroke('#1d4ed8');
    doc.rect(left, y, width, 24).fill('#1d4ed8');
    doc.font('Helvetica-Bold').fillColor('#ffffff').fontSize(10).text('HOSPITAL ATTENDANT / VISITOR PASS', left, y + 7, { align: 'center', width });

    let py = y + 34;
    doc.fontSize(8.5).font('Helvetica').fillColor('#475569');
    doc.text('Hospital:', col1X, py);
    doc.font('Helvetica-Bold').fillColor('#0f172a').text(data.hospital.name, col1X + 60, py);
    doc.font('Helvetica').fillColor('#475569').text('Visiting Hours:', col2X, py);
    doc.fillColor('#0f172a').text('10:00 AM - 12:00 PM | 05:00 PM - 07:00 PM', col2X + 75, py);

    py += 18;
    doc.fillColor('#475569').text('IPD Number:', col1X, py);
    doc.font('Helvetica-Bold').fillColor('#1d4ed8').text(data.encounter.ipdNumber, col1X + 60, py);
    doc.font('Helvetica').fillColor('#475569').text('Patient UHID:', col2X, py);
    doc.fillColor('#0f172a').text(data.patient.patientNo, col2X + 75, py);

    py += 18;
    doc.fillColor('#475569').text('Patient Name:', col1X, py);
    doc.font('Helvetica-Bold').fillColor('#0f172a').text(data.patient.fullName, col1X + 60, py);
    doc.font('Helvetica').fillColor('#475569').text('Bed / Ward:', col2X, py);
    doc.font('Helvetica-Bold').fillColor('#0f172a').text(`${data.encounter.bedCode} (${data.encounter.room})`, col2X + 75, py);

    py += 18;
    const primaryAtt = attendants && attendants[0] ? attendants[0] : null;
    doc.font('Helvetica').fillColor('#475569').text('Attendant:', col1X, py);
    doc.fillColor('#0f172a').text(primaryAtt ? `${primaryAtt.name} (${primaryAtt.relation || 'Relative'})` : 'Authorized Relative', col1X + 60, py);
    doc.fillColor('#475569').text('Pass Status:', col2X, py);
    doc.font('Helvetica-Bold').fillColor('#16a34a').text('AUTHORIZED (1 Person Only)', col2X + 75, py);

    py += 24;
    doc.rect(col1X, py, width - 30, 26).fill('#f1f5f9');
    doc.font('Helvetica').fillColor('#475569').fontSize(7.5).text('Notice: This pass must be visibly worn while inside inpatient wards. Only 1 visitor is allowed bedside at any time. Must be surrendered to the discharge desk prior to final gate pass issuance.', col1X + 8, py + 5, { width: width - 46 });

    // Footer info
    doc.fillColor('#94a3b8').fontSize(7).text(`Generated: ${formatDateTime(data.printedAt)} | Hospital Management Information System`, left, 725, { align: 'center', width });

    doc.end();
  });
}

/**
 * Generates an Inpatient (IPD) Admission Form & Attendant Pass in HTML printable format
 */
export async function generateAdmissionFormHtml(hospitalId: string, encounterId: string): Promise<string> {
  const data = await getAdmissionPrintData(hospitalId, encounterId);
  const attendants = data.encounter.attendants || [];
  const primaryAtt = attendants[0] || null;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Admission Form - ${data.encounter.ipdNumber}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; background: #f8fafc; padding: 20px; }
    .page { max-width: 800px; margin: 0 auto; background: #ffffff; padding: 30px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; border-radius: 8px; }
    .no-print-bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; padding: 12px 18px; background: #0f172a; color: #fff; border-radius: 6px; }
    .print-btn { background: #2563eb; color: #fff; border: none; padding: 8px 18px; font-size: 14px; font-weight: 600; border-radius: 4px; cursor: pointer; }
    .print-btn:hover { background: #1d4ed8; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 14px; }
    .hospital-name { font-size: 24px; font-weight: 700; color: #0f172a; }
    .hospital-meta { font-size: 12px; color: #64748b; margin-top: 4px; }
    .title-banner { background: #2563eb; color: #ffffff; text-align: center; padding: 8px; font-size: 14px; font-weight: 700; border-radius: 4px; margin-bottom: 16px; letter-spacing: 0.5px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 24px; border: 1px solid #cbd5e1; padding: 14px; border-radius: 6px; margin-bottom: 14px; }
    .field { display: flex; font-size: 13px; line-height: 1.5; }
    .label { width: 130px; color: #64748b; font-weight: 500; }
    .val { color: #0f172a; font-weight: 600; flex: 1; }
    .section-box { border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; margin-bottom: 14px; }
    .section-title { font-size: 12px; font-weight: 700; color: #475569; text-transform: uppercase; margin-bottom: 6px; }
    .section-text { font-size: 13px; color: #1e293b; line-height: 1.4; }
    .signatures { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 35px; margin-bottom: 25px; text-align: center; }
    .sig-line { border-top: 1px solid #94a3b8; padding-top: 6px; font-size: 12px; font-weight: 600; color: #334155; }
    .cut-line { text-align: center; margin: 25px 0 15px 0; border-top: 2px dashed #94a3b8; padding-top: 8px; font-size: 11px; color: #64748b; }
    .pass-card { border: 2px solid #2563eb; border-radius: 6px; overflow: hidden; }
    .pass-header { background: #2563eb; color: #fff; text-align: center; padding: 6px; font-size: 13px; font-weight: 700; }
    .pass-body { padding: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px 20px; font-size: 12px; }
    .pass-notice { background: #f1f5f9; padding: 8px; margin: 8px 12px 12px; border-radius: 4px; font-size: 11px; color: #475569; }
    @media print {
      body { background: #fff; padding: 0; }
      .page { border: none; box-shadow: none; padding: 0; }
      .no-print-bar { display: none; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="no-print-bar">
      <span>Hospital Inpatient Admission Record</span>
      <button class="print-btn" onclick="window.print()">🖨️ Print Document</button>
    </div>

    <div class="header">
      <div class="hospital-name">${data.hospital.name}</div>
      <div class="hospital-meta">
        ${[data.hospital.addressLine1, data.hospital.city, data.hospital.phone ? 'Phone: ' + data.hospital.phone : '', data.hospital.email ? 'Email: ' + data.hospital.email : ''].filter(Boolean).join(' | ')}
      </div>
    </div>

    <div class="title-banner">INPATIENT (IPD) ADMISSION RECORD & CONSENT FORM</div>

    <div class="grid">
      <div class="field"><span class="label">IPD Number:</span><span class="val" style="color: #2563eb;">${data.encounter.ipdNumber}</span></div>
      <div class="field"><span class="label">Admission Date:</span><span class="val">${formatDateTime(data.encounter.admittedAt)}</span></div>
      <div class="field"><span class="label">UHID / Patient ID:</span><span class="val">${data.patient.patientNo}</span></div>
      <div class="field"><span class="label">Admission Type:</span><span class="val">${String(data.encounter.admissionType).toUpperCase()}</span></div>
      <div class="field"><span class="label">Patient Name:</span><span class="val">${data.patient.fullName}</span></div>
      <div class="field"><span class="label">Admitting Doctor:</span><span class="val">${data.encounter.doctor?.name || 'Attending Staff'} (${data.encounter.doctor?.employeeCode || 'Consultant'})</span></div>
      <div class="field"><span class="label">Age / Gender:</span><span class="val">${calculateAge(data.patient.dob)} / ${String(data.patient.gender).toUpperCase()}</span></div>
      <div class="field"><span class="label">Department:</span><span class="val">${data.encounter.department?.name || 'General'}</span></div>
      <div class="field"><span class="label">Mobile Number:</span><span class="val">${data.patient.mobile || 'N/A'}</span></div>
      <div class="field"><span class="label">Ward / Room:</span><span class="val">${data.encounter.ward} / ${data.encounter.room}</span></div>
      <div class="field"><span class="label">City / Address:</span><span class="val">${data.patient.city || 'N/A'}</span></div>
      <div class="field"><span class="label">Assigned Bed:</span><span class="val" style="color: #2563eb;">${data.encounter.bedCode}</span></div>
      <div class="field"><span class="label">Blood Group:</span><span class="val">${data.patient.bloodGroup || 'Not Recorded'}</span></div>
      <div class="field"><span class="label">Billing / Payer:</span><span class="val">${String((data.encounter.payer as any)?.type || 'Cash').toUpperCase()}</span></div>
    </div>

    <div class="section-box">
      <div class="section-title">Provisional Diagnosis / Reason for Admission</div>
      <div class="section-text">${data.encounter.admissionReason || 'Clinical investigation and treatment under consultant care.'}</div>
    </div>

    <div class="section-box">
      <div class="section-title">Attendant / Next of Kin Details</div>
      <div class="section-text">
        ${attendants.length > 0 ? attendants.map((a: any) => `<strong>${a.name}</strong> (${a.relation || 'Relative'}) &mdash; Mobile: ${a.mobile || 'N/A'} &mdash; Visitor Passes: <strong>${a.passCount || 1}</strong>`).join('<br>') : 'No attendant details registered at admission.'}
      </div>
    </div>

    <div class="section-box">
      <div class="section-title">Informed Consent & Terms of Admission</div>
      <div class="section-text" style="font-size: 11px; color: #475569;">
        I hereby consent to admission, routine medical examinations, diagnostic tests, and nursing care under the direction of the attending doctor. I agree to abide by the hospital tariff schedules, bed charges, visiting rules, and room policies.
      </div>
    </div>

    <div class="signatures">
      <div class="sig-line">Signature of Patient / Guardian</div>
      <div class="sig-line">Admitting Receptionist / Cashier</div>
      <div class="sig-line">Attending Medical Officer</div>
    </div>

    <div class="cut-line">✂ &mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash; CUT HERE FOR ATTENDANT PASS &mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash;&mdash; ✂</div>

    <div class="pass-card">
      <div class="pass-header">HOSPITAL ATTENDANT / VISITOR PASS</div>
      <div class="pass-body">
        <div><strong>Hospital:</strong> ${data.hospital.name}</div>
        <div><strong>Visiting Hours:</strong> 10:00 AM - 12:00 PM | 05:00 PM - 07:00 PM</div>
        <div><strong>IPD Number:</strong> <span style="color:#2563eb; font-weight:700;">${data.encounter.ipdNumber}</span></div>
        <div><strong>UHID:</strong> ${data.patient.patientNo}</div>
        <div><strong>Patient Name:</strong> ${data.patient.fullName}</div>
        <div><strong>Bed / Ward:</strong> ${data.encounter.bedCode} (${data.encounter.room})</div>
        <div><strong>Attendant:</strong> ${primaryAtt ? primaryAtt.name + ' (' + (primaryAtt.relation || 'Relative') + ')' : 'Authorized Relative'}</div>
        <div><strong>Pass Status:</strong> <span style="color:#16a34a; font-weight:700;">AUTHORIZED (1 Attendant)</span></div>
      </div>
      <div class="pass-notice">
        Notice: This pass must be visibly worn inside hospital wards. Only 1 visitor is permitted bedside at any given time. Return to reception/discharge desk at time of discharge.
      </div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Generates a Discharge Gate Pass in PDF format
 */
export async function generateDischargeGatePassPdf(hospitalId: string, encounterId: string): Promise<Buffer> {
  const data = await getDischargePrintData(hospitalId, encounterId);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const left = 36;
    const width = 523;

    doc.rect(left, 36, width, 55).fill('#0f172a');
    doc.font('Helvetica-Bold').fillColor('#ffffff').fontSize(16).text(data.hospital.name, left + 15, 48);
    doc.font('Helvetica').fontSize(8).fillColor('#94a3b8').text(`${data.hospital.addressLine1 || ''} | Phone: ${data.hospital.phone || ''}`, left + 15, 70);

    doc.rect(left, 96, width, 24).fill('#059669');
    doc.font('Helvetica-Bold').fillColor('#ffffff').fontSize(11).text('PATIENT DISCHARGE CLEARANCE & GATE PASS', left, 103, { align: 'center', width });

    doc.rect(left, 128, width, 180).stroke('#cbd5e1');

    const col1X = left + 15;
    const col2X = left + 270;
    let y = 140;

    doc.fontSize(9).font('Helvetica').fillColor('#475569');
    doc.text('Gate Pass Number:', col1X, y);
    doc.font('Helvetica-Bold').fillColor('#059669').text(data.gatePass.gatePassNo, col1X + 90, y);
    doc.font('Helvetica').fillColor('#475569').text('Issue Date:', col2X, y);
    doc.fillColor('#0f172a').text(formatDateTime(data.gatePass.issuedAt), col2X + 85, y);

    y += 20;
    doc.fillColor('#475569').text('IPD Number:', col1X, y);
    doc.font('Helvetica-Bold').fillColor('#0f172a').text(data.gatePass.ipdNumber, col1X + 90, y);
    doc.font('Helvetica').fillColor('#475569').text('Patient UHID:', col2X, y);
    doc.fillColor('#0f172a').text(data.gatePass.patientNo, col2X + 85, y);

    y += 20;
    doc.fillColor('#475569').text('Patient Name:', col1X, y);
    doc.font('Helvetica-Bold').fillColor('#0f172a').text(data.gatePass.patientName, col1X + 90, y);
    doc.font('Helvetica').fillColor('#475569').text('Gender:', col2X, y);
    doc.fillColor('#0f172a').text(String(data.gatePass.gender).toUpperCase(), col2X + 85, y);

    y += 20;
    doc.fillColor('#475569').text('Admitted At:', col1X, y);
    doc.fillColor('#0f172a').text(formatDateTime(data.gatePass.admittedAt), col1X + 90, y);
    doc.fillColor('#475569').text('Discharged At:', col2X, y);
    doc.fillColor('#0f172a').text(formatDateTime(data.gatePass.dischargedAt), col2X + 85, y);

    y += 20;
    doc.fillColor('#475569').text('Consultant Doctor:', col1X, y);
    doc.fillColor('#0f172a').text(data.gatePass.doctorName || 'Attending Consultant', col1X + 90, y);
    doc.fillColor('#475569').text('Department:', col2X, y);
    doc.fillColor('#0f172a').text(data.gatePass.departmentName || 'Inpatient Services', col2X + 85, y);

    y += 20;
    doc.fillColor('#475569').text('Final Bill Number:', col1X, y);
    doc.fillColor('#0f172a').text(data.gatePass.finalBillNo || 'CLEARED / ZERO DUE', col1X + 90, y);
    doc.fillColor('#475569').text('Bill Status:', col2X, y);
    doc.font('Helvetica-Bold').fillColor('#16a34a').text(String(data.gatePass.finalBillStatus || 'PAID').toUpperCase(), col2X + 85, y);

    y += 20;
    doc.font('Helvetica').fillColor('#475569').text('Passes Returned:', col1X, y);
    doc.fillColor('#0f172a').text(data.gatePass.attendantPassesReturned ? 'YES - All Passes Surrendered' : 'No', col1X + 90, y);
    doc.fillColor('#475569').text('Gate Clearance:', col2X, y);
    doc.font('Helvetica-Bold').fillColor('#059669').text('APPROVED FOR EXIT', col2X + 85, y);

    y = 330;
    doc.rect(left, y, width, 45).stroke('#cbd5e1');
    doc.font('Helvetica-Bold').fillColor('#1e293b').fontSize(8.5).text('Clearance / Gate Notes:', col1X, y + 8);
    doc.font('Helvetica').fillColor('#334155').fontSize(9).text(data.gatePass.clearanceNotes || 'All clinical, pharmacy, and billing clearances verified. Safe for discharge.', col1X, y + 22, { width: width - 30 });

    y = 420;
    doc.moveTo(left + 25, y).lineTo(left + 200, y).stroke('#94a3b8');
    doc.fontSize(8.5).fillColor('#0f172a').text('Billing In-Charge / Receptionist', left + 25, y + 6);

    doc.moveTo(left + 325, y).lineTo(left + 500, y).stroke('#94a3b8');
    doc.text('Security Gate Officer', left + 325, y + 6);

    doc.end();
  });
}

