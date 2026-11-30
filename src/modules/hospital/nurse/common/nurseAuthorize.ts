import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';
import { hospitalAuthorize, HospitalAction } from '../../common/hospitalAuthorize';

/**
 * Per-route authorize(moduleKey, action) for the nurse router (PART T2).
 * Role permission is always checked on 'nursing'. OT / ICU-NICU / emergency routes (the pre-op checklist is ward
 * work) also need that area module in the hospital package; who may chart a given area patient is decided per
 * encounter by nurseAccess (area roster), so a nurse on the generic role is not locked out of their area.
 * Action: GET = view (prints, reports and downtime copies = print), POST = create, PATCH / PUT = edit,
 * indent approval = approve.
 * Assignments, staffing, second-person confirmation and incident review authorize as view: the services decide
 * who may manage a ward or review an incident (nursing leadership and the MOD, who is not on a nursing role), and
 * a hospital admin (no council registration) must still be able to manage assignments.
 */

const VIEW_ONLY_WRITES = [/^\/assignments(\/|$)/, /^\/staffing\//, /^\/auth\/confirm$/, /^\/incidents\/[^/]+\/review$/];
const APPROVE_ROUTES = [/^\/indents\/[^/]+\/approve$/];
const PRINT_ROUTES = [/^\/reports(\/|$)/, /^\/encounters\/[^/]+\/prints\//, /^\/downtime\/(ward-list|mar)$/];

export function nurseModuleAction(method: string, path: string): { moduleKey: string; action: HospitalAction } {
  const moduleKey =
    (path.startsWith('/surgeries/') && !path.endsWith('/preop-checklist')) || path.startsWith('/ot/')
      ? 'ot'
      : /^\/(icu|nicu)\//.test(path)
        ? 'icu_nicu'
        : path.startsWith('/emergency/')
          ? 'emergency'
          : 'nursing';

  let action: HospitalAction;
  if (method === 'GET' || method === 'HEAD') {
    action = PRINT_ROUTES.some((r) => r.test(path)) ? 'print' : 'view';
  } else if (VIEW_ONLY_WRITES.some((r) => r.test(path))) {
    action = 'view';
  } else if (APPROVE_ROUTES.some((r) => r.test(path))) {
    action = 'approve';
  } else {
    action = method === 'POST' ? 'create' : 'edit';
  }
  return { moduleKey, action };
}

export function nurseAuthorize(req: Request, res: Response, next: NextFunction) {
  const { moduleKey, action } = nurseModuleAction(req.method, req.path);
  if (moduleKey === 'nursing') return hospitalAuthorize('nursing', action)(req, res, next);

  return hospitalAuthorize('nursing', action)(req, res, async (err?: unknown) => {
    if (err) return next(err);
    try {
      const hospitalId = req.hospitalId ?? req.user?.hospitalId;
      const hospital = await prisma.hospital.findUnique({ where: { id: hospitalId! }, select: { enabledModules: true } });
      if (!hospital?.enabledModules.includes(moduleKey)) {
        res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          message: `Module "${moduleKey}" is not included in the hospital package subscription`,
        });
        return;
      }
      next();
    } catch (e) {
      next(e);
    }
  });
}
