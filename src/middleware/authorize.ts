import { Request, Response, NextFunction } from 'express';
import { canAccess, PermModule, PermAction } from '../config/permissions';

export function authorize(module: PermModule, action: PermAction) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = req.user?.role;
    if (!role) {
      res.status(401).json({ success: false, code: 'UNAUTHORIZED', message: 'Authentication required' });
      return;
    }
    if (!canAccess(role, module, action)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'You do not have permission to perform this action' });
      return;
    }
    next();
  };
}
