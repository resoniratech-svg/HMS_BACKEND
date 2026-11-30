import { prisma } from '../../../../db/prisma';
import { getNextSequenceNumber } from '../../common/numbering';
import { getTestByCode } from '../test-master/testMaster.service';

/**
 * Computes tat_due_at timestamp based on priority and test master definition.
 * Routine default: 240m, Urgent: 60m, STAT: 30m.
 */
export async function calculateTatDueAt(
  hospitalId: string,
  serviceCode: string,
  priority: string,
  releasedAt: Date = new Date(),
): Promise<Date> {
  let minutes = 240;
  if (priority === 'stat') minutes = 30;
  else if (priority === 'urgent') minutes = 60;

  try {
    const test = await getTestByCode(hospitalId, serviceCode);
    const tatConf = (test.data as any)?.tat_minutes;
    if (tatConf && tatConf[priority]) {
      minutes = Number(tatConf[priority]);
    }
  } catch {
    // Fall back to default minutes
  }

  return new Date(releasedAt.getTime() + minutes * 60 * 1000);
}

/**
 * Release Hook (PART T5):
 * Called when a lab order transitions to released (OPD paid or IPD/Emergency placed).
 * 1. Sets lab_status = 'to_collect'
 * 2. Computes and sets tat_due_at
 * 3. Creates sample_collection task (bedside -> nurse / phlebotomist per setting)
 */
export async function onLabOrderReleased(
  tx: any,
  hospitalId: string,
  order: {
    id: string;
    orderNo: string;
    orderType: string;
    serviceCode: string;
    serviceName: string;
    priority: string;
    patientId: string;
    encounterId: string;
    releasedAt?: Date | null;
  },
  actorId?: string,
) {
  if (order.orderType !== 'lab') return;

  const releasedAt = order.releasedAt ?? new Date();
  const tatDueAt = await calculateTatDueAt(hospitalId, order.serviceCode, order.priority, releasedAt);

  // Update order with lab_status and tat_due_at
  await tx.serviceOrder.update({
    where: { id: order.id },
    data: {
      labStatus: 'to_collect',
      tatDueAt,
    },
  });

  // Check hospital setting for collection task assignment (e.g. nurse vs phlebotomist)
  const encounter = await tx.encounter.findUnique({
    where: { id: order.encounterId },
    select: { encounterType: true },
  });

  const isBedside = encounter?.encounterType === 'ipd' || encounter?.encounterType === 'emergency';
  const assignedRole = isBedside ? 'nurse' : 'phlebotomist';

  const taskNo = await getNextSequenceNumber(hospitalId, 'task');

  await tx.task.create({
    data: {
      hospitalId,
      taskNo,
      taskType: 'sample_collection',
      sourceType: 'service_order',
      sourceId: order.id,
      patientId: order.patientId,
      encounterId: order.encounterId,
      serviceOrderId: order.id,
      title: `Collect sample for ${order.serviceName} (${order.orderNo})`,
      priority: order.priority === 'stat' ? 'critical' : order.priority === 'urgent' ? 'high' : 'normal',
      assignedRoleCode: assignedRole,
      dueAt: tatDueAt,
      status: 'pending',
      createdBy: actorId ?? null,
    },
  });
}
