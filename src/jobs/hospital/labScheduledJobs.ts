import { prisma } from '../../db/prisma';
import { audit } from '../../utils/audit';
import { createNotification } from '../../modules/hospital/notifications/notifications.service';
import { createEscalatingAlert } from '../../modules/hospital/clinical/escalation/escalation.service';

/**
 * Every 5 min:
 * STAT tracking (Rule 6): stat orders uncollected / unverified / unapproved
 * nearing or breaching 60 minutes escalate.
 */
export async function runLabStatTracking(): Promise<Record<string, number>> {
  const now = new Date();
  let escalated = 0;

  // Active STAT orders
  const statOrders = await prisma.serviceOrder.findMany({
    where: {
      orderType: 'lab',
      priority: 'stat',
      labStatus: { in: ['to_collect', 'collected', 'in_transit', 'received', 'in_process', 'entered', 'verified'] },
    },
    include: {
      patient: { select: { fullName: true } },
    },
    take: 100,
  });

  for (const order of statOrders) {
    const elapsedMinutes = (now.getTime() - order.createdAt.getTime()) / 60000;

    // If approaching or exceeding 60 minutes and no alert exists
    if (elapsedMinutes >= 45) {
      const existingAlert = await prisma.alert.findFirst({
        where: {
          hospitalId: order.hospitalId,
          sourceType: 'service_order',
          sourceId: order.id,
          alertType: 'stat_delay',
          status: { in: ['open', 'active'] },
        },
      });

      if (!existingAlert) {
        await createEscalatingAlert(order.hospitalId, {
          patientId: order.patientId,
          encounterId: order.encounterId,
          sourceType: 'service_order',
          sourceId: order.id,
          alertType: 'stat_delay',
          level: 3,
          window: 'critical_lab_value',
          message: `STAT Lab Order ${order.orderNo} for ${order.patient?.fullName ?? 'Patient'} has elapsed ${Math.round(elapsedMinutes)}m (current status: ${order.labStatus}). Urgent attention required.`,
          startRole: 'treating_doctor',
        });
        escalated++;
      }
    }
  }

  return { statOrdersChecked: statOrders.length, statEscalated: escalated };
}

/**
 * Every 15 min:
 * Checks active lab orders where tat_due_at < now (TAT breach alerts).
 */
export async function runLabTatBreachAlerts(): Promise<Record<string, number>> {
  const now = new Date();
  let breachesDetected = 0;

  const breachedOrders = await prisma.serviceOrder.findMany({
    where: {
      orderType: 'lab',
      tatDueAt: { lt: now },
      labStatus: { notIn: ['released', 'cancelled', 'rejected'] },
    },
    take: 100,
  });

  for (const o of breachedOrders) {
    const existing = await prisma.alert.findFirst({
      where: {
        hospitalId: o.hospitalId,
        sourceType: 'service_order',
        sourceId: o.id,
        alertType: 'tat_breach',
        status: { in: ['open', 'active'] },
      },
    });

    if (!existing) {
      await createEscalatingAlert(o.hospitalId, {
        patientId: o.patientId,
        encounterId: o.encounterId,
        sourceType: 'service_order',
        sourceId: o.id,
        alertType: 'tat_breach',
        level: o.priority === 'stat' ? 3 : 2,
        window: 'critical_lab_value',
        message: `TAT Breached for Lab Order ${o.orderNo} (Due: ${o.tatDueAt?.toISOString()}).`,
        startRole: 'treating_doctor',
      });
      breachesDetected++;
    }
  }

  return { breachedOrdersCount: breachedOrders.length, alertsCreated: breachesDetected };
}

/**
 * Every 15 min:
 * Transit delay alert: specimens collected > 60 min ago but not marked received.
 */
export async function runLabTransitDelayAlerts(): Promise<Record<string, number>> {
  const now = new Date();
  const sixtyMinAgo = new Date(now.getTime() - 60 * 60 * 1000);
  let delayed = 0;

  const delayedSpecimens = await prisma.specimen.findMany({
    where: {
      status: { in: ['collected', 'in_transit'] },
      collectedAt: { lt: sixtyMinAgo },
      receivedAt: null,
    },
    take: 100,
  });

  for (const s of delayedSpecimens) {
    // Notify lab technician
    const labTechs = await prisma.user.findMany({
      where: { hospitalId: s.hospitalId, status: 'active', role: { contains: 'lab' } },
      select: { id: true },
      take: 5,
    });

    for (const tech of labTechs) {
      await createNotification(s.hospitalId, tech.id, {
        type: 'transit_delay',
        title: `Specimen Transit Delayed: ${s.barcode}`,
        body: `Specimen ${s.barcode} (${s.sampleType}) was collected > 60 min ago and is not yet received in lab.`,
        link: `/hospital/lab/receipt`,
      });
    }
    delayed++;
  }

  return { delayedSpecimensCount: delayed };
}

/**
 * Hourly:
 * Crossmatch reservation expiry (releases units back to available when reservedUntil < now).
 */
