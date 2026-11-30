import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { ALL_MODULE_KEYS } from '../../config/constants';
import { ALL_ROLE_TEMPLATES, ROLE_CAPABILITY_KEYS, RoleCapability, RoleTemplateDefinition, buildRoleTree, getRoleTemplateByCode } from '../../config/roleTemplates';

export const PERMISSION_ACTIONS = ['view', 'create', 'edit', 'approve', 'deactivate', 'export', 'print'] as const;
const roleCode = z.string().regex(/^[a-z][a-z0-9_]{1,49}$/, 'lowercase role code');

// Body of a templates row with type = 'role' (section 2)
export const RoleTemplateBodySchema = z.object({
  roleCode,
  parentRoleCode: roleCode.nullable(),
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(1000).default(''),
  requiredModules: z.array(z.string().refine((m) => ALL_MODULE_KEYS.includes(m), 'Unknown module key')),
  permissions: z.record(
    z.string().refine((m) => ALL_MODULE_KEYS.includes(m), 'Unknown module key'),
    z.array(z.enum(PERMISSION_ACTIONS)).refine((a) => new Set(a).size === a.length, 'Duplicate action'),
  ),
  shiftBased: z.boolean(),
  handoverRequired: z.boolean(),
  // V2 (optional, so bodies from before V2 stay valid)
  capabilities: z.array(z.enum(ROLE_CAPABILITY_KEYS as [RoleCapability, ...RoleCapability[]])).optional(),
  requiresCouncilRegistration: z.boolean().optional(),
  // Bumped on every edit; the hospital portal shows the new version on next load
  version: z.number().int().min(1).default(1),
}).strict();

export type RoleTemplateBody = z.infer<typeof RoleTemplateBodySchema>;

export interface StoredRoleTemplate extends RoleTemplateDefinition {
  templateId: string | null;
  version: number;
  updatedAt: Date | null;
  isSystem: boolean;
}

export function roleBodyFromDefinition(t: RoleTemplateDefinition, version = 1): RoleTemplateBody {
  return {
    roleCode: t.roleCode, parentRoleCode: t.parentRoleCode, name: t.name, description: t.description,
    requiredModules: t.requiredModules, permissions: t.permissions,
    shiftBased: t.shiftBased, handoverRequired: t.handoverRequired,
    capabilities: t.capabilities ?? [], requiresCouncilRegistration: t.requiresCouncilRegistration ?? false, version,
  };
}

/**
 * Role templates as the hospital portal sees them: the active templates rows (edited by the
 * Super Admin), in shipped order, then any custom role templates. A shipped role whose row is
 * missing (seed not run yet) falls back to the in-code definition.
 */
export async function loadRoleTemplates(): Promise<StoredRoleTemplate[]> {
  const rows = await prisma.template.findMany({ where: { type: 'role', status: 'active' }, orderBy: { createdAt: 'asc' } });
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const fromRow = (row: (typeof rows)[number]): StoredRoleTemplate | null => {
    let body: RoleTemplateBody;
    try {
      const parsed = RoleTemplateBodySchema.safeParse(JSON.parse(row.body));
      if (!parsed.success) return null;
      body = parsed.data;
    } catch {
      return null;
    }
    return {
      code: row.code, roleCode: body.roleCode, parentRoleCode: body.parentRoleCode, name: row.name,
      description: body.description, requiredModules: body.requiredModules,
      permissions: body.permissions as RoleTemplateDefinition['permissions'],
      shiftBased: body.shiftBased, handoverRequired: body.handoverRequired,
      capabilities: body.capabilities ?? [], requiresCouncilRegistration: body.requiresCouncilRegistration ?? false,
      templateId: row.id, version: body.version, updatedAt: row.updatedAt, isSystem: row.isSystem,
    };
  };

  const shipped = ALL_ROLE_TEMPLATES.map((t) => {
    const row = byCode.get(t.code);
    return (row && fromRow(row)) ?? { ...t, templateId: null, version: 1, updatedAt: null, isSystem: true };
  });
  const shippedCodes = new Set(ALL_ROLE_TEMPLATES.map((t) => t.code));
  const custom = rows.filter((r) => !shippedCodes.has(r.code)).map(fromRow).filter((t): t is StoredRoleTemplate => !!t);
  return [...shipped, ...custom];
}

export async function getRoleTree() {
  return buildRoleTree(await loadRoleTemplates());
}

export async function findRoleTemplate(code: string) {
  return getRoleTemplateByCode(code, await loadRoleTemplates());
}

// Roles (with their sub-roles) available to a hospital: the role must be unlocked and every module
// it requires must be enabled (rule 4)
export async function rolesForModules(modules: string[], unlockedRoles: string[]) {
  const enabled = new Set(modules);
  const allowed = (t: RoleTemplateDefinition) => t.requiredModules.every((m) => enabled.has(m));
  return (await getRoleTree())
    .filter((root) => unlockedRoles.includes(root.roleCode) && allowed(root))
    .map((root) => ({ ...root, subRoles: root.subRoles.filter(allowed) }));
}
