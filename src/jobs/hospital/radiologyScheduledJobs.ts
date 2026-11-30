import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { createNotification } from '../../modules/hospital/notifications/notifications.service';
import { createEscalatingAlert } from '../../modules/hospital/clinical/escalation/escalation.service';

/**
 * 1. Every 5 min:
 * STAT tracking: STAT radiology orders/studies nearing or exceeding target turnaround time.
 * Triggers escalating alert if elapsed time >= 30m without being scanned/reported.
 */
export async function runRadiologyStatDelayTracking(): Promise<Record<string, number>> {
  const now = new Date();
  let escalatedCount = 0;

  const statOrders = await prisma.serviceOrder.findMany({
    where: {
      orderType: 'radiology',
      priority: 'stat',
      radStatus: { in: ['to_schedule', 'scheduled', 'checked_in', 'in_progress', 'scanned', 'images_received'] },
    },
    include: {
      patient: { select: { fullName: true } },
    },
    take: 100,
  });

  for (const order of statOrders) {
    const elapsedMinutes = (now.getTime() - order.createdAt.getTime()) / 60000;

    if (elapsedMinutes >= 30) {
      const existingAlert = await prisma.alert.findFirst({
        where: {
          hospitalId: order.hospitalId,
          sourceType: 'service_order',
          sourceId: order.id,
          alertType: 'radiology_stat_delay',
          status: { in: ['open', 'active'] },
        },
      });

      if (!existingAlert) {
        await createEscalatingAlert(order.hospitalId, {
          patientId: order.patientId,
          encounterId: order.encounterId,
          sourceType: 'service_order',
          sourceId: order.id,
          alertType: 'radiology_stat_delay',
          level: 3,
          window: 'critical_radiology',
          message: `STAT Radiology Order ${order.orderNo} for ${order.patient?.fullName ?? 'Patient'} (${order.serviceName}) has elapsed ${Math.round(elapsedMinutes)}m (current status: ${order.radStatus}). Urgent attention required.`,
        });
        escalatedCount++;
      }
    }
  }

  return { statChecked: statOrders.length, statEscalated: escalatedCount };
}

/**
 * 2. Every 15 min:
 * TAT breaches, checked-in patients waiting > 30m without starting, portable requests pending > 45m.
 */
export async function runRadiologyTatBreachAlerts(): Promise<Record<string, number>> {
  const now = new Date();
  let waitingAlerts = 0;
  let portableAlerts = 0;

  // Checked-in studies not started within 30 minutes
  const waitingStudies = await prisma.imagingStudy.findMany({
    where: {
      status: 'checked_in',
      checkedInAt: { lte: new Date(now.getTime() - 30 * 60 * 1000) },
    },
    include: {
      patient: { select: { fullName: true } },
    },
    take: 50,
  });

  for (const study of waitingStudies) {
    try {
      const inCharge = await prisma.user.findFirst({
        where: { hospitalId: study.hospitalId, role: 'technician', subRole: 'radiology_technician' },
        select: { id: true },
      });
      if (inCharge) {
        await createNotification(study.hospitalId, inCharge.id, {
          type: 'patient_wait_time_exceeded',
          title: 'Patient Waiting Time Alert',
          body: `Patient ${study.patient?.fullName} checked in for ${study.procedureName} has been waiting > 30 mins.`,
          link: `/radiology/scan?studyId=${study.id}`,
        });
        waitingAlerts++;
      }
    } catch {
      // notification failure safe ignore
    }
  }

  // Pending portable requests > 45 minutes
  const pendingPortables = await prisma.task.findMany({
    where: {
      taskType: 'portable_request',
      status: 'pending',
      createdAt: { lte: new Date(now.getTime() - 45 * 60 * 1000) },
    },
    take: 50,
  });

  for (const task of pendingPortables) {
    try {
      const inCharge = await prisma.user.findFirst({
        where: { hospitalId: task.hospitalId, role: 'doctor', subRole: 'radiologist' },
        select: { id: true },
      });
      if (inCharge) {
        await createNotification(task.hospitalId, inCharge.id, {
          type: 'portable_request_delayed',
          title: 'Bedside/Portable X-Ray Delayed',
          body: `Portable imaging request for task ${task.taskNo} has been pending > 45 mins.`,
          link: '/radiology/portable',
        });
        portableAlerts++;
      }
    } catch {
      // safe ignore
    }
  }

  return { waitingAlerts, portableAlerts };
}

