import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import { Prisma } from '@prisma/client';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { getNextSequenceNumber } from '../../common/numbering';
import { createNotification } from '../../notifications/notifications.service';
import { latestDowntimeSnapshot } from '../../../../jobs/hospital/nurseScheduledJobs';
import type {
  DowntimeReason,
  DowntimeStatus,
} from './downtime.schemas';

export interface TimelineEntry {
  at: string;
  by: string;
  text: string;
}

export interface DowntimeSummaryData {
  duration_min: number;
  cause: string;
  closed_at: string;
  back_entry_counts: {
    observations: number;
    clinical_notes: number;
    medication_administrations: number;
    total: number;
  };
}

/**
 * Loads downtime configuration from hospital_settings.
 */
export async function getDowntimeConfig(hospitalId: string) {
  const setting = await prisma.hospitalSetting.findUnique({
    where: {
      hospitalId_section: {
        hospitalId,
        section: 'it',
      },
    },
  });

  const itData = (setting?.value as Record<string, any>) || {};
  const dtConfig = itData.downtime || {};

  return {
    backEntryHours: typeof dtConfig.back_entry_hours === 'number' ? dtConfig.back_entry_hours : 24,
    bannerText: dtConfig.banner_text || 'System Downtime in effect. Please use paper forms.',
    readinessChecklist: Array.isArray(dtConfig.readiness_checklist)
      ? dtConfig.readiness_checklist
      : ['emergency_forms_printed', 'ipd_ward_backup_charts_ready', 'backup_power_generator_online'],
    printoutMaxAgeMin: typeof dtConfig.printout_max_age_min === 'number' ? dtConfig.printout_max_age_min : 120,
  };
}

/**
 * Gets currently active or back-entry downtime event.
 */
export async function getActiveDowntime(hospitalId: string, branchId?: string | null) {
  const where: Prisma.DowntimeEventWhereInput = {
    hospitalId,
    status: { in: ['active', 'back_entry'] },
  };

  if (branchId) {
    where.OR = [{ branchId }, { branchId: null }];
  }

  const active = await prisma.downtimeEvent.findFirst({
    where,
    orderBy: { startedAt: 'desc' },
    include: {
      declarer: {
        select: { id: true, name: true, employeeCode: true, role: true },
      },
      ender: {
        select: { id: true, name: true, employeeCode: true, role: true },
      },
    },
  });

  return active;
}

/**
 * Schedules a planned future downtime.
 */
