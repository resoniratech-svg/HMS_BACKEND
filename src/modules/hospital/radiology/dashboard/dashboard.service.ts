import { prisma } from '../../../../db/prisma';

export class RadiologyDashboardService {
  /**
   * Retrieves high-level operational statistics and real-time live counts for the radiology department.
   */
  static async getDashboard(hospitalId: string, branchId?: string) {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const studyWhere: any = { hospitalId };
    const orderWhere: any = { hospitalId, orderType: 'radiology' };
    const roomWhere: any = { hospitalId, locationType: 'imaging_room' };
    const reportWhere: any = { hospitalId, status: 'preliminary' };
    const taskWhere: any = {
      hospitalId,
      taskType: 'portable_request',
      status: { in: ['pending', 'in_progress'] },
    };

    if (branchId) {
      studyWhere.branchId = branchId;
      orderWhere.encounter = { branchId };
      roomWhere.branchId = branchId;
      reportWhere.study = { branchId };
      taskWhere.branchId = branchId;
    }

    // 1. Queue live counts
    const [
      ordersAwaitingSchedule,
      scheduledToday,
      checkedIn,
      inProgress,
      scannedPendingReport,
      preliminaryReports,
      criticalUnack,
      pendingPortables,
    ] = await Promise.all([
      prisma.serviceOrder.count({
        where: {
          ...orderWhere,
          OR: [
            { radStatus: 'to_schedule' },
            { radStatus: null, status: { in: ['placed', 'released'] } },
          ],
        },
      }),
      prisma.imagingStudy.count({
        where: {
          ...studyWhere,
          scheduledStart: { gte: todayStart, lte: todayEnd },
        },
      }),
      prisma.imagingStudy.count({
        where: { ...studyWhere, status: 'checked_in' },
      }),
      prisma.imagingStudy.count({
        where: { ...studyWhere, status: 'in_progress' },
      }),
      prisma.imagingStudy.count({
        where: {
          ...studyWhere,
          status: { in: ['scanned', 'images_received'] },
        },
      }),
      prisma.radiologyReport.count({
        where: reportWhere,
      }),
      prisma.serviceOrder.count({
        where: {
          ...orderWhere,
          isCritical: true,
          criticalAckAt: null,
        },
      }),
      prisma.task.count({
        where: taskWhere,
      }),
    ]);

    // 2. Down machines status
    const rooms = await prisma.location.findMany({
      where: roomWhere,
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
            room_id: room.id,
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

    // 3. Modality breakdown for today
    const todayStudies = await prisma.imagingStudy.findMany({
      where: {
        ...studyWhere,
        createdAt: { gte: todayStart, lte: todayEnd },
      },
      select: { modality: true },
    });

    const modalityCounts: Record<string, number> = {};
    for (const s of todayStudies) {
      modalityCounts[s.modality] = (modalityCounts[s.modality] || 0) + 1;
    }

    return {
      kpi_cards: {
        orders_awaiting_schedule: ordersAwaitingSchedule,
        scheduled_today: scheduledToday,
        checked_in: checkedIn,
        in_progress: inProgress,
        scanned_pending_report: scannedPendingReport,
        preliminary_reports: preliminaryReports,
        critical_unacknowledged: criticalUnack,
        pending_portable_requests: pendingPortables,
        down_machines_count: downMachines.length,
      },
      down_machines: downMachines,
      modality_volume_today: modalityCounts,
    };
  }
}