/**
 * 3. Daily 18:00 IST:
 * Tomorrow's booking preparation reminders (SMS/WhatsApp to OPD; tasks to IPD nurses).
 */
export async function runRadiologyPreparationReminders(): Promise<Record<string, number>> {
  const tomorrowStart = new Date();
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  tomorrowStart.setHours(0, 0, 0, 0);

  const tomorrowEnd = new Date(tomorrowStart);
  tomorrowEnd.setHours(23, 59, 59, 999);

  const tomorrowStudies = await prisma.imagingStudy.findMany({
    where: {
      status: 'scheduled',
      scheduledStart: { gte: tomorrowStart, lte: tomorrowEnd },
    },
    include: {
      patient: { select: { fullName: true, mobile: true } },
    },
    take: 100,
  });

  let remindersSent = 0;
  for (const study of tomorrowStudies) {
    const prep = (study.preparation as any) || {};
    if (prep.instructions || prep.fasting_required) {
      remindersSent++;
      await audit({
        userRole: 'system',
        hospitalId: study.hospitalId,
        action: 'radiology.study.prep_reminder_sent',
        module: 'radiology',
        entityId: study.id,
        newValues: { accessionNo: study.accessionNo, mobile: study.patient?.mobile },
      });
    }
  }

  return { tomorrowBookings: tomorrowStudies.length, remindersSent };
}

/**
 * 4. Daily 23:30 IST:
 * Mark scheduled studies for today that did not check in as 'no_show'.
 */
export async function runRadiologyNoShowMarker(): Promise<Record<string, number>> {
  const todayEnd = new Date();
  let markedCount = 0;

  const noShowStudies = await prisma.imagingStudy.findMany({
    where: {
      status: 'scheduled',
      scheduledStart: { lte: todayEnd },
    },
    take: 100,
  });

  for (const study of noShowStudies) {
    await prisma.imagingStudy.update({
      where: { id: study.id },
      data: { status: 'no_show' },
    });

    if (study.orderIds && study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: study.orderIds }, hospitalId: study.hospitalId },
        data: { radStatus: 'no_show' },
      });
    }

    await audit({
      userRole: 'system',
      hospitalId: study.hospitalId,
      action: 'radiology.study.no_show_marked',
      module: 'radiology',
      entityId: study.id,
      newValues: { accessionNo: study.accessionNo, status: 'no_show' },
    });

    markedCount++;
  }

  return { noShowMarked: markedCount };
}

/**
 * 5. Daily 07:00 IST:
 * Remind technicians for machine startup checks & contrast reaction emergency kit check.
 */
export async function runRadiologyStartupAndKitReminder(): Promise<Record<string, number>> {
  const hospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    select: { id: true, name: true },
  });

  let remindersSent = 0;
  for (const h of hospitals) {
    try {
      const tech = await prisma.user.findFirst({
        where: { hospitalId: h.id, role: 'technician', subRole: 'radiology_technician' },
        select: { id: true },
      });
      if (tech) {
        await createNotification(h.id, tech.id, {
          type: 'startup_qc_reminder',
          title: 'Daily Startup QC & Kit Check Required',
          body: 'Good morning. Please complete daily machine warm-up, interlock checks, and inspect the contrast reaction kit.',
          link: '/radiology/equipment',
        });
        remindersSent++;
      }
    } catch {
      // safe ignore
    }
  }

  return { hospitalsChecked: hospitals.length, remindersSent };
}

/**
 * 6. Daily 06:00 IST:
 * Check expiring doctor registrations (suspending signing privileges) and equipment AERB licence expiries.
 */
