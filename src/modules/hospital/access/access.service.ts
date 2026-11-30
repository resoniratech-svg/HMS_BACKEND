import { prisma } from '../../../db/prisma';
import { audit } from '../../../utils/audit';
import { ALL_ROLE_TEMPLATES, RoleTemplateDefinition } from '../../../config/roleTemplates';

export async function getAccessGrid(hospitalId: string) {
  const [hospital, roles] = await Promise.all([
    prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: { enabledModules: true },
    }),
    prisma.role.findMany({
      where: { hospitalId, status: 'active' },
      orderBy: [{ isCustom: 'asc' }, { name: 'asc' }],
    }),
  ]);

  const enabledModules = hospital.enabledModules ?? [];

  // Build grid: moduleKey -> roleCode -> actions[]
  const grid: Record<string, Record<string, string[]>> = {};

  for (const mod of enabledModules) {
    grid[mod] = {};
    for (const r of roles) {
      const perms = (r.permissions as Record<string, string[]>) ?? {};
      grid[mod][r.code] = perms[mod] ?? [];
    }
  }

  return {
    modules: enabledModules,
    roles: roles.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      isSystem: !r.isCustom,
      basedOnRole: r.baseRoleCode,
    })),
    grid,
    matrix: grid,
  };
}

export async function listRoles(hospitalId: string) {
  const [roles, userCounts] = await Promise.all([
    prisma.role.findMany({
      where: { hospitalId },
      orderBy: [{ isCustom: 'asc' }, { name: 'asc' }],
    }),
    prisma.user.groupBy({
      by: ['roleId'],
      where: { hospitalId, status: 'active', roleId: { not: null } },
      _count: { id: true },
    }),
  ]);

  const countMap = new Map(userCounts.map((c) => [c.roleId, c._count.id]));

  return roles.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    isSystem: !r.isCustom,
    basedOnRole: r.baseRoleCode,
    status: r.status,
    activeUserCount: countMap.get(r.id) ?? 0,
    permissions: r.permissions,
  }));
}

export async function getRoleById(hospitalId: string, id: string) {
  const role = await prisma.role.findFirstOrThrow({
    where: { id, hospitalId },
  });

  const activeUserCount = await prisma.user.count({
    where: { hospitalId, roleId: id, status: 'active' },
  });

  return { ...role, activeUserCount };
}

export async function createCustomRole(
  hospitalId: string,
  data: {
    name: string;
    basedOnRole: string;
    description: string;
    permissions?: Record<string, string[]>;
  },
  actorId: string,
) {
  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    select: { enabledModules: true },
  });

  const baseRole = await prisma.role.findFirst({
    where: { hospitalId, code: data.basedOnRole },
  });

  const basePerms = (baseRole?.permissions as Record<string, string[]>) ?? {};
  const requestedPerms = data.permissions ?? basePerms;

  // Intersect with hospital package modules
  const sanitizedPerms: Record<string, string[]> = {};
  for (const [mod, actions] of Object.entries(requestedPerms)) {
    if (hospital.enabledModules.includes(mod)) {
      sanitizedPerms[mod] = actions;
    }
  }

  // Generate code: slugify name
  const code = `custom_${data.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30)}`;

  const role = await prisma.role.create({
    data: {
      hospitalId,
      code,
      name: data.name,
      description: data.description,
      isCustom: true,
      baseRoleCode: data.basedOnRole,
      permissions: sanitizedPerms,
      status: 'active',
      createdBy: actorId,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.role.custom_created',
    module: 'access',
    entityId: role.id,
    newValues: { code: role.code, name: role.name, basedOn: data.basedOnRole },
  });

  return role;
}

export async function updateRole(
  hospitalId: string,
  id: string,
  data: { name?: string; description?: string },
  actorId: string,
) {
  const existing = await prisma.role.findFirstOrThrow({ where: { id, hospitalId } });

  const updated = await prisma.role.update({
    where: { id },
    data: {
      name: data.name ?? existing.name,
      description: data.description ?? existing.description,
    },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.role.updated',
    module: 'access',
    entityId: id,
    oldValues: { name: existing.name },
    newValues: data,
  });

  return updated;
}

export async function updateRolePermissions(
  hospitalId: string,
  id: string,
  permissions: Record<string, string[]>,
  actorId: string,
) {
  const [role, hospital] = await Promise.all([
    prisma.role.findFirstOrThrow({ where: { id, hospitalId } }),
    prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: { enabledModules: true },
    }),
  ]);

  const sanitized: Record<string, string[]> = {};

  // Admin Lockout Protection (PART T2): hospital_admin must never lose users, access or audit permissions
  if (role.code === 'hospital_admin' || role.baseRoleCode === 'hospital_admin' || role.code === 'ROLE_HOSPITAL_ADMIN') {
    const essentialActions = ['view', 'create', 'edit', 'approve', 'delete', 'export', 'print'];
    sanitized['users'] = permissions['users'] && permissions['users'].length > 0 ? permissions['users'] : essentialActions;
    sanitized['access'] = permissions['access'] && permissions['access'].length > 0 ? permissions['access'] : essentialActions;
    sanitized['audit'] = permissions['audit'] && permissions['audit'].length > 0 ? permissions['audit'] : essentialActions;
  }

  // Intersect remaining modules with package
  for (const [mod, actions] of Object.entries(permissions)) {
    if (hospital.enabledModules.includes(mod)) {
      sanitized[mod] = actions;
    }
  }

  const updated = await prisma.role.update({
    where: { id },
    data: { permissions: sanitized },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.role.permissions_updated',
    module: 'access',
    entityId: id,
    oldValues: (role.permissions as Record<string, unknown>) ?? null,
    newValues: sanitized,
  });

  return updated;
}

