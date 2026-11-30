import { Request, Response, NextFunction } from 'express';
import { getRoleTree, findRoleTemplate, loadRoleTemplates } from './role-templates.service';

/**
 * GET /api/v1/superadmin/role-templates
 * Role tree (13-role model) from the role templates rows, each with its version.
 * Query params: ?flat=true (optional, returns flat array instead of hierarchical tree)
 */
export async function listRoleTemplates(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (req.query.flat === 'true') {
      const all = await loadRoleTemplates();
      res.json({ success: true, data: all, total: all.length });
      return;
    }
    const tree = await getRoleTree();
    res.json({ success: true, data: tree, total: tree.length });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/v1/superadmin/role-templates/:roleCode
 * Accepts a role code (doctor) or template code (ROLE_DOCTOR). A root role includes its sub-roles.
 */
export async function getRoleTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const roleCode = String(req.params.roleCode);
    const template = await findRoleTemplate(roleCode);
    if (!template) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: `Role template '${roleCode}' not found` });
      return;
    }
    const subRoles = template.parentRoleCode
      ? undefined
      : (await getRoleTree()).find((r) => r.code === template.code)?.subRoles ?? [];
    res.json({ success: true, data: { ...template, ...(subRoles && { subRoles }) } });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/v1/superadmin/role-templates/:roleCode
 * Updates role template permissions, name, or description.
 */
export async function updateRoleTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const roleCode = String(req.params.roleCode);
    const template = await findRoleTemplate(roleCode);
    if (!template || !template.templateId) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: `Role template '${roleCode}' not found` });
      return;
    }

    const { updateTemplate } = await import('../templates/templates.service');
    const { prisma } = await import('../../db/prisma');
    const row = await prisma.template.findUnique({ where: { id: template.templateId } });
    if (!row) {
      res.status(404).json({ success: false, code: 'NOT_FOUND', message: `Template row not found` });
      return;
    }

    const currentBody = JSON.parse(row.body);
    const newPermissions = req.body.permissions ?? currentBody.permissions;
    const newName = req.body.name ?? currentBody.name;
    const newDesc = req.body.description !== undefined ? req.body.description : currentBody.description;
    const newRequiredModules = req.body.requiredModules ?? currentBody.requiredModules;

    const mergedBody = {
      ...currentBody,
      permissions: newPermissions,
      ...(newName && { name: newName }),
      ...(newDesc !== undefined && { description: newDesc }),
      ...(newRequiredModules && { requiredModules: newRequiredModules }),
    };

    const actorId = req.user?.sub ?? '';
    await updateTemplate(template.templateId, {
      body: JSON.stringify(mergedBody),
      name: newName,
    }, actorId);

    const updated = await findRoleTemplate(roleCode);
    res.json({ success: true, data: updated, message: 'Role template updated successfully' });
  } catch (err) {
    next(err);
  }
}
