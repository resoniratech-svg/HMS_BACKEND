import { prisma } from '../../../db/prisma';

export interface ResolvedPrinter {
  deviceId: string;
  name: string;
  deviceType: string;
  paperSize?: string | null;
  labelSize?: string | null;
  method: 'agent' | 'browser';
}

export interface ResolvedPrinterResult {
  method: 'agent' | 'browser';
  printer: ResolvedPrinter | null;
}

/**
 * Shared Print-Routing Resolution Service (Rule C1, G4, PART T5)
 *
 * Resolves the target physical/queue printer for any place and document type:
 * 1. Specific mapping for printType at place -> if device status is 'working'
 * 2. Backup printer for place -> if working
 * 3. Default printer for place -> if working AND capable of the requested paper/label format
 * 4. Fallback to client browser print dialog { method: 'browser', printer: null }
 */
export async function resolvePrinter(
  hospitalId: string,
  locationId?: string | null,
  printType?: string | null,
): Promise<ResolvedPrinterResult> {
  const browserFallback: ResolvedPrinterResult = { method: 'browser', printer: null };

  if (!hospitalId || !locationId) {
    return browserFallback;
  }

  // 1. Fetch IT print routing settings
  const itSetting = await prisma.hospitalSetting.findUnique({
    where: { hospitalId_section: { hospitalId, section: 'it' } },
  });

  const routing = (itSetting?.value as any)?.print_routing?.places?.[locationId];
  if (!routing) {
    return browserFallback;
  }

  // Collect candidate printer IDs in resolution order
  const typeMapping = printType ? routing.by_type?.[printType] : null;
  const candidateIds: Array<{ deviceId: string; paperSize?: string | null; labelSize?: string | null; isTypeSpecific: boolean }> = [];

  if (typeMapping?.device_id) {
    candidateIds.push({
      deviceId: typeMapping.device_id,
      paperSize: typeMapping.paper_size,
      labelSize: typeMapping.label_size,
      isTypeSpecific: true,
    });
  }

  if (routing.default_printer_id) {
    candidateIds.push({
      deviceId: routing.default_printer_id,
      paperSize: typeMapping?.paper_size,
      labelSize: typeMapping?.label_size,
      isTypeSpecific: false,
    });
  }

  if (routing.backup_printer_id) {
    candidateIds.push({
      deviceId: routing.backup_printer_id,
      paperSize: typeMapping?.paper_size,
      labelSize: typeMapping?.label_size,
      isTypeSpecific: false,
    });
  }

  if (candidateIds.length === 0) {
    return browserFallback;
  }

  // Fetch candidate devices from database
  const uniqueDeviceIds = Array.from(new Set(candidateIds.map((c) => c.deviceId)));
  const devices = await prisma.device.findMany({
    where: {
      id: { in: uniqueDeviceIds },
      hospitalId,
    },
  });

  const deviceMap = new Map(devices.map((d) => [d.id, d]));

  for (const candidate of candidateIds) {
    const device = deviceMap.get(candidate.deviceId);
    if (!device) continue;

    // Must be in operational 'working' status
    if (device.status !== 'working') continue;

    // For default/backup fallback on label or wristband types, verify capability
    if (!candidate.isTypeSpecific && printType) {
      const caps = (device.capabilities as any) || {};
      const supportedTypes = Array.isArray(caps.supported_types) ? caps.supported_types : [];
      const labelTypes = ['wristband', 'sample_label'];

      if (labelTypes.includes(printType)) {
        // Needs dedicated label/wristband device type or explicitly declared capability
        const isDedicatedType = device.deviceType === `${printType}_printer` || device.deviceType === 'label_printer';
        const hasCapability = supportedTypes.includes(printType);
        if (!isDedicatedType && !hasCapability) {
          continue; // printer not capable of wristband / label format
        }
      }
    }

    return {
      method: 'agent',
      printer: {
        deviceId: device.id,
        name: device.name,
        deviceType: device.deviceType,
        paperSize: candidate.paperSize ?? (device.capabilities as any)?.paper_size ?? null,
        labelSize: candidate.labelSize ?? (device.capabilities as any)?.label_size ?? null,
        method: 'agent',
      },
    };
  }

  return browserFallback;
}
