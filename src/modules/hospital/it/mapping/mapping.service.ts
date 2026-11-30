import PDFDocument from 'pdfkit';
import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { resolvePrinter, ResolvedPrinterResult } from '../../core/print-routing.core';
import {
  UpdatePlaceMappingInput,
  CopyMappingInput,
  PRINT_TYPES,
} from './mapping.schemas';

export class MappingService {
  /**
   * List places (counters, wards, desks, rooms) with their current print routing configuration
   */
  static async listPlacesWithMapping(hospitalId: string, locationType?: string, branchId?: string) {
    const where: any = {
      hospitalId,
      status: 'active',
      locationType: locationType ? locationType : { in: ['counter', 'ward', 'room', 'bed', 'desk', 'pharmacy', 'lab', 'radiology'] },
    };

    if (branchId) {
      where.OR = [{ branchId }, { branchId: null }];
    }

    const [places, itSettings] = await Promise.all([
      prisma.location.findMany({
        where,
        orderBy: [{ locationType: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          code: true,
          locationType: true,
          branchId: true,
        },
      }),
      prisma.hospitalSetting.findUnique({
        where: { hospitalId_section: { hospitalId, section: 'it' } },
      }),
    ]);

    const placesRouting = (itSettings?.value as any)?.print_routing?.places || {};

    // Collect all printer IDs configured across places
    const printerIds = new Set<string>();
    for (const r of Object.values(placesRouting) as any[]) {
      if (r.default_printer_id) printerIds.add(r.default_printer_id);
      if (r.backup_printer_id) printerIds.add(r.backup_printer_id);
      if (r.by_type) {
        for (const t of Object.values(r.by_type) as any[]) {
          if (t.device_id) printerIds.add(t.device_id);
        }
      }
    }

    const printers = await prisma.device.findMany({
      where: { id: { in: Array.from(printerIds) }, hospitalId },
      select: { id: true, name: true, deviceType: true, status: true },
    });
    const printerMap = new Map(printers.map((p) => [p.id, p]));

    return places.map((place) => {
      const routing = placesRouting[place.id] || {};
      const defaultPrinter = routing.default_printer_id ? printerMap.get(routing.default_printer_id) ?? null : null;
      const backupPrinter = routing.backup_printer_id ? printerMap.get(routing.backup_printer_id) ?? null : null;
      const mappedTypesCount = routing.by_type ? Object.keys(routing.by_type).length : 0;

      return {
        ...place,
        routing: {
          hasMapping: !!placesRouting[place.id],
          defaultPrinter,
          backupPrinter,
          mappedTypesCount,
        },
      };
    });
  }

  /**
   * Get complete routing configuration for a single place
   */
  static async getPlaceMapping(hospitalId: string, locationId: string) {
    const [place, itSettings, availablePrinters] = await Promise.all([
      prisma.location.findFirst({
        where: { id: locationId, hospitalId },
        select: { id: true, name: true, code: true, locationType: true, branchId: true },
      }),
      prisma.hospitalSetting.findUnique({
        where: { hospitalId_section: { hospitalId, section: 'it' } },
      }),
      prisma.device.findMany({
        where: {
          hospitalId,
          deviceType: { in: ['receipt_printer', 'wristband_printer', 'label_printer', 'laser_printer', 'other'] },
          status: { in: ['working', 'spare'] },
        },
        select: { id: true, name: true, deviceType: true, status: true, capabilities: true, locationId: true },
      }),
    ]);

    if (!place) {
      throw Object.assign(new Error('Location not found'), { status: 404, code: 'LOCATION_NOT_FOUND' });
    }

    const placesRouting = (itSettings?.value as any)?.print_routing?.places || {};
    const routing = placesRouting[place.id] || {
      default_printer_id: null,
      backup_printer_id: null,
      by_type: {},
    };

    return {
      place,
      routing,
      supportedPrintTypes: PRINT_TYPES,
      availablePrinters,
    };
  }

  /**
   * Update print mapping for a place
   */
  static async updatePlaceMapping(hospitalId: string, locationId: string, input: UpdatePlaceMappingInput, actorId?: string) {
    const place = await prisma.location.findFirst({
      where: { id: locationId, hospitalId },
    });

    if (!place) {
      throw Object.assign(new Error('Location not found'), { status: 404, code: 'LOCATION_NOT_FOUND' });
    }

    // Verify all referenced printer IDs exist in hospital
    const printerIds = new Set<string>();
    if (input.default_printer_id) printerIds.add(input.default_printer_id);
    if (input.backup_printer_id) printerIds.add(input.backup_printer_id);
    if (input.by_type) {
      for (const t of Object.values(input.by_type)) {
        if (t.device_id) printerIds.add(t.device_id);
      }
    }

    if (printerIds.size > 0) {
      const existing = await prisma.device.findMany({
        where: { id: { in: Array.from(printerIds) }, hospitalId },
        select: { id: true },
      });
      if (existing.length !== printerIds.size) {
        throw Object.assign(new Error('One or more referenced printer IDs do not exist in this hospital'), {
          status: 400,
          code: 'INVALID_PRINTER_ID',
        });
      }
    }

    const itSetting = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'it' } },
    });

    const val = (itSetting?.value as any) || {};
    val.print_routing = val.print_routing || {};
    val.print_routing.places = val.print_routing.places || {};

    const placeMapping = {
      default_printer_id: input.default_printer_id ?? null,
      backup_printer_id: input.backup_printer_id ?? null,
      by_type: input.by_type ?? {},
    };

    val.print_routing.places[locationId] = placeMapping;

    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'it' } },
      create: {
        hospitalId,
        section: 'it',
        value: val,
        version: 1,
        updatedBy: actorId,
      },
      update: {
        value: val,
        version: { increment: 1 },
        updatedBy: actorId,
      },
    });

    await audit({
      hospitalId,
      userId: actorId ?? 'system',
      userRole: 'it',
      action: 'it.mapping.updated',
      module: 'mapping',
      entityId: locationId,
      newValues: placeMapping,
    });

    return {
      success: true,
      locationId,
      routing: placeMapping,
    };
  }

  /**
   * Bulk copy print mapping configuration from one place to multiple target places
   */
  static async copyMapping(hospitalId: string, input: CopyMappingInput, actorId?: string) {
    const { fromLocationId, toLocationIds } = input;

    const itSetting = await prisma.hospitalSetting.findUnique({
      where: { hospitalId_section: { hospitalId, section: 'it' } },
    });

    const val = (itSetting?.value as any) || {};
    val.print_routing = val.print_routing || {};
    val.print_routing.places = val.print_routing.places || {};

    const sourceMapping = val.print_routing.places[fromLocationId];
    if (!sourceMapping) {
      throw Object.assign(new Error('Source location has no print mapping configured'), {
        status: 404,
        code: 'SOURCE_MAPPING_NOT_FOUND',
      });
    }

    // Verify all target locations exist
    const targets = await prisma.location.findMany({
      where: { id: { in: toLocationIds }, hospitalId },
      select: { id: true },
    });

    if (targets.length === 0) {
      throw Object.assign(new Error('No valid target locations found'), { status: 400, code: 'NO_VALID_TARGETS' });
    }

    for (const target of targets) {
      val.print_routing.places[target.id] = JSON.parse(JSON.stringify(sourceMapping));
    }

    await prisma.hospitalSetting.upsert({
      where: { hospitalId_section: { hospitalId, section: 'it' } },
      create: {
        hospitalId,
        section: 'it',
        value: val,
        version: 1,
        updatedBy: actorId,
      },
      update: {
        value: val,
        version: { increment: 1 },
        updatedBy: actorId,
      },
    });

    await audit({
      hospitalId,
      userId: actorId ?? 'system',
      userRole: 'it',
      action: 'it.mapping.copied',
      module: 'mapping',
      newValues: { fromLocationId, copiedCount: targets.length, targetIds: targets.map((t) => t.id) },
    });

    return {
      success: true,
      copiedCount: targets.length,
      targetLocationIds: targets.map((t) => t.id),
    };
  }

  /**
   * Test Print Execution: Resolves printer and generates test page PDF (Rule C1, G4, PART T4)
   */
  static async testPrint(
    hospitalId: string,
    locationId: string,
    printType: string,
    actor?: { id: string; name?: string; role?: string },
  ) {
    const [place, hospital, resolution] = await Promise.all([
      prisma.location.findFirst({
        where: { id: locationId, hospitalId },
        select: { id: true, name: true, code: true, locationType: true },
      }),
      prisma.hospital.findUnique({
        where: { id: hospitalId },
        select: { name: true, code: true, legalName: true },
      }),
      resolvePrinter(hospitalId, locationId, printType),
    ]);

    if (!place) {
      throw Object.assign(new Error('Location not found'), { status: 404, code: 'LOCATION_NOT_FOUND' });
    }

    // Generate Test Print Page PDF with PDFKit
    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const buffers: Buffer[] = [];

      doc.on('data', (chunk) => buffers.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      // Header Banner
      doc.fontSize(20).text(hospital?.name || 'Hospital Management System', { align: 'center' });
      doc.moveDown(0.3);
      doc.fontSize(14).fillColor('#1976D2').text('IT HARDWARE TEST PRINT PAGE', { align: 'center' });
      doc.moveDown(0.8);
      doc.strokeColor('#CCCCCC').lineWidth(1).moveTo(40, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(1);

      // Metadata Block
      doc.fillColor('#000000').fontSize(11);
      doc.text(`Print Test Timestamp: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (IST)`);
      doc.text(`Requested Document Type: ${printType.toUpperCase()}`);
      doc.text(`Originating Location: ${place.name} (${place.code}) - Type: ${place.locationType}`);
      doc.text(`Initiated By: ${actor?.name || 'Staff User'} (${actor?.role || 'system'})`);
      doc.moveDown(1);

      // Resolution Box
      doc.rect(40, doc.y, 510, 110).fillAndStroke('#F5F5F5', '#1976D2');
      const boxY = doc.y + 15;
      doc.fillColor('#1976D2').fontSize(13).text('RESOLVED PRINT ROUTING TARGET:', 55, boxY);
      doc.fillColor('#000000').fontSize(11);
      doc.text(`Target Printer Name: ${resolution.printer?.name || 'None (Client Browser Mode)'}`, 55, boxY + 22);
      doc.text(`Hardware Device Type: ${resolution.printer?.deviceType || 'Virtual Browser Driver'}`, 55, boxY + 38);
      doc.text(`Paper / Label Size: ${resolution.printer?.paperSize || resolution.printer?.labelSize || 'A4 Default'}`, 55, boxY + 54);
      doc.text(`Dispatch Method: ${resolution.method.toUpperCase()} (${resolution.method === 'agent' ? 'Local Print Agent Queue' : 'Direct In-Browser Dialog'})`, 55, boxY + 70);

      doc.y = boxY + 110;
      doc.moveDown(1.5);

      // Diagnostic Verification Check
      doc.fontSize(10).fillColor('#4CAF50').text('✓ PRINT ROUTING ENGINE VERIFIED HEALTHY', { align: 'center' });
      doc.fillColor('#666666').fontSize(9).text('If this page prints clearly, your workstation printer mapping is fully operational.', { align: 'center' });

      doc.end();
    });

    await audit({
      hospitalId,
      userId: actor?.id ?? 'system',
      userRole: 'it',
      action: 'it.mapping.test_printed',
      module: 'mapping',
      entityId: locationId,
      newValues: {
        printType,
        locationName: place.name,
        resolvedPrinter: resolution.printer?.name,
        method: resolution.method,
      },
    });

    return {
      pdfBase64: pdfBuffer.toString('base64'),
      resolvedPrinter: resolution.printer,
      method: resolution.method,
    };
  }

  /**
   * Direct resolution test helper
   */
  static async resolve(hospitalId: string, locationId: string, printType: string): Promise<ResolvedPrinterResult> {
    return resolvePrinter(hospitalId, locationId, printType);
  }
}
