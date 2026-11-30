import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../db/prisma';
import { postChargeCore } from './charges.core';
import { createServiceOrderCore } from './orders.core';
import { audit } from '../../../utils/audit';

export async function postCharge(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub;
    const charge = await postChargeCore(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: charge });
  } catch (err) {
    next(err);
  }
}

export async function createOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub;
    const order = await createServiceOrderCore(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: order });
  } catch (err) {
    next(err);
  }
}

export async function updateOrderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const id = req.params.id as string;
    const { status } = req.body;
    const actorId = req.hospitalUser?.sub;

    const updated = await prisma.serviceOrder.update({
      where: { id },
      data: { status },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'hospital.order.status_updated',
      module: updated.orderType,
      entityId: id,
      newValues: { status },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function createAdmissionRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = req.params.id as string;
    const actorId = req.hospitalUser?.sub;

    const encounter = await prisma.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
    });

    const admissionData = {
      ...(encounter.admission as object),
      requested_by: actorId,
      requested_at: new Date().toISOString(),
      admission_type: req.body.admissionType ?? 'planned',
      expected_los_days: req.body.expectedLosDays ?? 3,
      reason: req.body.reason,
      planned_procedure: req.body.plannedProcedure,
      verbal: req.body.verbal ?? false,
    };

    const updated = await prisma.encounter.update({
      where: { id: encounter.id },
      data: {
        admission: admissionData as any,
        status: 'open',
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'hospital.encounter.admission_requested',
      module: 'ipd',
      entityId: encounter.id,
      newValues: { admissionData },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function createTransferRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = req.params.id as string;
    const actorId = req.hospitalUser?.sub;

    const encounter = await prisma.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
    });

    const transferRequest = {
      requested_by: actorId,
      requested_at: new Date().toISOString(),
      target_ward_id: req.body.targetWardId,
      target_bed_type: req.body.targetBedType,
      reason: req.body.reason,
    };

    const updated = await prisma.encounter.update({
      where: { id: encounter.id },
      data: {
        admission: {
          ...(encounter.admission as object),
          transfer_request: transferRequest,
        } as any,
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'hospital.encounter.transfer_requested',
      module: 'ipd',
      entityId: encounter.id,
      newValues: { transferRequest },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function createDischargeAdvice(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = req.params.id as string;
    const actorId = req.hospitalUser?.sub;

    const encounter = await prisma.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
    });

    const dischargeData = {
      ...(encounter.discharge as object),
      advised_by: actorId,
      advised_at: new Date().toISOString(),
      type: req.body.type ?? 'normal',
      tracker: {
        ...((encounter.discharge as any)?.tracker ?? {}),
        discharge_advised: { done_at: new Date().toISOString(), by: actorId },
      },
    };

    const updated = await prisma.encounter.update({
      where: { id: encounter.id },
      data: {
        discharge: dischargeData as any,
        status: 'discharge_advised',
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'hospital.encounter.discharge_advised',
      module: 'ipd',
      entityId: encounter.id,
      newValues: { dischargeData },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function recordDischargeStep(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = req.params.id as string;
    const { step } = req.body; // e.g. summary_signed, pharmacy_returns, payer_approval
    const actorId = req.hospitalUser?.sub;

    const encounter = await prisma.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
    });

    const currentDischarge = (encounter.discharge as any) ?? {};
    const currentTracker = currentDischarge.tracker ?? {};

    currentTracker[step] = {
      done_at: new Date().toISOString(),
      by: actorId,
    };

    const updated = await prisma.encounter.update({
      where: { id: encounter.id },
      data: {
        discharge: {
          ...currentDischarge,
          tracker: currentTracker,
        } as any,
      },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function updatePayerApproval(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const encounterId = req.params.id as string;
    const actorId = req.hospitalUser?.sub;
    const { approvedAmount, claimRef, status: approvalStatus } = req.body;

    const encounter = await prisma.encounter.findFirstOrThrow({
      where: { id: encounterId, hospitalId },
    });

    const payer = {
      ...(encounter.payer as object),
      approved_amount: approvedAmount,
      claim_ref: claimRef,
      preauth_status: approvalStatus ?? 'approved',
      preauth_at: new Date().toISOString(),
      preauth_by: actorId,
    };

    const updated = await prisma.encounter.update({
      where: { id: encounter.id },
      data: {
        payer: payer as any,
        approvedAmount: approvedAmount !== undefined ? approvedAmount : encounter.approvedAmount,
        payerStatus: approvalStatus ?? (approvedAmount ? 'approved' : encounter.payerStatus),
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'hospital.encounter.payer_preauth_updated',
      module: 'billing',
      entityId: encounter.id,
      newValues: { payer, approvedAmount, payerStatus: updated.payerStatus },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function updateBillVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const billId = req.params.id as string;
    const actorId = req.hospitalUser?.sub;
    const { verified, flagReason } = req.body;

    const bill = await prisma.bill.findFirstOrThrow({
      where: { id: billId, hospitalId },
    });

    const verification: any = {
      verified: Boolean(verified),
      verified_by: verified ? actorId : null,
      verified_at: verified ? new Date().toISOString() : null,
    };

    if (flagReason) {
      verification.flag = {
        flagged: true,
        reason: flagReason,
        flagged_at: new Date().toISOString(),
        flagged_by: actorId,
      };
    }

    const verificationStatus = verified ? 'verified' : (flagReason ? 'flagged' : 'pending');

    const updated = await prisma.bill.update({
      where: { id: bill.id },
      data: {
        verification: verification as any,
        verificationStatus,
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'hospital.bill.verification_updated',
      module: 'billing',
      entityId: bill.id,
      newValues: { verification, verificationStatus },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function receiveLedger(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const ledgerId = req.params.id as string;
    const actorId = req.hospitalUser?.sub;

    const ledger = await prisma.cashLedger.findFirstOrThrow({
      where: { id: ledgerId, hospitalId, status: 'handed_over' },
    });

    const handover = (ledger.handover as any) ?? {};
    handover.received_by = actorId;
    handover.received_at = new Date().toISOString();

    const updated = await prisma.cashLedger.update({
      where: { id: ledger.id },
      data: {
        status: 'received',
        handover: handover as any,
      },
    });

    await audit({
      userId: actorId ?? 'system',
      hospitalId,
      action: 'hospital.ledger.received_by_accounts',
      module: 'billing',
      entityId: ledger.id,
      newValues: { handover },
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

/**
 * Shared Core System Status Endpoint (Rule C4, G7, PART T4)
 * Returns active downtime banner, back-entry window, and hospital-modes.
 */
export async function getSystemStatusHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { getSystemStatus } = await import('./system-status.core');
    const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
    const branchId = (req.query.branchId as string) || (req as any).branchId || (req.user as any)?.branchId;
    const status = await getSystemStatus(hospitalId, branchId);
    res.json({ success: true, data: status });
  } catch (err) {
    next(err);
  }
}

/**
 * Shared Core Print Routing Resolution Endpoint (Rule C1, G4, PART T4)
 * Resolves the destination printer queue / paper size for a location and print type.
 */
export async function getPrintRoutingHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { resolvePrinter } = await import('./print-routing.core');
    const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
    const locationId = req.query.locationId as string;
    const printType = req.query.printType as string;

    const result = await resolvePrinter(hospitalId, locationId, printType);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

/**
 * Shared Core Hospital Modes Endpoint (PART T1, T4)
 * Exposes active ambulance diversion and mass casualty mode to reception and emergency portals.
 */
export async function getHospitalModesHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { getActiveHospitalModes } = await import('./hospital-modes.service');
    const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
    const branchId = (req.query.branchId as string) || (req as any).branchId || (req.user as any)?.branchId;
    const modes = await getActiveHospitalModes(hospitalId, branchId);
    res.json({ success: true, data: modes });
  } catch (err) {
    next(err);
  }
}

/**
 * Shared Core MOD on Duty Endpoint (PART T1, T4)
 * Exposes the active Manager on Duty details and contact to hospital-wide portals.
 */
export async function getModOnDutyHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { getModOnDutyPublicInfo } = await import('./mod-on-duty.service');
    const hospitalId = (req as any).hospitalId ?? req.user?.hospitalId;
    const branchId = (req.query.branchId as string) || (req as any).branchId || (req.user as any)?.branchId;
    const mod = await getModOnDutyPublicInfo(hospitalId, branchId);
    res.json({ success: true, data: mod });
  } catch (err) {
    next(err);
  }
}
