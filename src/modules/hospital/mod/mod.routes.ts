import { Router } from 'express';
import { authenticate, requirePasswordChanged } from '../../../middleware/authenticate';
import { tenantContext } from '../common/tenantContext';
import { requireHospitalActive } from '../common/requireHospitalActive';
import { branchScope } from '../common/branchScope';

import shiftRoutes from './shift/shift.routes';
import dashboardRoutes from './dashboard/dashboard.routes';
import escalationsRoutes from './escalations/escalations.routes';
import bedsRoutes from './beds/beds.routes';
import dischargesRoutes from './discharges/discharges.routes';
import diversionRoutes from './diversion/diversion.routes';
import staffingRoutes from './staffing/staffing.routes';
import approvalsRoutes from './approvals/approvals.routes';
import complaintsRoutes from './complaints/complaints.routes';
import incidentsRoutes from './incidents/incidents.routes';
import specialPatientsRoutes from './special-patients/specialPatients.routes';
import codesRoutes from './codes/codes.routes';
import roundsRoutes from './rounds/rounds.routes';
import logRoutes from './log/log.routes';
import handoverRoutes from './handover/handover.routes';
import reportsRoutes from './reports/reports.routes';

const router = Router();

// Global middleware pipeline for MOD portal (PART T2):
// authenticate -> tenantContext -> requirePasswordChanged -> requireHospitalActive -> branchScope
router.use(authenticate, tenantContext, requirePasswordChanged, requireHospitalActive, branchScope);

// Dashboard & updates
router.use('/', dashboardRoutes);

// Shift lifecycle & restricted patient open
router.use('/', shiftRoutes);

// Escalations
router.use('/escalations', escalationsRoutes);

// Bed Board, Bed Crisis & Expedited Cleaning
router.use('/beds', bedsRoutes);

// Discharges & Flow
router.use('/discharges', dischargesRoutes);

// Ambulance Diversion & Hospital Mode
router.use('/diversion', diversionRoutes);
router.use('/hospital-mode', diversionRoutes);

// Staffing (out-of-hours absence, replacements, temp moves)
router.use('/staffing', staffingRoutes);

// Approvals within MOD limits & Forwarding
router.use('/approvals', approvalsRoutes);

// Complaints Management
router.use('/complaints', complaintsRoutes);

// Operational Incidents
router.use('/incidents', incidentsRoutes);

// Special Patients (MLC, VIP, Deaths, LAMA / Absconded)
router.use('/special-patients', specialPatientsRoutes);
router.use('/special', specialPatientsRoutes);

// Emergency Codes & Mass Casualty Mode
router.use('/codes', codesRoutes);
router.use('/emergency-mode', codesRoutes);

// MOD Physical Rounds
router.use('/rounds', roundsRoutes);

// Operational Chronicle & Audit Log
router.use('/log', logRoutes);

// Shift Handover Workflow
router.use('/handover', handoverRoutes);

// Operational Reports & Morning Summary
router.use('/reports', reportsRoutes);
router.use('/summary', reportsRoutes);

// Settings (Admin & MOD configuration)
import { getSettingSection, updateSettingSection } from '../setup/setup.service';
import { hospitalAuthorize } from '../common/hospitalAuthorize';
import { prisma } from '../../../db/prisma';

router.get('/settings', hospitalAuthorize(['mod_operations', 'hospital_admin'], 'view'), async (req, res, next) => {
  try {
    const setting = await getSettingSection((req as any).hospitalId, 'mod');
    res.json({ success: true, data: setting });
  } catch (err) {
    next(err);
  }
});

router.put('/settings', hospitalAuthorize(['mod_operations', 'hospital_admin'], 'edit'), async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Invalid payload' });
    }
    if (req.body.limits && typeof req.body.limits === 'object') {
      for (const [k, v] of Object.entries(req.body.limits)) {
        if (typeof v !== 'number' || isNaN(v as number)) {
          return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: `Field limits.${k} must be a number` });
        }
      }
    }
    const userId = ((req as any).hospitalUser?.sub ?? (req as any).user?.sub)!;
    const updated = await updateSettingSection((req as any).hospitalId, 'mod', req.body, userId);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// Contacts directory
router.get('/contacts', hospitalAuthorize('mod_operations', 'view'), async (req, res, next) => {
  try {
    const hospitalId = (req as any).hospitalId;
    const now = new Date();
    const dutyRosters = await prisma.dutyRoster.findMany({
      where: {
        hospitalId,
        status: 'published',
        absent: false,
        startsAt: { lte: now },
        endsAt: { gte: now },
      },
      include: {
        user: { select: { id: true, name: true, mobile: true, email: true, role: true } },
      },
      take: 50,
    });
    const contacts = dutyRosters.map((r) => ({
      userId: r.userId,
      name: r.user?.name,
      mobile: r.user?.mobile,
      role: r.roleGroup,
      areaType: r.areaType,
      specialityCode: r.specialityCode,
      onCall: r.onCall,
    }));
    res.json({ success: true, data: contacts });
  } catch (err) {
    next(err);
  }
});

export default router;