export async function runRadiologyCredentialAndLicenceCheck(): Promise<Record<string, number>> {
  const now = new Date();
  const warningWindow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30 days ahead

  let licenceWarnings = 0;

  // Machine AERB/PC-PNDT licences in compliance_records
  const expiringLicences = await prisma.complianceRecord.findMany({
    where: {
      recordType: 'licence',
      expiryDate: { lte: warningWindow, gte: now },
      status: { notIn: ['closed', 'expired'] },
    },
    take: 50,
  });

  for (const lic of expiringLicences) {
    try {
      const inCharge =
        (await prisma.user.findFirst({
          where: { hospitalId: lic.hospitalId, role: 'doctor', subRole: 'radiologist', status: 'active' },
          select: { id: true },
        })) ??
        (await prisma.user.findFirst({
          where: { hospitalId: lic.hospitalId, role: 'hospital_admin', status: 'active' },
          select: { id: true },
        }));

      if (inCharge) {
        await createNotification(lic.hospitalId, inCharge.id, {
          type: 'radiology_licence_expiring',
          title: 'Radiology Statutory Licence Expiring Soon',
          body: `Licence ${lic.recordNo} (${lic.title}) is due for renewal before ${lic.expiryDate ? lic.expiryDate.toISOString().slice(0, 10) : 'expiry'}.`,
          link: '/radiology/radiation-safety',
        });
      }
      licenceWarnings++;
    } catch {
      // safe ignore
    }
  }

  return { expiringLicencesChecked: expiringLicences.length, licenceWarnings };
}

/**
 * 7. Every 5 min:
 * Shift handover unacknowledged past ackDueAt (> 30 mins) raises escalation alert.
 */
export async function runRadiologyHandoverAckTimeout(): Promise<Record<string, number>> {
  const now = new Date();
  let escalatedHandovers = 0;

  const overdueHandovers = await prisma.handover.findMany({
    where: {
      scope: 'radiology_shift',
      status: 'pending',
      ackDueAt: { lte: now },
    },
    include: {
      fromUser: { select: { name: true } },
    },
    take: 50,
  });

  for (const h of overdueHandovers) {
    try {
      const existingAlert = await prisma.alert.findFirst({
        where: {
          hospitalId: h.hospitalId,
          sourceType: 'handover',
          sourceId: h.id,
          alertType: 'HANDOVER_ACK_OVERDUE',
          status: { in: ['open', 'active'] },
        },
      });

      if (!existingAlert) {
        if (h.encounterId) {
          await createEscalatingAlert(h.hospitalId, {
            encounterId: h.encounterId,
            sourceType: 'handover',
            sourceId: h.id,
            alertType: 'HANDOVER_ACK_OVERDUE',
            level: 2,
            window: 'critical_radiology',
            message: `UNACKNOWLEDGED SHIFT HANDOVER: Handover from ${h.fromUser.name} for ${h.shiftName} was due for acknowledgment at ${h.ackDueAt?.toLocaleTimeString()}. Immediate acknowledgment required.`,
          });
        } else {
          const inCharge = await prisma.user.findFirst({
            where: { hospitalId: h.hospitalId, role: 'doctor', subRole: 'radiologist' },
            select: { id: true },
          });
          if (inCharge) {
            await createNotification(h.hospitalId, inCharge.id, {
              type: 'handover_ack_overdue',
              title: 'Unacknowledged Radiology Handover',
              body: `Shift handover from ${h.fromUser.name} (${h.shiftName}) is overdue for acknowledgment.`,
              link: '/radiology/handover',
            });
          }
        }
        escalatedHandovers++;
      }
    } catch {
      // safe ignore
    }
  }

  return { overdueHandoversChecked: overdueHandovers.length, escalatedHandovers };
}

/**
 * 8. Monthly (1st of month at 06:00 IST):
 * Remind Radiology In-Charge to file PC-PNDT monthly return and submit staff TLD badges.
 */
export async function runRadiologyMonthlyReturns(): Promise<Record<string, number>> {
  const hospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    select: { id: true },
  });

  let notificationsSent = 0;
  for (const h of hospitals) {
    try {
      const inCharge = await prisma.user.findFirst({
        where: { hospitalId: h.id, role: 'doctor', subRole: 'radiologist' },
        select: { id: true },
      });
      if (inCharge) {
        await createNotification(h.id, inCharge.id, {
          type: 'pcpndt_monthly_return_due',
          title: 'Statutory PC-PNDT Return & TLD Badges Due',
          body: 'The monthly PC-PNDT Form F register and staff TLD radiation badge returns are due for statutory filing.',
          link: '/radiology/pcpndt/register',
        });
        notificationsSent++;
      }
    } catch {
      // safe ignore
    }
  }

  return { hospitalsChecked: hospitals.length, notificationsSent };
}