export async function runLabCrossmatchExpiry(): Promise<Record<string, number>> {
  const now = new Date();
  let unitsReleased = 0;

  const expiredCrossmatches = await prisma.crossmatch.findMany({
    where: {
      status: 'reserved',
      reservedUntil: { lt: now },
    },
  });

  for (const cm of expiredCrossmatches) {
    const tests = ((cm.tests as any) || []) as any[];
    const reservedUnitIds = tests.filter((t) => t.result === 'compatible').map((t) => t.unitId);

    if (reservedUnitIds.length > 0) {
      await prisma.bloodUnit.updateMany({
        where: { id: { in: reservedUnitIds }, hospitalId: cm.hospitalId, status: 'reserved' },
        data: { status: 'available' },
      });
      unitsReleased += reservedUnitIds.length;
    }

    await prisma.crossmatch.update({
      where: { id: cm.id },
      data: { status: 'expired' },
    });

    await audit({
      userId: 'system:cron',
      hospitalId: cm.hospitalId,
      action: 'lab.blood_bank.reservation_expired',
      module: 'lab',
      entityId: cm.id,
      newValues: { reservedUntil: cm.reservedUntil, releasedCount: reservedUnitIds.length },
    });
  }

  return { expiredCrossmatchesCount: expiredCrossmatches.length, unitsReleased };
}

/**
 * Daily 07:00:
 * Daily QC due reminders for configured active analysers.
 */
export async function runLabDailyQcDueReminders(): Promise<Record<string, number>> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  let remindersSent = 0;

  // Find all active hospitals with lab settings
  const hospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    select: { id: true },
  });

  for (const h of hospitals) {
    // Check analysers that ran QC today
    const runsToday = await prisma.qcRun.findMany({
      where: { hospitalId: h.id, runAt: { gte: startOfDay } },
      select: { analyserCode: true },
    });
    const ranAnalysers = new Set(runsToday.map((r) => r.analyserCode));

    // Get lab technicians
    const techs = await prisma.user.findMany({
      where: { hospitalId: h.id, status: 'active', role: { contains: 'lab' } },
      select: { id: true },
    });

    if (ranAnalysers.size === 0 && techs.length > 0) {
      for (const t of techs) {
        await createNotification(h.id, t.id, {
          type: 'qc_due_reminder',
          title: 'Daily Quality Control Due',
          body: 'Morning routine QC runs are due across all analysers before processing clinical specimens.',
          link: '/hospital/lab/qc',
        });
        remindersSent++;
      }
    }
  }

  return { remindersSent };
}

/**
 * Daily 07:00:
 * Reagent stock expiry warnings (< 30 days) and expired open lots.
 */
export async function runLabReagentExpiryWarnings(): Promise<Record<string, number>> {
  const now = new Date();
  const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  let warningsCreated = 0;

  // Find reagents
  const reagents = await prisma.item.findMany({
    where: {
      category: 'lab_reagent',
      status: 'active',
    },
    take: 100,
  });

  for (const item of reagents) {
    const attr = (item.attributes as any) || {};
    let isNearExpiry = false;
    let reason = '';

    if (attr.expiryDate) {
      const exp = new Date(attr.expiryDate);
      if (exp <= thirtyDaysLater) {
        isNearExpiry = true;
        reason = `expires on ${exp.toDateString()}`;
      }
    }

    if (attr.openedAt && attr.stabilityDaysAfterOpening) {
      const stabilityExpiry = new Date(new Date(attr.openedAt).getTime() + attr.stabilityDaysAfterOpening * 24 * 3600 * 1000);
      if (now > stabilityExpiry) {
        isNearExpiry = true;
        reason = `on-board stability expired on ${stabilityExpiry.toDateString()}`;
      }
    }

    if (isNearExpiry) {
      const techs = await prisma.user.findMany({
        where: { hospitalId: item.hospitalId, status: 'active', role: { contains: 'lab' } },
        select: { id: true },
        take: 3,
      });

      for (const t of techs) {
        await createNotification(item.hospitalId, t.id, {
          type: 'reagent_expiry_warning',
          title: `Reagent Alert: ${item.name}`,
          body: `Reagent ${item.code} (${item.name}) ${reason}. Please review inventory and perform QC or place indent.`,
          link: '/hospital/lab/reagents',
        });
        warningsCreated++;
      }
    }
  }

  return { reagentsChecked: reagents.length, warningsCreated };
}

/**
 * Daily 08:00:
 * Blood units expiring in <= 48 hours alert.
 */
