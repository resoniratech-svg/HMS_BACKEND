// Permission matrix — spec section 15.3
// Actions: 'read' | 'write' | 'full' | 'none'
export type PermAction = 'read' | 'write' | 'full' | 'none';

export interface ModulePermissions {
  dashboard: PermAction;
  hospitals: PermAction;
  plans: PermAction;
  billing: PermAction;
  masters: PermAction;
  templates: PermAction;
  support: PermAction;
  settings: PermAction;
  users: PermAction;
  audit: PermAction;
  // Approving hospital admins' forgot-password requests
  passwordRequests: PermAction;
}

export const PERMISSIONS: Record<string, ModulePermissions> = {
  super_admin: {
    dashboard: 'full',
    hospitals: 'full',
    plans: 'full',
    billing: 'full',
    masters: 'full',
    templates: 'full',
    support: 'full',
    settings: 'full',
    users: 'full',
    audit: 'full',
    passwordRequests: 'full',
  },
  support_engineer: {
    dashboard: 'read',
    hospitals: 'read',
    plans: 'none',
    billing: 'none',
    masters: 'read',
    templates: 'read',
    support: 'full',
    settings: 'none',
    users: 'none',
    audit: 'none',
    passwordRequests: 'none',
  },
  platform_finance: {
    dashboard: 'read',
    hospitals: 'read',
    plans: 'read',
    billing: 'full',
    masters: 'none',
    templates: 'none',
    support: 'none',
    settings: 'none',
    users: 'none',
    audit: 'none',
    passwordRequests: 'none',
  },
  hospital_admin: {
    dashboard: 'none',
    hospitals: 'none',
    plans: 'none',
    billing: 'none',
    masters: 'none',
    templates: 'none',
    support: 'none',
    settings: 'none',
    users: 'none',
    audit: 'none',
    passwordRequests: 'none',
  },
};

export type PermModule = keyof ModulePermissions;

export function canAccess(role: string, module: PermModule, required: PermAction): boolean {
  const perms = PERMISSIONS[role];
  if (!perms) return false;
  const perm = perms[module];
  if (perm === 'none') return false;
  if (perm === 'full') return true;
  if (required === 'read' && (perm === 'read' || perm === 'write')) return true;
  if (required === 'write' && perm === 'write') return true;
  return false;
}
