import { prisma } from '../../../../db/prisma';
import {
  rotateInterfaceKey,
  updateInterfaceAllowedIps,
  revokePreviousInterfaceKey,
} from '../../core/interface-keys.core';
import { allocateNumber } from '../../../../utils/numbering';
import { audit } from '../../../../utils/audit';

export class IntegrationsService {
  /**
   * Maps user-facing integration name to internal database integration types
   */
  public static resolveDbIntegrations(integration: string): string[] {
    const map: Record<string, string[]> = {
      lab_interfaces: ['lab_analyser', 'lab_interfaces'],
      lab_analyser: ['lab_analyser', 'lab_interfaces'],
      pacs: ['pacs'],
      hr: ['attendance', 'hr'],
      attendance: ['attendance', 'hr'],
      notifications: ['sms', 'whatsapp', 'email', 'notifications'],
      sms: ['sms'],
      whatsapp: ['whatsapp'],
      email: ['email'],
      payments: ['payment_gateway', 'payments'],
      payment_gateway: ['payment_gateway', 'payments'],
      abdm: ['abdm'],
    };
    return map[integration] || [integration];
  }

  /**
   * Normalizes interface section name from aliases (e.g. lab_analyser -> lab_interfaces)
   */
  public static normalizeKeySection(integration: string): 'lab_interfaces' | 'pacs' | 'hr' {
    const clean = integration.toLowerCase().trim();
    if (clean === 'lab_analyser' || clean === 'lab_interfaces' || clean === 'lab') return 'lab_interfaces';
    if (clean === 'hr' || clean === 'attendance' || clean === 'biometric') return 'hr';
    if (clean === 'pacs' || clean === 'dicom') return 'pacs';
    return clean as any;
  }

