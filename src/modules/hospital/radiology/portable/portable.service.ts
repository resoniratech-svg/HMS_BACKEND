import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { createNotification } from '../../notifications/notifications.service';
import { getProcedureByCode } from '../equipment/equipment.service';
import { PortableRequestInput, PortableAssignInput } from './portable.schemas';

function httpError(status: number, code: string, message: string) {
  const err: any = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export class PortableService {
  /**
   * Lists portable imaging requests / studies.
   */
  static async listPortableRequests(
    hospitalId: string,
    query: { status?: string; priority?: string }
  ) {
    const where: any = {
      hospitalId,
      portable: { not: null },
    };

    if (query.status) {
      where.status = query.status;
    }

    const studies = await prisma.imagingStudy.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            patientNo: true,
            fullName: true,
            dob: true,
            gender: true,
          },
        },
        encounter: {
          select: {
            id: true,
            encounterType: true,
            currentBed: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
          },
        },
        technicianUser: {
          select: { id: true, name: true, employeeCode: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (query.priority) {
      return studies.filter((s) => {
        const p = (s.portable as any) || {};
        return p.priority === query.priority;
      });
    }

    return studies;
  }

  /**
   * Creates a portable bedside imaging request.
   * Generates service order, accession, study, and a task for radiology technicians.
   */
  static async createPortableRequest(
    hospitalId: string,
    userId: string,
    input: PortableRequestInput
  ) {
    const encounter = await prisma.encounter.findFirst({
      where: { id: input.encounter_id, hospitalId },
      include: { patient: true },
    });

    if (!encounter) {
      throw httpError(404, 'NOT_FOUND', 'Encounter not found');
    }

    if (encounter.patientId !== input.patient_id) {
      throw httpError(400, 'VALIDATION_ERROR', 'Patient ID does not match encounter patient');
    }

    let procData: any = {};
    let procedureName = input.procedure_code;
    try {
      const p = await getProcedureByCode(hospitalId, input.procedure_code);
      procData = p.data || {};
      procedureName = p.name;
    } catch {
      procData = { modality: 'xray' };
    }

    const orderNo = await getNextSequenceNumber(hospitalId, 'order');
    const accessionNo = await getNextSequenceNumber(hospitalId, 'accession');
    const taskNo = await getNextSequenceNumber(hospitalId, 'task');

    // 1. Create service order
    const order = await prisma.serviceOrder.create({
      data: {
        hospitalId,
        encounterId: input.encounter_id,
        patientId: input.patient_id,
        orderNo,
        orderType: 'radiology',
        serviceCode: input.procedure_code,
        serviceName: procedureName,
        status: 'placed',
        radStatus: 'to_schedule',
        priority: input.priority,
        orderedBy: userId,
        details: {
          portable: true,
          bed_location: input.bed_location,
          clinical_indication: input.clinical_indication,
          oxygen_dependent: input.oxygen_dependent ?? false,
          isolation_precautions: input.isolation_precautions ?? null,
          notes: input.notes ?? null,
        },
      },
    });

    const portableData = {
      bed_location: input.bed_location,
      clinical_indication: input.clinical_indication,
      oxygen_dependent: input.oxygen_dependent ?? false,
      isolation_precautions: input.isolation_precautions ?? null,
      notes: input.notes ?? null,
      priority: input.priority,
      requested_by: userId,
      requested_at: new Date().toISOString(),
    };

    // 2. Create imaging study
    const study = await prisma.imagingStudy.create({
      data: {
        hospitalId,
        branchId: encounter.branchId,
        accessionNo,
        orderIds: [order.id],
        patientId: input.patient_id,
        encounterId: input.encounter_id,
        procedureCode: input.procedure_code,
        procedureName,
        modality: (procData.modality || 'xray').toLowerCase(),
        bodyPart: procData.body_part || null,
        walkIn: true,
        portable: portableData,
        status: 'to_schedule',
        createdBy: userId,
      },
      include: {
        patient: {
          select: { id: true, patientNo: true, fullName: true, dob: true, gender: true },
        },
      },
    });

    // 3. Create task for radiology technician
    const task = await prisma.task.create({
      data: {
        hospitalId,
        branchId: encounter.branchId,
        taskNo,
        taskType: 'portable_request',
        sourceType: 'imaging_study',
        sourceId: study.id,
        serviceOrderId: order.id,
        patientId: input.patient_id,
        encounterId: input.encounter_id,
        title: `Portable ${study.modality}: ${input.bed_location} (${input.priority.toUpperCase()})`,
        priority: input.priority,
        assignedRoleCode: 'radiology_technician',
        status: 'pending',
        details: {
          study_id: study.id,
          accession_no: accessionNo,
          procedure_code: input.procedure_code,
          bed_location: input.bed_location,
          clinical_indication: input.clinical_indication,
        },
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.portable_requested',
      module: 'radiology',
      entityId: study.id,
      newValues: {
        accession_no: accessionNo,
        order_id: order.id,
        task_id: task.id,
        bed_location: input.bed_location,
        priority: input.priority,
      },
    });

    return {
      order,
      study,
      task,
    };
  }

  /**
   * Assigns portable machine and technician to a study.
   */
  static async assignPortableTechnician(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: PortableAssignInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const currentPortable = (study.portable as any) || {};
    const updatedPortable = {
      ...currentPortable,
      technician_id: input.technician_id,
      machine_code: input.machine_code,
      battery_status_pct: input.battery_status_pct ?? null,
      assigned_at: new Date().toISOString(),
      assigned_by: userId,
    };

    const nextStatus = study.status === 'to_schedule' ? 'scheduled' : study.status;

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        technicianId: input.technician_id,
        machineCode: input.machine_code,
        portable: updatedPortable,
        status: nextStatus,
      },
    });

    if (study.status === 'to_schedule' && study.orderIds && study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: study.orderIds }, hospitalId },
        data: { radStatus: 'scheduled' },
      });
    }

    // Update portable_request task if open
    try {
      await prisma.task.updateMany({
        where: {
          hospitalId,
          sourceId: study.id,
          taskType: 'portable_request',
          status: { in: ['pending', 'in_progress'] },
        },
        data: {
          assignedUserId: input.technician_id,
          status: 'in_progress',
        },
      });
    } catch (taskErr: any) {
      console.warn('Warning updating portable_request task:', taskErr?.message);
    }

    // Notify technician
    try {
      await createNotification(hospitalId, input.technician_id, {
        type: 'portable_assigned',
        title: `Portable Scan Assigned: ${study.accessionNo}`,
        body: `You have been assigned to conduct portable ${study.procedureName} at ${currentPortable.bed_location || 'bedside'} using ${input.machine_code}.`,
        link: `/radiology/portable`,
        data: { studyId: study.id },
      });
    } catch (notifErr: any) {
      console.warn('Warning notifying technician:', notifErr?.message);
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.portable_assigned',
      module: 'radiology',
      entityId: study.id,
      newValues: {
        technician_id: input.technician_id,
        machine_code: input.machine_code,
        battery_status_pct: input.battery_status_pct,
      },
    });

    return updatedStudy;
  }
}