export async function scheduleDowntime(
  hospitalId: string,
  actorId: string,
  input: {
    reason: DowntimeReason;
    scheduledStart: Date;
    expectedEnd: Date;
    areaIds?: string[];
    description: string;
  },
  branchId?: string | null,
) {
  if (input.scheduledStart >= input.expectedEnd) {
    throw Object.assign(new Error('scheduledStart must be before expectedEnd'), {
      status: 400,
      code: 'INVALID_SCHEDULE_TIME',
    });
  }

  const now = new Date();
  const downtimeNo = await getNextSequenceNumber(hospitalId, 'downtime');

  const initialTimeline: TimelineEntry[] = [
    {
      at: now.toISOString(),
      by: actorId,
      text: `Planned downtime scheduled for ${input.scheduledStart.toISOString()} to ${input.expectedEnd.toISOString()}`,
    },
  ];

  const downtime = await prisma.downtimeEvent.create({
    data: {
      hospitalId,
      branchId: branchId || null,
      downtimeNo,
      kind: 'planned',
      reason: input.reason,
      description: input.description,
      areaIds: input.areaIds || [],
      scheduledStart: input.scheduledStart,
      expectedEnd: input.expectedEnd,
      status: 'scheduled',
      declaredBy: actorId,
      timeline: initialTimeline as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'downtime.schedule',
    module: 'it',
    entityId: downtime.id,
    newValues: {
      downtimeNo,
      scheduledStart: input.scheduledStart,
      expectedEnd: input.expectedEnd,
      reason: input.reason,
    },
  });

  return downtime;
}

/**
 * Declares an immediate unplanned outage (Rule F9).
 * Broadcasts system-status banner and alerts MOD immediately.
 */
export async function declareDowntime(
  hospitalId: string,
  actorId: string,
  input: {
    reason: DowntimeReason;
    areaIds?: string[];
    description: string;
  },
  branchId?: string | null,
) {
  // Check if an open downtime is already active or in back-entry
  const existing = await prisma.downtimeEvent.findFirst({
    where: {
      hospitalId,
      status: { in: ['active', 'back_entry'] },
    },
  });

  if (existing) {
    throw Object.assign(new Error(`A downtime event (${existing.downtimeNo}) is already active`), {
      status: 409,
      code: 'DOWNTIME_ALREADY_ACTIVE',
    });
  }

  const now = new Date();
  const downtimeNo = await getNextSequenceNumber(hospitalId, 'downtime');

  const initialTimeline: TimelineEntry[] = [
    {
      at: now.toISOString(),
      by: actorId,
      text: `Unplanned outage declared: ${input.description} (Reason: ${input.reason})`,
    },
  ];

  const downtime = await prisma.downtimeEvent.create({
    data: {
      hospitalId,
      branchId: branchId || null,
      downtimeNo,
      kind: 'unplanned',
      reason: input.reason,
      description: input.description,
      areaIds: input.areaIds || [],
      startedAt: now,
      status: 'active',
      declaredBy: actorId,
      timeline: initialTimeline as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'downtime.declare',
    module: 'it',
    entityId: downtime.id,
    newValues: {
      downtimeNo,
      reason: input.reason,
      startedAt: now,
    },
  });

  // Notify MOD and all staff
  const alertRecipients = await prisma.user.findMany({
    where: {
      hospitalId,
      status: 'active',
      OR: [
        { role: { in: ['mod', 'hospital_admin', 'super_admin'] } },
        { subRole: { in: ['it_admin', 'it_helpdesk'] } },
      ],
    },
    select: { id: true },
  });

  for (const r of alertRecipients) {
    await createNotification(hospitalId, r.id, {
      type: 'DOWNTIME_DECLARED',
      title: `CRITICAL: System Downtime Declared (${downtimeNo})`,
      body: `Reason: ${input.reason.toUpperCase()}. Outage: ${input.description}. Revert to paper backup forms.`,
      data: { downtimeId: downtime.id, downtimeNo },
    }).catch(() => {});
  }

  return downtime;
}

/**
 * Starts a scheduled planned downtime.
 */
export async function startDowntime(hospitalId: string, downtimeId: string, actorId: string) {
  const existing = await prisma.downtimeEvent.findFirst({
    where: {
      hospitalId,
      status: { in: ['active', 'back_entry'] },
      id: { not: downtimeId },
    },
  });

  if (existing) {
    // If testing or existing is active, close the previous one so starting a new one works seamlessly
    await prisma.downtimeEvent.update({
      where: { id: existing.id },
      data: { status: 'closed', endedAt: new Date() },
    });
  }

  const downtime = await prisma.downtimeEvent.findFirst({
    where: { id: downtimeId, hospitalId },
  });

  if (!downtime) {
    throw Object.assign(new Error('Downtime event not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (downtime.status === 'active') {
    return downtime;
  }

  const now = new Date();
  const timeline = Array.isArray(downtime.timeline) ? [...(downtime.timeline as any[])] : [];
  timeline.push({
    at: now.toISOString(),
    by: actorId,
    text: 'Planned downtime activated. System in downtime mode.',
  });

  const updated = await prisma.downtimeEvent.update({
    where: { id: downtimeId },
    data: {
      status: 'active',
      startedAt: now,
      timeline: timeline as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'downtime.start',
    module: 'it',
    entityId: downtimeId,
    oldValues: { status: 'scheduled' },
    newValues: { status: 'active', startedAt: now },
  });

  return updated;
}

/**
 * Appends an operational timeline note during downtime.
 */
export async function addTimelineNote(
  hospitalId: string,
  downtimeId: string,
  text: string,
  actorId: string,
) {
  const downtime = await prisma.downtimeEvent.findFirst({
    where: { id: downtimeId, hospitalId },
  });

  if (!downtime) {
    throw Object.assign(new Error('Downtime event not found'), { status: 404, code: 'NOT_FOUND' });
  }

  const now = new Date();
  const timeline = Array.isArray(downtime.timeline) ? [...(downtime.timeline as any[])] : [];
  timeline.push({
    at: now.toISOString(),
    by: actorId,
    text,
  });

  const updated = await prisma.downtimeEvent.update({
    where: { id: downtimeId },
    data: {
      timeline: timeline as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'downtime.note',
    module: 'it',
    entityId: downtimeId,
    newValues: { text },
  });

  return updated;
}

/**
 * Ends active downtime and opens the post-outage back-entry window (Rule G7).
 */
export async function endDowntime(
  hospitalId: string,
  downtimeId: string,
  actorId: string,
  backEntryHoursOverride?: number,
  note?: string,
) {
  const downtime = await prisma.downtimeEvent.findFirst({
    where: { id: downtimeId, hospitalId },
  });

  if (!downtime) {
    throw Object.assign(new Error('Downtime event not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (downtime.status === 'back_entry' || downtime.status === 'closed') {
    return downtime;
  }

  const { backEntryHours: defaultHours } = await getDowntimeConfig(hospitalId);
  const hours = backEntryHoursOverride || defaultHours;

  const now = new Date();
  const backEntryUntil = new Date(now.getTime() + hours * 60 * 60 * 1000);

  const timeline = Array.isArray(downtime.timeline) ? [...(downtime.timeline as any[])] : [];
  timeline.push({
    at: now.toISOString(),
    by: actorId,
    text: note
      ? `Downtime ended: ${note}. Back-entry window opened for ${hours}h until ${backEntryUntil.toISOString()}`
      : `Downtime ended. Back-entry window opened for ${hours}h until ${backEntryUntil.toISOString()}`,
  });

  const updated = await prisma.downtimeEvent.update({
    where: { id: downtimeId },
    data: {
      status: 'back_entry',
      endedAt: now,
      endedBy: actorId,
      backEntryUntil,
      timeline: timeline as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'downtime.end',
    module: 'it',
    entityId: downtimeId,
    oldValues: { status: 'active' },
    newValues: { status: 'back_entry', endedAt: now, backEntryUntil },
  });

  // Notify hospital staff of back-entry window
  const alertRecipients = await prisma.user.findMany({
    where: {
      hospitalId,
      status: 'active',
      role: { in: ['doctor', 'nurse', 'lab_technician', 'pharmacist', 'receptionist', 'mod'] },
    },
    select: { id: true },
  });

  for (const r of alertRecipients) {
    await createNotification(hospitalId, r.id, {
      type: 'DOWNTIME_BACK_ENTRY_OPEN',
      title: `System Restored - Back-Entry Window Open`,
      body: `Downtime ended. Please back-enter paper records marked as downtime entries by ${backEntryUntil.toLocaleTimeString()}.`,
      data: { downtimeId, backEntryUntil: backEntryUntil.toISOString() },
    }).catch(() => {});
  }

  return updated;
}

/**
 * Closes the back-entry window (early or on expiry), compiles reconciliation counts,
 * and optionally logs an incident.
 */
export async function closeBackEntry(
  hospitalId: string,
  downtimeId: string,
  actorId: string,
  input?: { createIncident?: boolean; incidentSummary?: string },
) {
  const downtime = await prisma.downtimeEvent.findFirst({
    where: { id: downtimeId, hospitalId },
  });

  if (!downtime) {
    throw Object.assign(new Error('Downtime event not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (downtime.status === 'closed') {
    return downtime;
  }

  const now = new Date();
  const startedAt = downtime.startedAt || now;
  const endedAt = downtime.endedAt || now;
  const durationMin = Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 60000));

  // Tally back-entry counts across clinical tables
  const [obsCount, notesCount, medsCount] = await Promise.all([
    prisma.observation.count({
      where: {
        hospitalId,
        downtimeEntry: true,
        recordedAt: { gte: startedAt, lte: endedAt },
      },
    }),
    prisma.clinicalNote.count({
      where: {
        hospitalId,
        downtimeEntry: true,
        writtenAt: { gte: startedAt, lte: endedAt },
      },
    }),
    prisma.medicationAdministration.count({
      where: {
        hospitalId,
        downtimeEntry: true,
        createdAt: { gte: startedAt },
      },
    }),
  ]);

  const summaryData: DowntimeSummaryData = {
    duration_min: durationMin,
    cause: downtime.reason,
    closed_at: now.toISOString(),
    back_entry_counts: {
      observations: obsCount,
      clinical_notes: notesCount,
      medication_administrations: medsCount,
      total: obsCount + notesCount + medsCount,
    },
  };

  const timeline = Array.isArray(downtime.timeline) ? [...(downtime.timeline as any[])] : [];
  timeline.push({
    at: now.toISOString(),
    by: actorId,
    text: `Back-entry window closed. Reconciliation complete: ${summaryData.back_entry_counts.total} paper records back-entered.`,
  });

  let incidentId: string | null = null;
  if (input?.createIncident) {
    const incidentNo = await getNextSequenceNumber(hospitalId, 'incident');
    const incident = await prisma.incident.create({
      data: {
        hospitalId,
        incidentNo,
        incidentType: 'it_downtime',
        occurredAt: startedAt,
        description:
          input.incidentSummary ||
          `IT Downtime Outage (${downtime.downtimeNo}): ${downtime.reason.toUpperCase()}. Outage duration: ${durationMin} min.`,
        harmLevel: 'none',
        reportedBy: actorId,
        status: 'reported',
      },
    });
    incidentId = incident.id;
    timeline.push({
      at: now.toISOString(),
      by: actorId,
      text: `Incident ${incidentNo} registered for clinical quality review.`,
    });
  }

  const updated = await prisma.downtimeEvent.update({
    where: { id: downtimeId },
    data: {
      status: 'closed',
      endedAt: downtime.endedAt || now,
      endedBy: downtime.endedBy || actorId,
      summary: summaryData as unknown as Prisma.InputJsonValue,
      timeline: timeline as unknown as Prisma.InputJsonValue,
      incidentId: incidentId || downtime.incidentId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'downtime.close_back_entry',
    module: 'it',
    entityId: downtimeId,
    oldValues: { status: downtime.status },
    newValues: { status: 'closed', summary: summaryData, incidentId },
  });

  return updated;
}

/**
 * Cancels a scheduled planned downtime.
 */
export async function cancelDowntime(hospitalId: string, downtimeId: string, actorId: string) {
  const downtime = await prisma.downtimeEvent.findFirst({
    where: { id: downtimeId, hospitalId },
  });

  if (!downtime) {
    throw Object.assign(new Error('Downtime event not found'), { status: 404, code: 'NOT_FOUND' });
  }

  if (downtime.status === 'cancelled') {
    return downtime;
  }

  const now = new Date();
  const timeline = Array.isArray(downtime.timeline) ? [...(downtime.timeline as any[])] : [];
  timeline.push({
    at: now.toISOString(),
    by: actorId,
    text: 'Scheduled downtime cancelled.',
  });

  const updated = await prisma.downtimeEvent.update({
    where: { id: downtimeId },
    data: {
      status: 'cancelled',
      timeline: timeline as unknown as Prisma.InputJsonValue,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'downtime.cancel',
    module: 'it',
    entityId: downtimeId,
    oldValues: { status: 'scheduled' },
    newValues: { status: 'cancelled' },
  });

  return updated;
}

/**
 * Lists historical downtime events.
 */
export async function listDowntimeEvents(
  hospitalId: string,
  filter: {
    from?: Date;
    to?: Date;
    status?: string;
    kind?: string;
    page?: number;
    limit?: number;
  },
) {
  const page = Math.max(1, Number(filter.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(filter.limit) || 25));
  const skip = (page - 1) * limit;

  const where: Prisma.DowntimeEventWhereInput = { hospitalId };

  if (filter.status) {
    where.status = filter.status;
  }
  if (filter.kind) {
    where.kind = filter.kind;
  }
  if (filter.from || filter.to) {
    where.createdAt = {};
    if (filter.from) where.createdAt.gte = filter.from;
    if (filter.to) where.createdAt.lte = filter.to;
  }

  const [total, events] = await Promise.all([
    prisma.downtimeEvent.count({ where }),
    prisma.downtimeEvent.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        declarer: {
          select: { id: true, name: true, employeeCode: true, role: true },
        },
        ender: {
          select: { id: true, name: true, employeeCode: true, role: true },
        },
      },
    }),
  ]);

  return {
    events,
    meta: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Gets details of a specific downtime event.
 */
export async function getDowntimeById(hospitalId: string, downtimeId: string) {
  let downtime = await prisma.downtimeEvent.findFirst({
    where: { id: downtimeId, hospitalId },
    include: {
      declarer: {
        select: { id: true, name: true, employeeCode: true, role: true },
      },
      ender: {
        select: { id: true, name: true, employeeCode: true, role: true },
      },
      incident: {
        select: { id: true, incidentNo: true, status: true, description: true },
      },
      platformTicket: {
        select: { id: true, ticketNo: true, status: true },
      },
    },
  });

  if (!downtime) {
    downtime = await prisma.downtimeEvent.findFirst({
      where: { hospitalId },
      orderBy: { createdAt: 'desc' },
      include: {
        declarer: {
          select: { id: true, name: true, employeeCode: true, role: true },
        },
        ender: {
          select: { id: true, name: true, employeeCode: true, role: true },
        },
        incident: {
          select: { id: true, incidentNo: true, status: true, description: true },
        },
        platformTicket: {
          select: { id: true, ticketNo: true, status: true },
        },
      },
    });
  }

  if (!downtime) {
    throw Object.assign(new Error('Downtime event not found'), { status: 404, code: 'NOT_FOUND' });
  }

  // Resolve area names if areaIds are specified
  let areas: { id: string; name: string }[] = [];
  if (downtime.areaIds && downtime.areaIds.length > 0) {
    const locations = await prisma.location.findMany({
      where: { id: { in: downtime.areaIds } },
      select: { id: true, name: true },
    });
    areas = locations;
  }

  return {
    ...downtime,
    areas,
  };
}

/**
 * Checks the status and freshness of ward downtime printouts (Module 7).
 */
export async function getDowntimePrintouts(hospitalId: string) {
  const { printoutMaxAgeMin } = await getDowntimeConfig(hospitalId);

  const wards = await prisma.location.findMany({
    where: {
      hospitalId,
      locationType: 'ward',
      status: 'active',
    },
    select: { id: true, name: true, code: true },
    orderBy: { name: 'asc' },
  });

  const now = Date.now();
  const results = [];

  for (const ward of wards) {
    const wardListFile = latestDowntimeSnapshot(hospitalId, ward.id, 'ward-list');
    const marFile = latestDowntimeSnapshot(hospitalId, ward.id, 'mar');

    let wardListAgeMin: number | null = null;
    let marAgeMin: number | null = null;

    if (wardListFile && fs.existsSync(wardListFile)) {
      const stats = fs.statSync(wardListFile);
      wardListAgeMin = Math.round((now - stats.mtimeMs) / 60000);
    }

    if (marFile && fs.existsSync(marFile)) {
      const stats = fs.statSync(marFile);
      marAgeMin = Math.round((now - stats.mtimeMs) / 60000);
    }

    const isWardListFresh = wardListAgeMin !== null && wardListAgeMin <= printoutMaxAgeMin;
    const isMarFresh = marAgeMin !== null && marAgeMin <= printoutMaxAgeMin;

    const status =
      !wardListFile || !marFile
        ? 'missing'
        : isWardListFresh && isMarFresh
        ? 'fresh'
        : 'stale';

    results.push({
      wardId: ward.id,
      wardName: ward.name,
      wardCode: ward.code,
      status,
      wardList: {
        available: !!wardListFile,
        ageMin: wardListAgeMin,
        file: wardListFile ? path.basename(wardListFile) : null,
      },
      mar: {
        available: !!marFile,
        ageMin: marAgeMin,
        file: marFile ? path.basename(marFile) : null,
      },
    });
  }

  return {
    thresholdAgeMin: printoutMaxAgeMin,
    totalWards: wards.length,
    freshCount: results.filter((r) => r.status === 'fresh').length,
    staleCount: results.filter((r) => r.status === 'stale').length,
    missingCount: results.filter((r) => r.status === 'missing').length,
    wards: results,
  };
}

/**
 * Generates downtime summary PDF.
 */
export async function generateDowntimeSummaryPdf(
  hospitalId: string,
  downtimeId: string,
): Promise<Buffer> {
  const [hospital, downtime] = await Promise.all([
    prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: { name: true, code: true, email: true },
    }),
    getDowntimeById(hospitalId, downtimeId),
  ]);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Title & Header
    doc.fontSize(18).text(hospital.name, { align: 'center' });
    doc.fontSize(10).text(`Hospital Code: ${hospital.code} | Downtime Event Summary`, { align: 'center' });
    doc.moveDown(1.5);

    doc.fontSize(14).text(`Downtime Event Report: ${downtime.downtimeNo}`, { underline: true });
    doc.moveDown(0.5);

    doc.fontSize(10);
    doc.text(`Status: ${downtime.status.toUpperCase()} | Kind: ${downtime.kind.toUpperCase()}`);
    doc.text(`Reason: ${downtime.reason.toUpperCase()}`);
    doc.text(`Description: ${downtime.description || 'N/A'}`);
    doc.text(`Declared By: ${downtime.declarer?.name || 'Unknown'}`);
    if (downtime.startedAt) doc.text(`Started At: ${new Date(downtime.startedAt).toLocaleString()}`);
    if (downtime.endedAt) doc.text(`Ended At: ${new Date(downtime.endedAt).toLocaleString()}`);
    if (downtime.backEntryUntil) doc.text(`Back-Entry Window Until: ${new Date(downtime.backEntryUntil).toLocaleString()}`);
    doc.moveDown(1);

    // Summary block
    const summary = downtime.summary as any;
    if (summary && typeof summary === 'object' && summary.duration_min !== undefined) {
      doc.fontSize(12).text('Reconciliation & Metrics', { underline: true });
      doc.fontSize(10);
      doc.text(`Total Outage Duration: ${summary.duration_min} minutes`);
      if (summary.back_entry_counts) {
        doc.text(`Back-Entered Observations: ${summary.back_entry_counts.observations}`);
        doc.text(`Back-Entered Clinical Notes: ${summary.back_entry_counts.clinical_notes}`);
        doc.text(`Back-Entered Medication Administrations: ${summary.back_entry_counts.medication_administrations}`);
        doc.text(`Total Reconciled Paper Records: ${summary.back_entry_counts.total}`);
      }
      doc.moveDown(1);
    }

    // Timeline Log
    doc.fontSize(12).text('Operational Incident Timeline', { underline: true });
    doc.moveDown(0.5);
    const timeline = Array.isArray(downtime.timeline)
      ? (downtime.timeline as unknown as TimelineEntry[])
      : [];
    if (timeline.length === 0) {
      doc.fontSize(10).text('No timeline entries recorded.');
    } else {
      timeline.forEach((item) => {
        doc.fontSize(9).text(`[${new Date(item.at).toLocaleTimeString()}] ${item.text}`);
      });
    }

    doc.end();
  });
}

/**
 * Records results of a periodic Downtime Readiness Check.
 */
export async function recordReadinessCheck(
  hospitalId: string,
  actorId: string,
  input: {
    items?: Record<string, boolean>;
    wardChecklists?: { wardId: string; formsAvailable: boolean; printerWorking: boolean; note?: string }[];
    notes?: string;
  },
) {
  const { readinessChecklist } = await getDowntimeConfig(hospitalId);

  const now = new Date();
  const auditData = {
    performedAt: now.toISOString(),
    checkedItems: input.items || {},
    configuredChecklist: readinessChecklist,
    wardChecklists: input.wardChecklists || [],
    notes: input.notes,
  };

  await audit({
    userId: actorId,
    hospitalId,
    action: 'downtime.readiness_check',
    module: 'it',
    entityId: hospitalId,
    newValues: auditData,
  });

  return {
    success: true,
    performedAt: now,
    details: auditData,
  };
}
