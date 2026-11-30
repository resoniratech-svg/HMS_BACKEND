import { prisma } from '../db/prisma';
import { audit } from '../utils/audit';
import { ALL_ROLE_TEMPLATES } from '../config/roleTemplates';
import { RoleTemplateBodySchema, roleBodyFromDefinition } from '../modules/role-templates/role-templates.service';

/**
 * Section 2 migration and seed for the 13-role model (re-runnable):
 *  - missing role templates are created (system, active);
 *  - rows from the earlier model (body not in the section 2 shape, or never edited in the portal and
 *    different from the shipped permissions) are rewritten — this moves nursing actions from doctor
 *    to nurse and MOD/IT actions from hospital_admin to manager_on_duty / it — and get a new version;
 *  - rows the Super Admin has edited are kept as they are.
 * Every create and rewrite writes an audit row.
 */
export async function seedRoleTemplates() {
  let createdCount = 0;
  let updatedCount = 0;

  for (const t of ALL_ROLE_TEMPLATES) {
    const existing = await prisma.template.findFirst({ where: { code: t.code, hospitalId: null } });

    if (!existing) {
      const created = await prisma.template.create({
        data: {
          type: 'role', code: t.code, name: t.name, subject: null,
          body: JSON.stringify(roleBodyFromDefinition(t, 1)), variables: [], isSystem: true, status: 'active',
        },
      });
      await audit({
        action: 'template.role_seeded', module: 'templates', entityId: created.id, userRole: 'system',
        newValues: { code: t.code, roleCode: t.roleCode, parentRoleCode: t.parentRoleCode, version: 1 },
      });
      createdCount++;
      continue;
    }

    let stored: unknown = null;
    try { stored = JSON.parse(existing.body); } catch { /* not JSON: rewrite */ }
    const parsed = RoleTemplateBodySchema.safeParse(stored);
    const versioned = parsed.success && typeof (stored as { version?: unknown }).version === 'number';
    const editedInPortal = existing.updatedBy !== null;
    const differs = !parsed.success
      || JSON.stringify(parsed.data.permissions) !== JSON.stringify(t.permissions)
      || JSON.stringify(parsed.data.requiredModules) !== JSON.stringify(t.requiredModules)
      || JSON.stringify(parsed.data.capabilities ?? null) !== JSON.stringify(t.capabilities ?? [])
      || parsed.data.requiresCouncilRegistration !== t.requiresCouncilRegistration;
    const needsRewrite = !versioned || (!editedInPortal && differs);
    // V2: rows saved before V2 (including ones the Super Admin edited) get the V2 fields; their
    // permissions are kept when edited
    const missingV2 = parsed.success && (parsed.data.capabilities === undefined || parsed.data.requiresCouncilRegistration === undefined);

    if (needsRewrite) {
      const version = (parsed.success ? parsed.data.version : 0) + (versioned ? 1 : 0) || 1;
      await prisma.template.update({
        where: { id: existing.id },
        data: { name: t.name, type: 'role', body: JSON.stringify(roleBodyFromDefinition(t, version)), isSystem: true, status: 'active' },
      });
      await audit({
        action: 'template.role_migrated', module: 'templates', entityId: existing.id, userRole: 'system',
        oldValues: { permissions: parsed.success ? parsed.data.permissions : null, status: existing.status },
        newValues: { permissions: t.permissions, capabilities: t.capabilities, version, migration: 'v2' },
      });
      updatedCount++;
    } else if (missingV2 && parsed.success) {
      const version = parsed.data.version + 1;
      const body = { ...parsed.data, capabilities: t.capabilities ?? [], requiresCouncilRegistration: t.requiresCouncilRegistration ?? false, version };
      await prisma.template.update({ where: { id: existing.id }, data: { body: JSON.stringify(body), isSystem: true, status: 'active' } });
      await audit({
        action: 'template.role_migrated', module: 'templates', entityId: existing.id, userRole: 'system',
        newValues: { capabilities: body.capabilities, requiresCouncilRegistration: body.requiresCouncilRegistration, version, migration: 'v2' },
      });
      updatedCount++;
    } else if (!existing.isSystem || existing.status !== 'active') {
      // System role templates cannot be deactivated (rule 7)
      await prisma.template.update({ where: { id: existing.id }, data: { isSystem: true, status: 'active' } });
    }
  }

  console.log(`✅ Role templates: ${createdCount} created, ${updatedCount} migrated (${ALL_ROLE_TEMPLATES.length} shipped)`);
  return { createdCount, updatedCount, total: ALL_ROLE_TEMPLATES.length };
}

// Allow direct CLI invocation
if (require.main === module) {
  seedRoleTemplates()
    .catch((err) => {
      console.error('Failed to seed role templates:', err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