export async function runLabBloodUnitExpiryAlerts(): Promise<Record<string, number>> {
  const now = new Date();
  const fortyEightHoursLater = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  let alertsCreated = 0;

  const expiringUnits = await prisma.bloodUnit.findMany({
    where: {
      status: { in: ['available', 'reserved', 'quarantine'] },
      expiresAt: { lte: fortyEightHoursLater },
    },
  });

  for (const u of expiringUnits) {
    const staff = await prisma.user.findMany({
      where: { hospitalId: u.hospitalId, status: 'active', role: { contains: 'lab' } },
      select: { id: true },
      take: 3,
    });

    for (const s of staff) {
      await createNotification(u.hospitalId, s.id, {
        type: 'blood_expiry_alert',
        title: `Blood Unit Expiring Soon: ${u.unitNo}`,
        body: `Unit ${u.unitNo} (${u.bloodGroup} ${u.component}) expires at ${u.expiresAt.toISOString()}.`,
        link: '/hospital/lab/blood-bank/inventory',
      });
      alertsCreated++;
    }
  }

  return { expiringUnitsCount: expiringUnits.length, alertsCreated };
}

/**
 * Shift ends:
 * Reminds active lab technicians to submit shift handover.
 */
export async function runLabShiftHandoverReminders(): Promise<Record<string, number>> {
  const hospitals = await prisma.hospital.findMany({
    where: { status: 'active' },
    select: { id: true },
  });

  let sent = 0;
  for (const h of hospitals) {
    const techs = await prisma.user.findMany({
      where: { hospitalId: h.id, status: 'active', role: { contains: 'lab' } },
      select: { id: true },
    });

    for (const t of techs) {
      await createNotification(h.id, t.id, {
        type: 'handover_reminder',
        title: 'Shift Handover Due',
        body: 'Shift is concluding soon. Please review draft and submit your lab shift handover to the incoming technician.',
        link: '/hospital/lab/handover',
      });
      sent++;
    }
  }

  return { remindersSent: sent };
}

/**
 * Daily 06:00:
 * Pathologist clinical registration credential check & sample retention discard check.
 */
export async function runLabCredentialAndDiscardCheck(): Promise<Record<string, number>> {
  const now = new Date();
  const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  let credentialsWarned = 0;
  let specimensDiscarded = 0;

  // 1. Pathologist credential expiry warning
  const pathologists = await prisma.user.findMany({
    where: {
      status: 'active',
      OR: [
        { role: { contains: 'pathologist', mode: 'insensitive' } },
        { subRole: { contains: 'pathologist', mode: 'insensitive' } },
      ],
    },
    select: { id: true, hospitalId: true, name: true, profile: true },
  });

  for (const p of pathologists) {
    if (!p.hospitalId) continue;
    const prof = (p.profile as any) || {};
    const expiryStr = prof.clinical?.registration_expiry || prof.registration_expiry;
    if (expiryStr) {
      const expDate = new Date(expiryStr);
      if (expDate <= thirtyDaysLater) {
        await createNotification(p.hospitalId, p.id, {
          type: 'credential_expiry_warning',
          title: 'Pathologist Registration Expiring Soon',
          body: `Your clinical registration expires on ${expDate.toDateString()}. Update credentials to prevent report sign-off blocking.`,
          link: '/hospital/profile',
        });
        credentialsWarned++;
      }
    }
  }

  // 2. Sample discard check
  const discardEligible = await prisma.specimen.findMany({
    where: {
      status: 'completed',
    },
    take: 200,
  });

  for (const s of discardEligible) {
    const storage = (s.storage as any) || {};
    if (storage.discard_after) {
      const discardAfter = new Date(storage.discard_after);
      if (now > discardAfter) {
        await prisma.specimen.update({
          where: { id: s.id },
          data: { status: 'discarded' },
        });
        specimensDiscarded++;
      }
    }
  }

  return { credentialsWarned, specimensDiscarded };
}

/**
 * Daily 08:00:
 * Alerts on outsourced samples past expected partner result date.
 */
export async function runLabOutsourcedOverdueAlerts(): Promise<Record<string, number>> {
  const now = new Date();
  let overdueAlerted = 0;

  const where: any = {
    status: { in: ['sent_out', 'in_process'] },
    outsourced: { not: null },
  };

  const outsourcedSpecimens = await prisma.specimen.findMany({
    where,
    take: 100,
  });

  for (const s of outsourcedSpecimens) {
    const meta = (s.outsourced as any) || {};
    if (meta.expectedAt && new Date(meta.expectedAt) < now) {
      const staff = await prisma.user.findMany({
        where: { hospitalId: s.hospitalId, status: 'active', role: { contains: 'lab' } },
        select: { id: true },
        take: 3,
      });

      for (const st of staff) {
        await createNotification(s.hospitalId, st.id, {
          type: 'outsourced_overdue',
          title: `Outsourced Test Overdue: ${s.barcode}`,
          body: `Sample ${s.barcode} sent to ${meta.partnerName || 'Reference Lab'} was expected by ${new Date(meta.expectedAt).toLocaleDateString()}. Follow-up required.`,
          link: '/hospital/lab/outsourced',
        });
        overdueAlerted++;
      }
    }
  }

  return { outsourcedSpecimensChecked: outsourcedSpecimens.length, overdueAlerted };
}
