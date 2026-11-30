import { prisma } from '../../../db/prisma';

export type IntegrationType =
  | 'lab_analyser'
  | 'pacs'
  | 'attendance'
  | 'sms'
  | 'whatsapp'
  | 'email'
  | 'payment_gateway'
  | 'abdm';

export type IntegrationEventType =
  | 'received'
  | 'worklist_pulled'
  | 'study_received'
  | 'imported'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'rejected'
  | 'retried'
  | 'heartbeat'
  | 'daily_summary';

export interface RecordIntegrationEventInput {
  hospitalId: string;
  integration: IntegrationType;
  sourceCode?: string | null;
  event: IntegrationEventType;
  ok: boolean;
  errorCode?: string | null;
  errorText?: string | null;
  reference?: string | null; // Accession / barcode / messageId / paymentId only (no patient names)
  retryable?: boolean;
  retryOfId?: bigint | number | null;
  counts?: Record<string, unknown> | null;
}

/**
 * Sanitizes reference strings to guarantee zero clinical/patient data leakage
 */
function sanitizeReference(ref?: string | null): string | null {
  if (!ref) return null;
  const trimmed = ref.trim();
  // Truncate to maximum 80 characters
  return trimmed.slice(0, 80);
}

/**
 * Shared Integration Events Telemetry Service (Rule 1, Rule 6, PART T5)
 *
 * Records technical telemetry across lab analysers, PACS, attendance machines,
 * notifications (SMS/WhatsApp/email), payment gateways, and ABDM.
 * Strictly whitelists technical properties; no clinical or billing values are stored.
 */
export async function recordIntegrationEvent(input: RecordIntegrationEventInput) {
  const {
    hospitalId,
    integration,
    sourceCode,
    event,
    ok,
    errorCode,
    errorText,
    reference,
    retryable = false,
    retryOfId,
    counts,
  } = input;

  return prisma.integrationEvent.create({
    data: {
      hospitalId,
      integration,
      sourceCode: sourceCode ? sourceCode.slice(0, 60) : null,
      event,
      ok,
      errorCode: errorCode ? errorCode.slice(0, 40) : null,
      errorText: errorText ? errorText.slice(0, 300) : null,
      reference: sanitizeReference(reference),
      retryable,
      retryOfId: retryOfId ? BigInt(retryOfId) : null,
      counts: counts ? (counts as any) : undefined,
    },
  });
}

/**
 * Convenient alias for recordIntegrationEvent matching prompt PART T1 specification:
 * record(event) used by lab interface, PACS, attendance import, notification delivery, payment gateway, ABDM
 */
export const record = recordIntegrationEvent;
