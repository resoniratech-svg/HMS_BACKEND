import { Request, Response, NextFunction } from 'express';
import * as appointmentsService from './appointments.service';
import {
  GetDoctorSlotsQuerySchema,
  ListAppointmentsQuerySchema,
  RemindersListQuerySchema,
} from './appointments.schemas';

export async function getDoctorSlots(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const parsed = GetDoctorSlotsQuerySchema.parse(req.query);
    const result = await appointmentsService.getDoctorSlots(hospitalId, parsed.doctorId, parsed.date);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function checkFreeFollowUp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const patientId = req.params.patientId as string;
    const doctorId = req.query.doctorId as string;
    if (!doctorId) {
      res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'doctorId query parameter is required' });
      return;
    }
    const result = await appointmentsService.checkFreeFollowUpEligibility(hospitalId, patientId, doctorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function bookAppointment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await appointmentsService.bookAppointment(hospitalId, req.body, actorId);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function rescheduleAppointment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const appointmentId = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await appointmentsService.rescheduleAppointment(hospitalId, appointmentId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function cancelAppointment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const appointmentId = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await appointmentsService.cancelAppointment(hospitalId, appointmentId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function markArrived(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const appointmentId = req.params.id as string;
    const actorId = req.hospitalUser?.sub ?? 'system';
    const result = await appointmentsService.markAppointmentArrived(hospitalId, appointmentId, req.body, actorId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function listAppointments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const parsed = ListAppointmentsQuerySchema.parse(req.query);
    const result = await appointmentsService.listAppointments(hospitalId, parsed);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getReminders(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const hospitalId = req.hospitalId!;
    const parsed = RemindersListQuerySchema.parse(req.query);
    const result = await appointmentsService.getAppointmentReminders(hospitalId, parsed);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}
