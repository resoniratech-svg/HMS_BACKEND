import { Request, Response, NextFunction } from 'express';

/**
 * Branch Scope Middleware (PART T2):
 * If the user's sub-role is 'branch_admin' or the user has a branch_id restriction,
 * this middleware ensures req.branchId is set so queries automatically filter by branch.
 */
export function branchScope(req: Request, _res: Response, next: NextFunction): void {
  const user = req.hospitalUser;
  if (!user) {
    next();
    return;
  }

  if (user.subRole === 'branch_admin' || user.branchId) {
    req.branchId = user.branchId ?? null;
  } else {
    // If user is full hospital_admin, they may pass branch query param to filter optionally
    const queryBranch = typeof req.query.branch_id === 'string' ? req.query.branch_id : undefined;
    req.branchId = queryBranch ?? null;
  }

  next();
}

/**
 * Helper to get Prisma where condition for branch scoping
 */
export function getBranchFilter(req: Request): { branchId?: string } {
  if (req.branchId) {
    return { branchId: req.branchId };
  }
  return {};
}