export async function resetRoleToDefault(hospitalId: string, id: string, actorId: string) {
  const [role, hospital] = await Promise.all([
    prisma.role.findFirstOrThrow({ where: { id, hospitalId } }),
    prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: { enabledModules: true },
    }),
  ]);

  const templateCode = role.baseRoleCode ?? role.code;
  const template = ALL_ROLE_TEMPLATES.find(
    (t: RoleTemplateDefinition) => t.roleCode === templateCode || t.code === templateCode,
  );

  const defaultPerms = template?.permissions ?? {};
  const sanitized: Record<string, string[]> = {};

  for (const [mod, actions] of Object.entries(defaultPerms)) {
    if (hospital.enabledModules.includes(mod)) {
      sanitized[mod] = actions as string[];
    }
  }

  const updated = await prisma.role.update({
    where: { id },
    data: { permissions: sanitized },
  });

  await audit({
    userId: actorId,
    hospitalId,
    action: 'hospital.role.reset_default',
    module: 'access',
    entityId: id,
    newValues: { template: templateCode },
  });

  return updated;
}

export async function compareRoleWithDefault(hospitalId: string, id: string) {
  const [role, hospital] = await Promise.all([
    prisma.role.findFirstOrThrow({ where: { id, hospitalId } }),
    prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: { enabledModules: true },
    }),
  ]);

  const templateCode = role.baseRoleCode ?? role.code;
  const template = ALL_ROLE_TEMPLATES.find(
    (t: RoleTemplateDefinition) => t.roleCode === templateCode || t.code === templateCode,
  );

  const currentPerms = (role.permissions as Record<string, string[]>) ?? {};
  const rawDefaultPerms = (template?.permissions as Record<string, string[]>) ?? {};

  const defaultPerms: Record<string, string[]> = {};
  for (const [mod, actions] of Object.entries(rawDefaultPerms)) {
    if (hospital.enabledModules.includes(mod)) {
      defaultPerms[mod] = actions;
    }
  }

  const allModules = Array.from(new Set([...Object.keys(currentPerms), ...Object.keys(defaultPerms)]));
  const diffs: Array<{ module: string; added: string[]; removed: string[] }> = [];

  for (const mod of allModules) {
    const cur = currentPerms[mod] ?? [];
    const def = defaultPerms[mod] ?? [];

    const added = cur.filter((a) => !def.includes(a));
    const removed = def.filter((a) => !cur.includes(a));

    if (added.length > 0 || removed.length > 0) {
      diffs.push({ module: mod, added, removed });
    }
  }

  return {
    roleCode: role.code,
    roleName: role.name,
    templateCode,
    isIdentical: diffs.length === 0,
    differences: diffs,
  };
}

export async function previewSidebar(hospitalId: string, idOrRole: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrRole);
  const hospital = await prisma.hospital.findUniqueOrThrow({
    where: { id: hospitalId },
    select: { enabledModules: true },
  });

  const role = isUuid
    ? await prisma.role.findFirst({ where: { id: idOrRole, hospitalId } })
    : await prisma.role.findFirst({
        where: {
          hospitalId,
          OR: [
            { code: { equals: idOrRole, mode: 'insensitive' } },
            { baseRoleCode: { equals: idOrRole, mode: 'insensitive' } },
            { code: { equals: `ROLE_${idOrRole.toUpperCase()}`, mode: 'insensitive' } },
          ],
        },
      });

  let roleCode = role?.code;
  let roleName = role?.name;
  let perms: Record<string, string[]> = (role?.permissions as Record<string, string[]>) ?? {};

  if (!role) {
    const template = ALL_ROLE_TEMPLATES.find(
      (t) =>
        t.roleCode.toLowerCase() === idOrRole.toLowerCase() ||
        t.code.toLowerCase() === idOrRole.toLowerCase() ||
        t.code.toLowerCase() === `role_${idOrRole.toLowerCase()}`,
    );
    if (!template) {
      throw Object.assign(new Error(`Role "${idOrRole}" not found`), { status: 404, code: 'NOT_FOUND' });
    }
    roleCode = template.code;
    roleName = template.name;
    perms = (template.permissions as Record<string, string[]>) ?? {};
  }

  const enabled = new Set(hospital.enabledModules);

  // List modules where role has at least 'view' permission and module is enabled
  const visibleModules = Object.entries(perms)
    .filter(([mod, actions]) => enabled.has(mod) && actions.includes('view'))
    .map(([mod, actions]) => ({
      module: mod,
      actions,
    }));

  return {
    roleCode,
    roleName,
    visibleModules,
  };
}

export async function getAccessHistory(hospitalId: string) {
  const logs = await prisma.auditLog.findMany({
    where: { hospitalId, module: 'access' },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return logs.map((l) => ({
    id: String(l.id),
    action: l.action,
    userId: l.userId,
    createdAt: l.createdAt,
    oldValues: l.oldValues,
    newValues: l.newValues,
  }));
}
