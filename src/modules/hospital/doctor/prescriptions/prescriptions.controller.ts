import { Request, Response } from 'express';
import * as medService from '../../clinical/medication-orders/medicationOrders.service';
import { generatePrescriptionPdf } from './prescriptions.pdf';

export async function postCreatePrescription(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const result = await medService.createPrescription(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    if (error.message.startsWith('SAFETY_ALERT_BLOCKING')) {
      res.status(422).json({
        success: false,
        code: 'SAFETY_ALERT_BLOCKING',
        error: error.message,
      });
      return;
    }
    if (error.message === 'CREDENTIAL_INVALID' || error.message === 'CREDENTIAL_EXPIRED') {
      res.status(403).json({
        success: false,
        code: error.message,
        error: 'Statutory medical council registration required to sign prescription',
      });
      return;
    }
    if (error.message === 'ENCOUNTER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Encounter not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postCheckSafety(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const result = await medService.checkSafetyPrePrescribing(hospitalId, req.body);
    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getEncounterPrescriptions(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const encounterId = req.params.id as string;
    const status = req.query.status as string | undefined;
    const orders = await medService.listEncounterMedications(hospitalId, encounterId, status);
    res.json({ success: true, data: orders });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getActivePatientMedications(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const patientId = req.params.id as string;
    const orders = await medService.listActivePatientMedications(hospitalId, patientId);
    res.json({ success: true, data: orders });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getPrescriptionDetails(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    let prescriptionNo = (req.params.prescriptionNo || req.query.prescriptionNo || req.query.id) as string;
    if (prescriptionNo) {
      try { prescriptionNo = decodeURIComponent(prescriptionNo); } catch {}
    }
    const orders = await medService.getPrescriptionByNo(hospitalId, prescriptionNo);
    res.json({ success: true, data: orders });
  } catch (error: any) {
    if (error.message === 'PRESCRIPTION_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Prescription not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postModifyOrder(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const orderId = req.params.id as string;
    const replacement = await medService.modifyMedicationOrder(
      hospitalId,
      orderId,
      userId,
      req.body,
    );
    res.json({ success: true, data: replacement });
  } catch (error: any) {
    if (error.message === 'ORDER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Medication order not found' });
      return;
    }
    if (error.message === 'ORDER_NOT_ACTIVE') {
      res.status(400).json({ success: false, error: 'Only active orders can be modified' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postStopOrder(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const orderId = req.params.id as string;
    const updated = await medService.stopMedicationOrder(hospitalId, orderId, userId, req.body);
    res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error.message === 'ORDER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Medication order not found' });
      return;
    }
    if (error.message === 'ORDER_NOT_ACTIVE') {
      res.status(400).json({ success: false, error: 'Only active orders can be stopped' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postHoldOrder(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const orderId = req.params.id as string;
    const updated = await medService.holdMedicationOrder(hospitalId, orderId, userId, req.body);
    res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error.message === 'ORDER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Medication order not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postResumeOrder(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const orderId = req.params.id as string;
    const updated = await medService.resumeMedicationOrder(hospitalId, orderId, userId);
    res.json({ success: true, data: updated });
  } catch (error: any) {
    if (error.message === 'ORDER_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Medication order not found' });
      return;
    }
    if (error.message === 'ORDER_NOT_HELD') {
      res.status(400).json({ success: false, error: 'Order is not in held status' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getPrescriptionPdf(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    let prescriptionNo = (req.params.prescriptionNo || req.query.prescriptionNo || req.query.id) as string;
    if (prescriptionNo) {
      try { prescriptionNo = decodeURIComponent(prescriptionNo); } catch {}
    }
    const buffer = await generatePrescriptionPdf(hospitalId, prescriptionNo);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="prescription-${encodeURIComponent(prescriptionNo)}.pdf"`,
    );
    res.send(buffer);
  } catch (error: any) {
    if (error.message === 'PRESCRIPTION_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Prescription not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postSaveTemplate(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const template = await medService.savePrescriptionTemplate(hospitalId, userId, req.body);
    res.status(201).json({ success: true, data: template });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function getTemplates(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const templates = await medService.listPrescriptionTemplates(hospitalId, userId);
    res.json({ success: true, data: templates });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function deleteTemplate(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const templateId = req.params.id as string;
    const result = await medService.deletePrescriptionTemplate(hospitalId, templateId, userId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'TEMPLATE_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Template not found' });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}

export async function postApplyTemplate(req: Request, res: Response) {
  try {
    const hospitalId = (req as any).hospitalId || (req as any).user?.hospitalId;
    const userId = (req as any).user?.sub || (req as any).user?.id;
    const encounterId = req.params.id as string;
    const templateId = req.params.templateId as string;
    const result = await medService.applyPrescriptionTemplate(
      hospitalId,
      encounterId,
      templateId,
      userId,
      req.body.overrides,
    );
    res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    if (error.message === 'TEMPLATE_NOT_FOUND') {
      res.status(404).json({ success: false, error: 'Template not found' });
      return;
    }
    if (error.message.startsWith('SAFETY_ALERT_BLOCKING')) {
      res.status(422).json({
        success: false,
        code: 'SAFETY_ALERT_BLOCKING',
        error: error.message,
      });
      return;
    }
    res.status(400).json({ success: false, error: error.message });
  }
}
