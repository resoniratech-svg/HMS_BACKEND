import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { createNotification } from '../../notifications/notifications.service';
import { CreateHandoverInput, AcknowledgeHandoverInput } from './handover.schemas';

function httpError(status: number, code: string, message: string) {
  const err: any = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export class RadiologyHandoverService {
  /**
   * Compiles an automated real-time shift summary across active radiology operations.
   */
  static async getShiftSummary(hospitalId: string) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    // 1. Active patients in department (checked-in, in-progress)
    const activeStudies = await prisma.imagingStudy.findMany({
      where: {
        hospitalId,
        status: { in: ['checked_in', 'in_progress'] },
      },
      select: {
        id: true,
        accessionNo: true,
        procedureName: true,
        modality: true,
        status: true,
        checkedInAt: true,
        patient: { select: { id: true, patientNo: true, fullName: true, gender: true } },
      },
    });

    // 2. Pending scans breakdown
    const pendingScansCount = await prisma.imagingStudy.count({
      where: {
        hospitalId,
        status: { in: ['to_schedule', 'scheduled'] },
      },
    });

    const pendingPortableCount = await prisma.task.count({
      where: {
        hospitalId,
        taskType: 'portable_request',
        status: { in: ['pending', 'in_progress'] },
      },
    });

    // 3. Un-reported studies (scanned, images received, preliminary)
    const unreportedStudies = await prisma.imagingStudy.findMany({
      where: {
        hospitalId,
        status: { in: ['scanned', 'images_received', 'preliminary'] },
      },
      select: {
        id: true,
        accessionNo: true,
        procedureName: true,
        modality: true,
        status: true,
        endedAt: true,
      },
      take: 20,
    });

    // 4. Critical findings pending doctor acknowledgment
    const criticalPendingAck = await prisma.serviceOrder.findMany({
      where: {
        hospitalId,
        orderType: 'radiology',
        isCritical: true,
        criticalAckAt: null,
      },
      select: {
        id: true,
        orderNo: true,
        serviceName: true,
        isCritical: true,
        reviewedAt: true,
        encounter: { select: { id: true, encounterNo: true } },
      },
    });

    // 5. Down equipment / machines
    const rooms = await prisma.location.findMany({
      where: {
        hospitalId,
        locationType: 'imaging_room',
      },
      select: {
        id: true,
        name: true,
        attributes: true,
      },
    });

    const downMachines: any[] = [];
    for (const room of rooms) {
      const attrs = (room.attributes as any) || {};
      const machines = Array.isArray(attrs.machines) ? attrs.machines : [];
      for (const m of machines) {
        if (m.status === 'down' || m.status === 'maintenance') {
          downMachines.push({
            room_name: room.name,
            machine_code: m.code,
            make: m.make,
            model: m.model,
            status: m.status,
            down_since: m.down_since,
            down_reason: m.down_reason,
          });
        }
      }
    }

    // 6. Today's contrast reaction emergency kit check
    const kitCheckToday = await prisma.qcRun.findFirst({
      where: {
        hospitalId,
        department: 'radiology',
        entryType: 'kit_check',
        runAt: { gte: todayStart },
      },
      orderBy: { runAt: 'desc' },
      select: {
        id: true,
        ruleResult: true,
        analyserCode: true,
        runAt: true,
        details: true,
      },
    });

    // 7. Pending previous shift handovers
    const pendingHandoversCount = await prisma.handover.count({
      where: {
        hospitalId,
        scope: 'radiology_shift',
        status: 'pending',
      },
    });

    return {
      active_patients_count: activeStudies.length,
      active_patients: activeStudies,
      pending_scans_count: pendingScansCount,
      pending_portable_count: pendingPortableCount,
      unreported_studies_count: unreportedStudies.length,
      unreported_studies: unreportedStudies,
      critical_pending_ack_count: criticalPendingAck.length,
      critical_pending_ack: criticalPendingAck,
      down_machines_count: downMachines.length,
      down_machines: downMachines,
      pending_handovers_count: pendingHandoversCount,
      kit_check_today: kitCheckToday
        ? {
            status: kitCheckToday.ruleResult === 'pass' ? 'verified_safe' : 'action_required',
            run_at: kitCheckToday.runAt,
            location: kitCheckToday.analyserCode,
          }
        : {
            status: 'missing_daily_check',
          },
    };
  }

  /**
   * Issues a shift handover document with auto-compiled operational state and notes.
   */
  static async createHandover(
    hospitalId: string,
    fromUserId: string,
    input: CreateHandoverInput
  ) {
    const autoSummary = await this.getShiftSummary(hospitalId);

    const shiftDate = input.shift_date ? new Date(input.shift_date) : new Date();
    // Acknowledgment due 30 minutes from handover creation
    const ackDueAt = new Date(Date.now() + 30 * 60 * 1000);

    const contentPayload = {
      auto_summary: autoSummary,
      notes: input.notes ?? null,
      critical_followups: input.critical_followups,
      equipment_concerns: input.equipment_concerns,
      custom_data: input.custom_data,
    };

    const handover = await prisma.handover.create({
      data: {
        hospitalId,
        scope: 'radiology_shift',
        fromUserId,
        toUserId: input.to_user_id ?? null,
        shiftDate,
        shiftName: input.shift_name,
        content: contentPayload as any,
        ackDueAt,
        status: 'pending',
      },
      include: {
        fromUser: { select: { id: true, name: true, role: true, subRole: true } },
        toUser: { select: { id: true, name: true, role: true, subRole: true } },
      },
    });

    // Notify incoming staff if specified
    if (input.to_user_id) {
      try {
        await createNotification(hospitalId, input.to_user_id, {
          type: 'radiology_handover_assigned',
          title: `Radiology Shift Handover (${input.shift_name})`,
          body: `Handover issued by ${handover.fromUser?.name || 'Radiologist on duty'}. Please review and acknowledge.`,
          link: `/radiology/handover?id=${handover.id}`,
          data: { handoverId: handover.id },
        });
      } catch (notifErr: any) {
        console.warn('Notification warning for radiology handover:', notifErr?.message);
      }
    }

    await audit({
      userId: fromUserId,
      hospitalId,
      action: 'radiology.handover.created',
      module: 'radiology',
      entityId: handover.id,
      newValues: {
        shift_name: input.shift_name,
        to_user_id: input.to_user_id,
        ack_due_at: ackDueAt.toISOString(),
      },
    });

    return handover;
  }

  /**
   * Incoming staff member acknowledges handover.
   */
  static async acknowledgeHandover(
    hospitalId: string,
    handoverId: string,
    userId: string,
    input: AcknowledgeHandoverInput
  ) {
    const handover = await prisma.handover.findFirst({
      where: {
        id: handoverId,
        hospitalId,
        scope: 'radiology_shift',
      },
    });

    if (!handover) {
      throw httpError(404, 'NOT_FOUND', 'Radiology shift handover record not found');
    }

    if (handover.status === 'acknowledged') {
      throw httpError(409, 'ALREADY_ACKNOWLEDGED', 'Handover has already been acknowledged');
    }

    const currentContent = (handover.content as any) || {};
    const updatedContent = {
      ...currentContent,
      acknowledgment_notes: input.notes ?? null,
    };

    const updated = await prisma.handover.update({
      where: { id: handover.id },
      data: {
        status: 'acknowledged',
        acknowledgedBy: userId,
        acknowledgedAt: new Date(),
        content: updatedContent as any,
      },
      include: {
        fromUser: { select: { id: true, name: true } },
        acknowledgedUser: { select: { id: true, name: true, role: true, subRole: true } },
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.handover.acknowledged',
      module: 'radiology',
      entityId: handover.id,
      newValues: {
        shift_name: handover.shiftName,
        acknowledged_by: userId,
      },
    });

    try {
      await createNotification(hospitalId, handover.fromUserId, {
        type: 'radiology_handover_acknowledged',
        title: `Handover Acknowledged (${handover.shiftName})`,
        body: `Your shift handover was acknowledged by ${updated.acknowledgedUser?.name || 'incoming staff'}.`,
        link: `/radiology/handover?id=${handover.id}`,
        data: { handoverId: handover.id, acknowledgedBy: userId },
      });
    } catch (notifErr: any) {
      console.warn('Notification warning for handover ack:', notifErr?.message);
    }

    return updated;
  }

  /**
   * Lists radiology shift handovers.
   */
  static async listHandovers(hospitalId: string, limit = 20) {
    return prisma.handover.findMany({
      where: {
        hospitalId,
        scope: 'radiology_shift',
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        fromUser: { select: { id: true, name: true, role: true, subRole: true } },
        toUser: { select: { id: true, name: true, role: true, subRole: true } },
        acknowledgedUser: { select: { id: true, name: true } },
      },
    });
  }
}
