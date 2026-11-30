import { prisma } from '../../../../db/prisma';
import {
  openLedgerCore,
  getCurrentUserLedgerCore,
  getLedgerLiveBalanceCore,
  closeLedgerCore,
  handoverLedgerCore,
  recordLedgerEntryCore,
} from '../../core/ledgers.core';
import {
  OpenShiftInput,
  CloseShiftInput,
  ShiftHandoverInput,
  RecordEntryInput,
} from './ledger.schemas';

/**
 * Validates that the location is a designated pharmacy counter.
 */
async function validatePharmacyCounter(hospitalId: string, counterId: string) {
  const counter = await prisma.location.findFirst({
    where: { id: counterId, hospitalId, locationType: 'counter' },
  });

  if (!counter) {
    throw Object.assign(new Error(`Pharmacy counter not found with ID ${counterId}`), {
      status: 404,
      code: 'COUNTER_NOT_FOUND',
    });
  }

  const attrs = (counter.attributes as Record<string, any>) || {};
  if (attrs.counter_kind && attrs.counter_kind !== 'pharmacy') {
    throw Object.assign(
      new Error(`Location "${counter.name}" is not designated as a pharmacy counter.`),
      { status: 400, code: 'NOT_PHARMACY_COUNTER' }
    );
  }

  return counter;
}

/**
 * Opens a pharmacy counter shift cash drawer ledger (PART T4 Module 5).
 */
export async function openShift(
  hospitalId: string,
  input: OpenShiftInput,
  actorId: string
) {
  await validatePharmacyCounter(hospitalId, input.counterId);

  return openLedgerCore(
    hospitalId,
    {
      counterId: input.counterId,
      shiftName: input.shiftName,
      openingBalance: input.openingBalance,
      openingDenoms: input.openingDenoms,
      openingReceivedFrom: input.openingReceivedFrom,
      openingDifference: input.openingDifference,
    },
    actorId
  );
}

/**
 * Retrieves the currently active open shift ledger for the logged-in pharmacist.
 */
export async function getCurrentShift(
  hospitalId: string,
  userId: string,
  counterId?: string
) {
  const ledger = await getCurrentUserLedgerCore(hospitalId, userId, counterId);
  if (!ledger) {
    return null;
  }

  const live = await getLedgerLiveBalanceCore(hospitalId, ledger.id);
  return live;
}

/**
 * Closes the active shift cash drawer ledger.
 */
export async function closeShift(
  hospitalId: string,
  ledgerId: string,
  input: CloseShiftInput,
  actor: { sub: string; role: string; branchId?: string | null }
) {
  return closeLedgerCore(hospitalId, ledgerId, input, actor);
}

/**
 * Hands over the closed shift ledger to accounts or next pharmacist.
 */
export async function handoverShift(
  hospitalId: string,
  ledgerId: string,
  input: ShiftHandoverInput,
  actorId: string
) {
  return handoverLedgerCore(hospitalId, ledgerId, input, actorId);
}

/**
 * Records petty cash expenditure or float movement for the pharmacy counter drawer.
 */
export async function recordEntry(
  hospitalId: string,
  ledgerId: string,
  input: RecordEntryInput,
  actorId: string
) {
  return recordLedgerEntryCore(hospitalId, ledgerId, input, actorId);
}
