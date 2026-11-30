import { prisma } from '../../../../db/prisma';
import { getNextSequenceNumber } from '../../common/numbering';
import { getProcedureByCode } from '../equipment/equipment.service';
import { audit } from '../../../../utils/audit';

/**
 * Computes tat_due_at timestamp based on priority and procedure master definition.
 * Defaults: routine scan 120m, urgent scan 60m, STAT scan 30m.
 */
export async function calculateRadiologyTatDueAt(
  hospitalId: string,
  serviceCode: string,
  priority: string,
  releasedAt: Date = new Date(),
): Promise<Date> {
  let minutes = 120;
  if (priority === 'stat') minutes = 30;
  else if (priority === 'urgent') minutes = 60;

  try {
    const procedure = await getProcedureByCode(hospitalId, serviceCode);
    const tatConf = (procedure.data as any)?.tat_minutes;
    if (tatConf) {
      if (priority === 'stat' && tatConf.scan_stat) {
        minutes = Number(tatConf.scan_stat);
      } else if (priority === 'routine' && tatConf.scan_routine) {
        minutes = Number(tatConf.scan_routine);
      } else if (priority === 'urgent') {
        minutes = tatConf.scan_stat ? Math.round((Number(tatConf.scan_routine || 120) + Number(tatConf.scan_stat)) / 2) : 60;
      }
    }
  } catch {
    // Fall back to defaults
  }

  return new Date(releasedAt.getTime() + minutes * 60 * 1000);
}

/**
 * Release Hook (PART T5):
 * Called when a radiology order transitions to released (OPD paid or IPD/Emergency placed).
 * 1. Sets rad_status = 'to_schedule'
 * 2. Computes and sets tat_due_at
 * 3. Creates/groups imaging_study with unique accession number
 * 4. Dispatches preparation task (imaging_prep) for IPD ward nurses if fasting/prep needed
 */
export async function onRadiologyOrderReleased(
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
    details?: any;
    releasedAt?: Date | null;
  },
  actorId?: string,
) {
  if (order.orderType !== 'radiology') return;

  const releasedAt = order.releasedAt ?? new Date();
  const tatDueAt = await calculateRadiologyTatDueAt(hospitalId, order.serviceCode, order.priority, releasedAt);

  // 1. Update service_order
  await tx.serviceOrder.update({
    where: { id: order.id },
    data: {
      radStatus: 'to_schedule',
      tatDueAt,
    },
  });

  // 2. Fetch procedure configuration
  let procedureData: any = {};
  try {
    const proc = await getProcedureByCode(hospitalId, order.serviceCode);
    procedureData = proc.data || {};
  } catch {
    procedureData = {
      modality: 'xray',
      body_part: null,
      contrast_default: 'none',
      preparation_text: null,
      slot_minutes: 20,
    };
  }

  const modality = procedureData.modality || 'xray';
  const bodyPart = procedureData.body_part || (order.details as any)?.bodyPart || null;
  const side = (order.details as any)?.side || 'na';

  // 3. Check hospital settings for walk-in modalities
  const radSetting = await tx.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'radiology' } },
  });
  const radConfig = (radSetting?.value as any) || {};
  const walkInModalities: string[] = radConfig.walk_in_modalities || ['xray'];
  const isWalkInModality = walkInModalities.includes(modality.toLowerCase());

  // 4. Check for compatible existing study for the encounter to group
  // (e.g. same encounter, same modality, created in status 'to_schedule' within the last 30m)
  const recentCutoff = new Date(Date.now() - 30 * 60 * 1000);
  const compatibleStudy = await tx.imagingStudy.findFirst({
    where: {
      hospitalId,
      encounterId: order.encounterId,
      modality,
      status: 'to_schedule',
      scheduledStart: null,
      createdAt: { gte: recentCutoff },
    },
  });

  let studyId: string;
  let accessionNo: string;

  if (compatibleStudy) {
    // Group into existing study
    const updatedOrderIds = [...compatibleStudy.orderIds, order.id];
    const updated = await tx.imagingStudy.update({
      where: { id: compatibleStudy.id },
      data: {
        orderIds: updatedOrderIds,
        procedureName: `${compatibleStudy.procedureName} + ${order.serviceName}`,
      },
    });
    studyId = updated.id;
    accessionNo = updated.accessionNo;
  } else {
    // Generate new accession number and study
    accessionNo = await getNextSequenceNumber(hospitalId, 'accession');

    const encounter = await tx.encounter.findUnique({
      where: { id: order.encounterId },
      select: { branchId: true, encounterType: true },
    });

    const createdStudy = await tx.imagingStudy.create({
      data: {
        hospitalId,
        branchId: encounter?.branchId ?? null,
        accessionNo,
        orderIds: [order.id],
        patientId: order.patientId,
        encounterId: order.encounterId,
        procedureCode: order.serviceCode,
        procedureName: order.serviceName,
        modality,
        bodyPart,
        side,
        walkIn: isWalkInModality,
        preparation: {
          instructions: procedureData.preparation_text || null,
          fasting_hours: procedureData.fasting_hours || 0,
        },
        status: 'to_schedule',
        createdBy: actorId ?? null,
      },
    });

    studyId = createdStudy.id;

    // 5. If IPD / Emergency and preparation required, create imaging_prep task for ward nurse
    const isIpd = encounter?.encounterType === 'ipd' || encounter?.encounterType === 'emergency';
    if (isIpd && (procedureData.preparation_text || procedureData.fasting_hours)) {
      const taskNo = await getNextSequenceNumber(hospitalId, 'task');
      const prepTask = await tx.task.create({
        data: {
          hospitalId,
          taskNo,
          taskType: 'imaging_prep',
          sourceType: 'imaging_study',
          sourceId: studyId,
          patientId: order.patientId,
          encounterId: order.encounterId,
          serviceOrderId: order.id,
          title: `Prepare patient for ${order.serviceName} (${accessionNo}): ${procedureData.preparation_text || 'Fasting required'}`,
          priority: order.priority === 'stat' ? 'critical' : 'normal',
          assignedRoleCode: 'nurse',
          dueAt: tatDueAt,
          status: 'pending',
          createdBy: actorId ?? null,
        },
      });

      // Update study with ward task ID
      await tx.imagingStudy.update({
        where: { id: studyId },
        data: {
          preparation: {
            instructions: procedureData.preparation_text || null,
            fasting_hours: procedureData.fasting_hours || 0,
            ward_task_id: prepTask.id,
          },
        },
      });
    }
  }

  await audit({
    userId: actorId ?? 'system',
    hospitalId,
    action: 'radiology.order.released',
    module: 'radiology',
    entityId: order.id,
    newValues: {
      orderNo: order.orderNo,
      accessionNo,
      studyId,
      status: 'to_schedule',
      tatDueAt,
    },
  });
}