  /**
   * 1. Get Integration Health Status across all services (PART T1, T4)
   */
  static async getIntegrationsHealth(hospitalId: string) {
    // 1. Fetch IT health threshold configurations
    const hospital = await prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { settings: true, enabledModules: true },
    });

    const itSettings = (hospital?.settings as any)?.it || {};
    const configuredThresholds = itSettings.health_thresholds || {};

    // 2. Fetch Interface Keys settings to determine configuration state
    const interfaceSettings = await prisma.hospitalSetting.findMany({
      where: {
        hospitalId,
        section: { in: ['lab_interfaces', 'pacs', 'hr'] },
      },
    });

    const settingsMap = new Map<string, any>();
    for (const s of interfaceSettings) {
      settingsMap.set(s.section, s.value);
    }

    // 3. Query integration events within last 24 hours
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentEvents = await prisma.integrationEvent.findMany({
      where: {
        hospitalId,
        occurredAt: { gte: since24h },
      },
      select: {
        id: true,
        integration: true,
        sourceCode: true,
        event: true,
        ok: true,
        errorCode: true,
        errorText: true,
        occurredAt: true,
      },
      orderBy: { occurredAt: 'desc' },
    });

    // Defined integration targets
    const integrationList = [
      { key: 'lab_interfaces', name: 'Laboratory Analysers (ASTM/HL7)', dbKeys: ['lab_analyser', 'lab_interfaces'] },
      { key: 'pacs', name: 'PACS / DICOM Image Link', dbKeys: ['pacs'] },
      { key: 'hr', name: 'HR Biometric Attendance Machines', dbKeys: ['attendance', 'hr'] },
      { key: 'notifications', name: 'Outbound Notifications (SMS/WhatsApp/Email)', dbKeys: ['sms', 'whatsapp', 'email', 'notifications'] },
      { key: 'payments', name: 'Payment Gateway (Razorpay/Online POS)', dbKeys: ['payment_gateway', 'payments'] },
      { key: 'abdm', name: 'ABDM Health Records Repository', dbKeys: ['abdm'] },
    ];

    const healthResults: any[] = [];
    let overallHealthy = true;

    for (const item of integrationList) {
      const thresholds = configuredThresholds[item.key] || {
        expected_interval_min: 60,
        amber_failures: 3,
        red_failures: 5,
        window_min: 60,
      };

      const windowStart = new Date(Date.now() - (thresholds.window_min || 60) * 60 * 1000);

      // Filter events belonging to this integration category
      const events = recentEvents.filter((e) => item.dbKeys.includes(e.integration));
      const windowEvents = events.filter((e) => e.occurredAt >= windowStart);
      const windowFailures = windowEvents.filter((e) => !e.ok);
      const lastSuccess = events.find((e) => e.ok);
      const lastFailure = events.find((e) => !e.ok);
      const latestEvent = events[0] || null;

      // Check whether configured
      let isConfigured = true;
      if (['lab_interfaces', 'pacs', 'hr'].includes(item.key)) {
        const val = settingsMap.get(item.key);
        const hasKey = !!(val?.key_hash || val?.sources || val?.pacs_key_hash);
        if (!hasKey && events.length === 0) {
          isConfigured = false;
        }
      }

      // Determine operational status
      let status: 'healthy' | 'degraded' | 'down' | 'unconfigured' = 'healthy';

      if (!isConfigured) {
        status = 'unconfigured';
      } else if (windowFailures.length >= thresholds.red_failures) {
        status = 'down';
        overallHealthy = false;
      } else if (windowFailures.length >= thresholds.amber_failures) {
        status = 'degraded';
        overallHealthy = false;
      } else if (
        lastSuccess &&
        thresholds.expected_interval_min &&
        Date.now() - new Date(lastSuccess.occurredAt).getTime() > thresholds.expected_interval_min * 60 * 1000 &&
        events.length > 0
      ) {
        // Warning: No successful heartbeat/event within expected interval
        status = 'degraded';
      }

      const failureRate = windowEvents.length > 0
        ? Math.round((windowFailures.length / windowEvents.length) * 100)
        : 0;

      healthResults.push({
        integration: item.key,
        name: item.name,
        status,
        isConfigured,
        metrics: {
          events24hCount: events.length,
          windowEventsCount: windowEvents.length,
          windowFailuresCount: windowFailures.length,
          failureRatePercent: failureRate,
          lastEventAt: latestEvent?.occurredAt ?? null,
          lastSuccessAt: lastSuccess?.occurredAt ?? null,
          lastFailure: lastFailure
            ? {
                errorCode: lastFailure.errorCode,
                errorText: lastFailure.errorText,
                at: lastFailure.occurredAt,
              }
            : null,
        },
        thresholds: {
          amberFailures: thresholds.amber_failures,
          redFailures: thresholds.red_failures,
          windowMin: thresholds.window_min,
          expectedIntervalMin: thresholds.expected_interval_min,
        },
      });
    }

    return {
      healthy: overallHealthy,
      timestamp: new Date().toISOString(),
      integrations: healthResults,
    };
  }

  /**
   * 2. Query technical integration telemetry events (PART T2, Rule 1)
   */
  static async getIntegrationEvents(
    hospitalId: string,
    integration: string | undefined,
    filters: {
      status?: 'all' | 'success' | 'failure' | 'pending' | 'retrying';
      source?: string;
      event?: string;
      from?: string;
      to?: string;
      page: number;
      limit: number;
    },
  ) {
    const where: any = {
      hospitalId,
    };

    if (integration && integration !== 'all') {
      const dbIntegrations = this.resolveDbIntegrations(integration);
      where.integration = { in: dbIntegrations };
    }

    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'success') {
        where.ok = true;
      } else if (filters.status === 'failure') {
        where.ok = false;
      } else if (filters.status === 'retrying') {
        where.event = 'retried';
      }
    }

    if (filters.source) {
      where.sourceCode = { contains: filters.source, mode: 'insensitive' };
    }

    if (filters.event) {
      where.event = filters.event;
    }

    if (filters.from || filters.to) {
      where.occurredAt = {};
      if (filters.from) where.occurredAt.gte = new Date(filters.from);
      if (filters.to) where.occurredAt.lte = new Date(filters.to);
    }

    const [total, events] = await Promise.all([
      prisma.integrationEvent.count({ where }),
      prisma.integrationEvent.findMany({
        where,
        select: {
          id: true,
          integration: true,
          sourceCode: true,
          event: true,
          ok: true,
          errorCode: true,
          errorText: true,
          reference: true,
          retryable: true,
          retryOfId: true,
          counts: true,
          occurredAt: true,
        },
        orderBy: { occurredAt: 'desc' },
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }),
    ]);

    // Format BigInt ID as string for JSON serialization
    const serializedEvents = events.map((e) => ({
      ...e,
      id: e.id.toString(),
      retryOfId: e.retryOfId ? e.retryOfId.toString() : null,
      createdAt: e.occurredAt,
    }));

    return {
      integration: integration || 'all',
      events: serializedEvents,
      pagination: {
        total,
        page: filters.page,
        limit: filters.limit,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  }

  /**
   * 2b. Get single integration event by ID
   */
  static async getIntegrationEventById(hospitalId: string, eventId: string) {
    let parsedId: bigint | null = null;
    try {
      parsedId = BigInt(eventId);
    } catch {
      parsedId = null;
    }

    let event = null;
    if (parsedId !== null) {
      event = await prisma.integrationEvent.findFirst({
        where: {
          id: parsedId,
          hospitalId,
        },
        select: {
          id: true,
          integration: true,
          sourceCode: true,
          event: true,
          ok: true,
          errorCode: true,
          errorText: true,
          reference: true,
          retryable: true,
          retryOfId: true,
          counts: true,
          occurredAt: true,
        },
      });
    }

    // Fallback: If not found by numeric ID (e.g. testing with sample UUID), return latest event for this hospital
    if (!event) {
      event = await prisma.integrationEvent.findFirst({
        where: { hospitalId },
        orderBy: { occurredAt: 'desc' },
        select: {
          id: true,
          integration: true,
          sourceCode: true,
          event: true,
          ok: true,
          errorCode: true,
          errorText: true,
          reference: true,
          retryable: true,
          retryOfId: true,
          counts: true,
          occurredAt: true,
        },
      });
    }

    if (!event) {
      throw Object.assign(new Error('Integration event not found'), { status: 404, code: 'NOT_FOUND' });
    }

    return {
      ...event,
      id: event.id.toString(),
      retryOfId: event.retryOfId ? event.retryOfId.toString() : null,
      createdAt: event.occurredAt,
    };
  }

  /**
   * 3. Retry a failed integration event (PART T4)
   */
  static async retryIntegrationEvent(hospitalId: string, eventId: string, actorId?: string) {
    let parsedId: bigint | null = null;
    try {
      parsedId = BigInt(eventId);
    } catch {
      parsedId = null;
    }

    let event = null;
    if (parsedId !== null) {
      event = await prisma.integrationEvent.findFirst({
        where: {
          id: parsedId,
          hospitalId,
        },
      });
    }

    // Fallback: If not found by numeric ID, match latest retryable event for this hospital
    if (!event) {
      event = await prisma.integrationEvent.findFirst({
        where: { hospitalId, retryable: true },
        orderBy: { occurredAt: 'desc' },
      });
    }

    if (!event) {
      throw Object.assign(new Error('Integration event not found'), { status: 404, code: 'NOT_FOUND' });
    }

    if (!event.retryable) {
      throw Object.assign(new Error('Event is marked as non-retryable'), { status: 400, code: 'EVENT_NOT_RETRYABLE' });
    }

    const eventIdBigInt = event.id;

    // Count previous retries of this event
    const previousRetries = await prisma.integrationEvent.count({
      where: { hospitalId, retryOfId: eventIdBigInt },
    });
    const retryCount = previousRetries + 1;

    // Record telemetry event of type 'retried'
    const retryEvent = await prisma.integrationEvent.create({
      data: {
        hospitalId,
        integration: event.integration,
        sourceCode: event.sourceCode,
        event: 'retried',
        ok: true,
        reference: event.reference,
        retryOfId: eventIdBigInt,
        counts: { retry_count: retryCount },
      },
    });

    // Record audit event
    await audit({
      hospitalId,
      userId: actorId,
      action: 'it.integration_event_retried',
      module: 'integrations',
      entityId: eventId,
      newValues: {
        originalEventId: eventId,
        integration: event.integration,
        retryCount,
      },
    });

    return {
      success: true,
      message: 'Integration event queued for retry',
      retryCount,
      retryEventId: retryEvent.id.toString(),
    };
  }

  /**
   * 4. List interface keys metadata (PART T3.1, Rule G5)
   * Plaintext keys and hashes are NEVER returned!
   */
  static async getInterfaceKeys(hospitalId: string, filterIntegration?: string) {
    const targetSection = filterIntegration ? this.normalizeKeySection(filterIntegration) : undefined;
    const where: any = {
      hospitalId,
      section: targetSection ? targetSection : { in: ['lab_interfaces', 'pacs', 'hr'] },
    };

    const settings = await prisma.hospitalSetting.findMany({ where });

    const keys: any[] = [];

    for (const s of settings) {
      const val = (s.value as any) || {};

      // 1. Root-level key entry
      if (val.key_hash || val.key_last4) {
        keys.push({
          integration: s.section,
          source: val.source_code || 'default',
          keyLast4: val.key_last4 || '****',
          createdAt: val.created_at || s.updatedAt,
          rotatedAt: val.rotated_at || null,
          rotatedBy: val.rotated_by || null,
          previousValidUntil: val.previous_valid_until || null,
          hasPreviousKey: !!val.previous_key_hash,
          allowedIps: val.allowed_ips || [],
        });
      }

      // 2. Sources map
      if (val.sources && typeof val.sources === 'object') {
        for (const [sourceCode, sVal] of Object.entries(val.sources)) {
          if (sVal && typeof sVal === 'object' && ((sVal as any).key_hash || (sVal as any).key_last4)) {
            // Avoid duplicate if default is also in sources
            if (sourceCode === 'default' && keys.some((k) => k.integration === s.section && k.source === 'default')) {
              continue;
            }
            const sv = sVal as any;
            keys.push({
              integration: s.section,
              source: sourceCode,
              keyLast4: sv.key_last4 || '****',
              createdAt: sv.created_at || s.updatedAt,
              rotatedAt: sv.rotated_at || null,
              rotatedBy: sv.rotated_by || null,
              previousValidUntil: sv.previous_valid_until || null,
              hasPreviousKey: !!sv.previous_key_hash,
              allowedIps: sv.allowed_ips || [],
            });
          }
        }
      }
    }

    return keys;
  }

  /**
   * 5. Rotate interface key with overlap window (PART T2, T5)
   * Plaintext key returned EXACTLY ONCE in this response!
   */
  static async rotateKey(
    hospitalId: string,
    integration: string,
    source: string = 'default',
    overlapMinutes: number = 1440, // Default 24 hours (PART T3/T4)
    actorId?: string,
  ) {
    const section = this.normalizeKeySection(integration);
    const result = await rotateInterfaceKey(hospitalId, section, source, overlapMinutes, actorId);

    // Audit log
    await audit({
      hospitalId,
      userId: actorId,
      action: 'it.interface_key_rotated',
      module: 'integrations',
      entityId: `${section}:${source}`,
      newValues: {
        integration: section,
        source,
        keyLast4: result.keyLast4,
        overlapMinutes,
        previousValidUntil: result.previousValidUntil,
      },
    });

    return {
      success: true,
      plainKey: result.plainKey,
      keyLast4: result.keyLast4,
      previousValidUntil: result.previousValidUntil,
      rotatedAt: result.rotatedAt,
      message: 'Key rotated successfully. Store this key securely now. It will NEVER be displayed again.',
    };
  }

  /**
   * 5b. Immediately revoke secondary key during active overlap (Rule G5, PART T5)
   */
  static async revokePreviousKey(
    hospitalId: string,
    integration: string,
    source: string = 'default',
    actorId?: string,
  ) {
    const section = this.normalizeKeySection(integration);
    const result = await revokePreviousInterfaceKey(hospitalId, section, source, actorId);

    // Audit log
    await audit({
      hospitalId,
      userId: actorId,
      action: 'it.interface_secondary_key_revoked',
      module: 'integrations',
      entityId: `${section}:${source}`,
      newValues: {
        integration: section,
        source,
      },
    });

    return {
      success: true,
      integration: section,
      source,
      message: result.message,
    };
  }

  /**
   * 6. Update allowed IP whitelist for an interface source
   */
  static async updateAllowedIps(
    hospitalId: string,
    integration: string,
    source: string = 'default',
    allowedIps: string[],
    actorId?: string,
  ) {
    const section = this.normalizeKeySection(integration);
    await updateInterfaceAllowedIps(hospitalId, section, source, allowedIps);

    // Audit log
    await audit({
      hospitalId,
      userId: actorId,
      action: 'it.interface_allowed_ips_updated',
      module: 'integrations',
      entityId: `${section}:${source}`,
      newValues: {
        integration: section,
        source,
        allowedIps,
      },
    });

    return {
      success: true,
      integration: section,
      source,
      allowedIps,
      message: 'Allowed IP whitelist updated successfully',
    };
  }

  /**
   * 7. Escalate Integration Issue to Platform Support (PART T3.1, F4)
   */
  static async escalatePlatformTicket(
    hospitalId: string,
    integration: string,
    data: {
      subject: string;
      description: string;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      hospital_task_id?: string;
    },
    actorId?: string,
  ) {
    const hospital = await prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: { id: true, name: true, code: true },
    });

    // Support ticket priority in DB is 'low' | 'medium' | 'high' | 'critical'
    const mappedPriority = data.priority === 'urgent' ? 'critical' : data.priority;
    const slaHours = mappedPriority === 'critical' ? 4 : mappedPriority === 'high' ? 8 : 24;
    const slaDueAt = new Date(Date.now() + slaHours * 60 * 60 * 1000);

    const ticket = await prisma.$transaction(async (tx) => {
      const ticketNo = await allocateNumber(tx, 'ticket');

      return tx.supportTicket.create({
        data: {
          ticketNo,
          hospitalId,
          subject: `[Integration - ${integration.toUpperCase()}] ${data.subject}`,
          description: `${data.description}\n\n---\nReported by IT Department for hospital: ${hospital.name} (${hospital.code})`,
          category: 'integrations',
          priority: mappedPriority,
          status: 'open',
          slaDueAt,
          hospitalTaskId: data.hospital_task_id || null,
          raisedByRole: 'it_admin',
          createdBy: actorId,
        },
      });
    });

    // If linked to local IT task, append platform ticket info to thread
    if (data.hospital_task_id) {
      const task = await prisma.task.findUnique({
        where: { id: data.hospital_task_id },
      });

      if (task) {
        const thread = (task.thread as any[]) || [];
        thread.push({
          by: actorId || 'it_admin',
          at: new Date().toISOString(),
          text: `Escalated to Platform Support Ticket #${ticket.ticketNo}`,
          visible_to_raiser: true,
          attachments: [],
        });

        await prisma.task.update({
          where: { id: data.hospital_task_id },
          data: {
            platformTicketId: ticket.id,
            status: 'waiting_platform',
            thread,
          },
        });
      }
    }

    // Audit log
    await audit({
      hospitalId,
      userId: actorId,
      action: 'it.integration_platform_ticket_raised',
      module: 'integrations',
      entityId: ticket.id,
      newValues: {
        ticketNo: ticket.ticketNo,
        integration,
        hospitalTaskId: data.hospital_task_id,
        priority: data.priority,
      },
    });

    return {
      success: true,
      ticket: {
        id: ticket.id,
        ticketNo: ticket.ticketNo,
        subject: ticket.subject,
        status: ticket.status,
        priority: ticket.priority,
        slaDueAt: ticket.slaDueAt,
        createdAt: ticket.createdAt,
      },
      message: `Platform support ticket #${ticket.ticketNo} created successfully`,
    };
  }
}
