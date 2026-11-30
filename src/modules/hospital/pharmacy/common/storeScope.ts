import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../../../db/prisma';

declare global {
  namespace Express {
    interface Request {
      storeId?: string | null;
      allowedStoreIds?: string[];
      counterId?: string | null;
    }
  }
}

/**
 * Store Scope Middleware (PART T2):
 * Scopes pharmacy operations to the user's assigned pharmacy stores and counters.
 * Pharmacists and pharmacy_incharge have access to pharmacy stores in their branch.
 * Hospital admin has access across all stores.
 */
export async function storeScope(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = req.hospitalUser ?? req.user;
  const hospitalId = req.hospitalId ?? user?.hospitalId;

  if (!user || !hospitalId) {
    return next();
  }

  const isHospitalAdmin = user.role === 'hospital_admin' || (user as any).subRole === 'hospital_admin';

  try {
    // 1. Fetch user profile and assigned locations/attributes
    const dbUser = await prisma.user.findUnique({
      where: { id: user.sub },
      select: { branchId: true, role: true, profile: true },
    });

    const userProfile = (dbUser?.profile as Record<string, any>) ?? {};
    const assignedStoreIds: string[] = userProfile.assigned_stores ?? (userProfile.store_id ? [userProfile.store_id] : []);

    // 2. Fetch all valid pharmacy stores for this hospital (and branch if scoped)
    const storeWhere: any = {
      hospitalId,
      locationType: 'store',
      status: 'active',
    };

    if (req.branchId || dbUser?.branchId) {
      const branchId = req.branchId || dbUser?.branchId;
      storeWhere.OR = [{ branchId }, { branchId: null }];
    }

    const availableStores = await prisma.location.findMany({
      where: storeWhere,
      select: { id: true, code: true, name: true, attributes: true },
    });

    const availableStoreIds = availableStores.map((s) => s.id);

    // If user has specific store restrictions, filter available stores
    const effectiveAllowedIds = isHospitalAdmin || assignedStoreIds.length === 0
      ? availableStoreIds
      : availableStoreIds.filter((id) => assignedStoreIds.includes(id));

    req.allowedStoreIds = effectiveAllowedIds;

    // 3. Resolve targeted storeId from query or body
    const requestedStoreId =
      (typeof req.query.store === 'string' ? req.query.store : undefined) ||
      (typeof req.query.store_id === 'string' ? req.query.store_id : undefined) ||
      (typeof req.query.storeId === 'string' ? req.query.storeId : undefined) ||
      (typeof req.body?.storeId === 'string' ? req.body.storeId : undefined) ||
      (typeof req.body?.store_id === 'string' ? req.body.store_id : undefined);

    if (requestedStoreId) {
      if (!isHospitalAdmin && !effectiveAllowedIds.includes(requestedStoreId)) {
        res.status(403).json({
          success: false,
          code: 'STORE_ACCESS_DENIED',
          message: 'User does not have access to the requested pharmacy store.',
        });
        return;
      }
      req.storeId = requestedStoreId;
    } else {
      // Default to user's primary assigned store or first available store
      req.storeId = assignedStoreIds[0] || effectiveAllowedIds[0] || null;
    }

    // 4. Resolve counter if provided
    const requestedCounterId =
      (typeof req.query.counter_id === 'string' ? req.query.counter_id : undefined) ||
      (typeof req.body?.counterId === 'string' ? req.body.counterId : undefined) ||
      (typeof req.body?.counter_id === 'string' ? req.body.counter_id : undefined);

    req.counterId = requestedCounterId || userProfile.counter_id || null;

    next();
  } catch (err) {
    next(err);
  }
}
