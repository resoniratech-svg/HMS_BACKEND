import { prisma } from '../../../../db/prisma';
import { audit } from '../../../../utils/audit';
import { postChargeCore } from '../../core/charges.core';
import { createEscalatingAlert } from '../../clinical/escalation/escalation.service';
import { getNextSequenceNumber } from '../../common/numbering';
import { createNotification } from '../../notifications/notifications.service';
import {
  verifyRadiologyPatientIdentity,
  verifyPcpndtAuthorization,
} from '../common/radiologyAccess';
import {
  StartScanInput,
  ContrastLogInput,
  ContrastReactionInput,
  SedationInput,
  DoseLogInput,
  RepeatViewInput,
  ConsumablesUsageInput,
  KeyImagesInput,
} from './scan.schemas';

function httpError(status: number, code: string, message: string) {
  const err: any = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export class ScanService {
  /**
   * Starts a scan for a study.
   * Verifies patient identity, safety checklist clearance, consents, and machine status.
   */
  static async startScan(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: StartScanInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
      include: {
        patient: {
          select: { id: true, patientNo: true, fullName: true, dob: true },
        },
        room: true,
      },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    if (!['scheduled', 'checked_in'].includes(study.status)) {
      throw httpError(
        409,
        'INVALID_STATUS',
        `Cannot start scan for study in '${study.status}' status (must be scheduled or checked_in)`
      );
    }

    // 1. Verify patient identity (mismatch throws 409 PATIENT_MISMATCH and audits)
    const idMethod = input.identityMethod || (input as any).identity_method || 'manual';
    const scannedVal = input.scannedValue || (input as any).scanned_value;

    await verifyRadiologyPatientIdentity(
      hospitalId,
      userId,
      study.id,
      study.patient,
      {
        identityMethod: idMethod,
        scannedValue: scannedVal,
      }
    );

    // 2. Check safety screening: ensure safety status is not 'hold' or 'on_hold' unless an approved proceed decision exists
    const safety = (study.safety as any) || {};
    const isHold = safety.status === 'hold' || safety.result === 'on_hold' || study.status === 'on_hold';
    const isProceed = safety.decision?.action === 'proceed' || safety.decision === 'proceed';
    if (isHold && !isProceed) {
      throw httpError(
        400,
        'SAFETY_SCREENING_BLOCKED',
        `Study is on safety hold: ${safety.hold_reason || safety.reason || 'Screening alerts not cleared by radiologist'}`
      );
    }

    // 3. Check consent if procedure requires consent
    const masterItem = await prisma.masterItem.findFirst({
      where: { code: study.procedureCode, hospitalId },
    });
    const masterData = (masterItem?.data as any) || {};
    if (masterData.consent_required) {
      const consents = Array.isArray(study.consents) ? study.consents : [];
      const hasValidConsent = consents.some(
        (c: any) => c.status === 'signed' || c.signature || c.signed_at || c.uploaded_at || c.file
      );
      if (!hasValidConsent) {
        throw httpError(
          400,
          'CONSENT_REQUIRED',
          `Procedure '${study.procedureName}' requires signed consent before starting scan`
        );
      }
    }

    // 4. PC-PNDT check if procedure is obstetric
    if (masterData.obstetric) {
      await verifyPcpndtAuthorization(
        hospitalId,
        input.machine_code,
        input.technician_id ?? userId
      );
    }

    // 5. Machine status verification if available
    if (study.room && study.room.attributes) {
      const attrs = study.room.attributes as any;
      const machines: any[] = Array.isArray(attrs.machines) ? attrs.machines : [];
      const machine = machines.find((m: any) => m.code === input.machine_code);
      if (machine && ['down', 'maintenance'].includes(machine.status)) {
        throw httpError(
          400,
          'MACHINE_UNAVAILABLE',
          `Machine '${input.machine_code}' is currently ${machine.status}: ${machine.down_reason || 'Out of service'}`
        );
      }
    }

    const now = new Date();
    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        status: 'in_progress',
        startedAt: now,
        machineCode: input.machine_code,
        technicianId: input.technician_id ?? userId,
        identityMethod: idMethod,
        protocol: input.protocol || study.protocol,
      },
    });

    // Update corresponding service orders
    if (study.orderIds && study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: study.orderIds }, hospitalId },
        data: { radStatus: 'in_progress' },
      });
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.scan_started',
      module: 'radiology',
      entityId: study.id,
      newValues: {
        machine_code: input.machine_code,
        technician_id: input.technician_id ?? userId,
        started_at: now,
      },
    });

    return updatedStudy;
  }

  /**
   * Logs contrast administration details.
   */
  static async logContrast(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: ContrastLogInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const contrastData = (study.contrast as any) || { administrations: [], reactions: [] };
    const administrations = Array.isArray(contrastData.administrations)
      ? contrastData.administrations
      : [];

    const newAdmin = {
      ...input,
      given_by: input.given_by ?? userId,
      administered_at: new Date().toISOString(),
    };
    administrations.push(newAdmin);

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        contrast: {
          ...contrastData,
          administrations,
        },
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.contrast_administered',
      module: 'radiology',
      entityId: study.id,
      newValues: newAdmin,
    });

    return updatedStudy;
  }

  /**
   * Records a contrast reaction.
   * If moderate or severe: halts the scan (puts study on_hold), files an incident,
   * raises an escalating clinical alert, and notifies the treating team.
   */
  static async recordContrastReaction(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: ContrastReactionInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
      include: { encounter: true },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const contrastData = (study.contrast as any) || { administrations: [], reactions: [] };
    const reactions = Array.isArray(contrastData.reactions) ? contrastData.reactions : [];

    const newReaction = {
      ...input,
      reported_by: userId,
      reported_at: new Date().toISOString(),
    };
    reactions.push(newReaction);

    const isUrgent = input.severity === 'moderate' || input.severity === 'severe';
    let incidentId: string | null = null;
    let alertId: string | null = null;

    if (isUrgent) {
      // 1. Halt study if in_progress
      if (study.status === 'in_progress') {
        await prisma.imagingStudy.update({
          where: { id: studyId },
          data: { status: 'on_hold' },
        });

        if (study.orderIds && study.orderIds.length > 0) {
          await prisma.serviceOrder.updateMany({
            where: { id: { in: study.orderIds }, hospitalId },
            data: { radStatus: 'on_hold' },
          });
        }
      }

      // 2. File an Incident
      try {
        const incidentNo = await getNextSequenceNumber(hospitalId, 'incident');
        const incident = await prisma.incident.create({
          data: {
            hospitalId,
            branchId: study.branchId,
            incidentNo,
            incidentType: 'contrast_reaction',
            patientId: study.patientId,
            encounterId: study.encounterId,
            locationId: study.roomId,
            occurredAt: new Date(),
            harmLevel: input.severity === 'severe' ? 'severe' : 'moderate',
            description: `Contrast reaction (${input.severity}) during radiology scan ${study.accessionNo}. Symptoms: ${input.symptoms.join(', ')}. Physician notified: ${input.physician_notified || 'Duty Doctor'}`,
            immediateAction: input.treatment_given || input.immediate_action_taken || 'Emergency protocol initiated',
            reportedBy: userId,
            status: 'reported',
          },
        });
        incidentId = incident.id;
      } catch (err: any) {
        console.error('Failed to create incident record for contrast reaction:', err);
      }

      // 3. Raise escalating clinical alert
      try {
        const alert = await createEscalatingAlert(hospitalId, {
          encounterId: study.encounterId,
          patientId: study.patientId,
          alertType: 'CRITICAL_CONTRAST_REACTION',
          level: input.severity === 'severe' ? 3 : 2,
          message: `CRITICAL: ${input.severity.toUpperCase()} contrast reaction during scan ${study.accessionNo}. Symptoms: ${input.symptoms.join(', ')}. Treatment given: ${input.treatment_given}`,
          window: 'critical_radiology',
          sourceType: 'imaging_study',
          sourceId: study.id,
        });
        alertId = alert.id;
      } catch (err: any) {
        console.error('Failed to create escalating alert for contrast reaction:', err);
      }

      // 4. Notify doctor / nurse if encounter has attending doctor
      if (study.encounter && study.encounter.doctorUserId) {
        try {
          await createNotification(hospitalId, study.encounter.doctorUserId, {
            type: 'contrast_reaction',
            title: `Contrast Reaction Alert (${input.severity})`,
            body: `Patient experienced a ${input.severity} contrast reaction during radiology scan ${study.accessionNo}. Action: ${input.treatment_given}. Please review and update allergy records.`,
            link: `/clinical/encounters/${study.encounterId}`,
            data: { studyId: study.id, incidentId, alertId },
          });
        } catch (notifErr: any) {
          console.error('Failed to notify doctor of contrast reaction:', notifErr);
        }
      }
    }

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        contrast: {
          ...contrastData,
          reactions,
        },
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.contrast_reaction_reported',
      module: 'radiology',
      entityId: study.id,
      newValues: {
        reaction: newReaction,
        incident_id: incidentId,
        alert_id: alertId,
        halted: isUrgent,
      },
    });

    return {
      study: updatedStudy,
      incident_id: incidentId,
      alert_id: alertId,
    };
  }

  /**
   * Logs sedation administration.
   */
  static async logSedation(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: SedationInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const sedationLog = {
      ...input,
      logged_at: new Date().toISOString(),
      logged_by: userId,
    };

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        sedationGiven: sedationLog,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.sedation_recorded',
      module: 'radiology',
      entityId: study.id,
      newValues: sedationLog,
    });

    return updatedStudy;
  }

  /**
   * Logs radiation dose details (DLP, CTDI, DAP, kVp, mAs).
   */
  static async logDose(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: DoseLogInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const doseLog = {
      ...input,
      dlp: input.dlp ?? (input as any).dlp_mgy_cm,
      ctdi: input.ctdi ?? (input as any).ctdivol_mgy,
      dap: input.dap ?? (input as any).dap_gy_cm2,
      logged_at: new Date().toISOString(),
      logged_by: userId,
    };

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        radiationDose: doseLog,
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.dose_recorded',
      module: 'radiology',
      entityId: study.id,
      newValues: doseLog,
    });

    return updatedStudy;
  }

  /**
   * Logs a repeat view or technical reject with reason.
   */
  static async logRepeatView(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: RepeatViewInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const repeats = Array.isArray(study.repeats) ? (study.repeats as any[]) : [];
    const repeatEntry = {
      ...input,
      logged_at: new Date().toISOString(),
      logged_by: userId,
    };
    repeats.push(repeatEntry);

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: { repeats },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.repeat_view_logged',
      module: 'radiology',
      entityId: study.id,
      newValues: repeatEntry,
    });

    return updatedStudy;
  }

  /**
   * Records consumables used during scan.
   * Automatically posts billing charges (sourceType: 'consumable') and records stock movements.
   */
  static async recordConsumables(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: ConsumablesUsageInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const recordedItems = [];

    for (const line of input.items) {
      const item = await prisma.item.findFirst({
        where: { id: line.item_id, hospitalId },
      });

      if (!item) {
        throw httpError(404, 'NOT_FOUND', `Item '${line.item_id}' not found`);
      }

      // Determine rate from attributes, price_items, or default 0
      const attrs = (item.attributes as any) || {};
      const rate = Number(attrs.sale_rate ?? attrs.mrp ?? 0);
      const gstPercent = Number(item.gstPercent ?? 0);

      // Post charge line item
      const charge = await postChargeCore(
        hospitalId,
        {
          encounterId: study.encounterId,
          patientId: study.patientId,
          sourceType: 'consumable',
          sourceId: study.id,
          serviceCode: item.code,
          serviceName: item.name,
          qty: line.qty,
          rate,
          gstPercent,
        },
        userId
      );

      // Record stock movement (consumption) if location available
      const locId = line.location_id ?? study.roomId;
      if (locId) {
        try {
          await prisma.stockMovement.create({
            data: {
              hospitalId,
              itemId: item.id,
              locationId: locId,
              batchNo: line.batch_no ?? null,
              qty: -Number(line.qty),
              rate: rate > 0 ? rate : null,
              movementType: 'issue',
              createdBy: userId,
            },
          });
        } catch (stkErr: any) {
          console.warn('Stock movement recording warning for consumable:', stkErr?.message);
        }
      }

      recordedItems.push({
        item_id: item.id,
        code: item.code,
        name: item.name,
        qty: line.qty,
        rate,
        charge_id: charge.id,
        batch_no: line.batch_no ?? null,
        used_at: new Date().toISOString(),
      });
    }

    // Persist list in images JSON under consumables
    const imagesData = (study.images as any) || {};
    const existingConsumables = Array.isArray(imagesData.consumables)
      ? imagesData.consumables
      : [];
    const mergedConsumables = [...existingConsumables, ...recordedItems];

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        images: {
          ...imagesData,
          consumables: mergedConsumables,
        },
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.consumables_recorded',
      module: 'radiology',
      entityId: study.id,
      newValues: { items: recordedItems },
    });

    return {
      study: updatedStudy,
      consumables: recordedItems,
    };
  }

  /**
   * Records key images URLs and annotations.
   */
  static async recordKeyImages(
    hospitalId: string,
    studyId: string,
    userId: string,
    input: KeyImagesInput
  ) {
    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    const imagesData = (study.images as any) || {};
    const existingKeyImages = Array.isArray(imagesData.key_images) ? imagesData.key_images : [];
    const newKeyImages = input.key_images.map((k) => ({
      ...k,
      saved_by: userId,
      saved_at: new Date().toISOString(),
    }));

    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        images: {
          ...imagesData,
          key_images: [...existingKeyImages, ...newKeyImages],
        },
      },
    });

    await audit({
      userId,
      hospitalId,
      action: 'radiology.key_images_saved',
      module: 'radiology',
      entityId: study.id,
      newValues: { added: newKeyImages },
    });

    return updatedStudy;
  }

  /**
   * Completes scan execution.
   * Updates study status to 'scanned', endedAt to now,
   * updates service orders to 'scanned',
   * completes ward prep task if present, and notifies ward nursing staff.
   */
  static async endScan(
    hospitalId: string,
    studyId: string,
    userId: string,
    input?: { radiation_dose?: any; radiationDose?: any; consumables?: any[] }
  ) {
    if (input?.radiation_dose || input?.radiationDose) {
      await this.logDose(hospitalId, studyId, userId, input.radiation_dose || input.radiationDose);
    }
    if (input?.consumables && Array.isArray(input.consumables) && input.consumables.length > 0) {
      try {
        await this.recordConsumables(hospitalId, studyId, userId, { items: input.consumables });
      } catch (e) {
        // Log warning but proceed with scan completion
        console.warn('Failed to auto-record consumables on scan end:', e);
      }
    }

    const study = await prisma.imagingStudy.findFirst({
      where: { id: studyId, hospitalId },
      include: {
        encounter: {
          select: { id: true, encounterType: true, patientId: true, doctorUserId: true },
        },
      },
    });

    if (!study) {
      throw httpError(404, 'NOT_FOUND', 'Imaging study not found');
    }

    if (study.status !== 'in_progress') {
      throw httpError(
        409,
        'INVALID_STATUS',
        `Cannot end scan for study with status '${study.status}' (must be 'in_progress')`
      );
    }

    const now = new Date();
    const updatedStudy = await prisma.imagingStudy.update({
      where: { id: studyId },
      data: {
        status: 'scanned',
        endedAt: now,
      },
    });

    if (study.orderIds && study.orderIds.length > 0) {
      await prisma.serviceOrder.updateMany({
        where: { id: { in: study.orderIds }, hospitalId },
        data: { radStatus: 'scanned' },
      });
    }

    // Complete any open imaging_prep tasks for this study/order
    try {
      await prisma.task.updateMany({
        where: {
          hospitalId,
          encounterId: study.encounterId,
          taskType: 'imaging_prep',
          status: { in: ['pending', 'in_progress'] },
        },
        data: {
          status: 'completed',
          completedAt: now,
          verifiedBy: userId,
          verifiedAt: now,
        },
      });
    } catch (taskErr: any) {
      console.warn('Warning updating imaging_prep task:', taskErr?.message);
    }

    // If inpatient or emergency, notify nursing staff that patient scan is complete
    const encType = study.encounter?.encounterType?.toLowerCase() || '';
    if (['inpatient', 'ipd', 'emergency'].includes(encType)) {
      try {
        // Find assigned nurse on duty or ward supervisor
        if (study.encounter?.doctorUserId) {
          await createNotification(hospitalId, study.encounter.doctorUserId, {
            type: 'scan_completed',
            title: `Radiology Scan Completed: ${study.accessionNo}`,
            body: `Scan for ${study.procedureName} has completed. Patient is ready for transfer back to ward.`,
            link: `/clinical/encounters/${study.encounterId}`,
            data: { studyId: study.id },
          });
        }
      } catch (notifErr: any) {
        console.warn('Warning sending scan completion notification:', notifErr?.message);
      }
    }

    await audit({
      userId,
      hospitalId,
      action: 'radiology.scan_ended',
      module: 'radiology',
      entityId: study.id,
      newValues: { ended_at: now, status: 'scanned' },
    });

    return updatedStudy;
  }
}
