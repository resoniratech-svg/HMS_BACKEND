import { MODULE_CATALOGUE, CORE_MODULE_KEYS, ALWAYS_AVAILABLE_ROLES, ModuleCatalogueEntry } from '../config/constants';

export interface ModuleDependencyError {
  module: string;
  missing: string[];
}

export interface ModuleValidationResult {
  valid: boolean;
  errors: ModuleDependencyError[];
  missingCore: string[];
}

const CATALOGUE_MAP = new Map<string, ModuleCatalogueEntry>(
  MODULE_CATALOGUE.map((m) => [m.key, m])
);

/**
 * Validates module dependencies and core module inclusion.
 */
export function validateModuleDependencies(modules: string[]): ModuleValidationResult {
  const set = new Set(modules);
  const errors: ModuleDependencyError[] = [];
  const missingCore: string[] = [];

  // Check core modules
  for (const coreKey of CORE_MODULE_KEYS) {
    if (!set.has(coreKey)) {
      missingCore.push(coreKey);
    }
  }

  // Check dependencies for every enabled module
  for (const modKey of modules) {
    const entry = CATALOGUE_MAP.get(modKey);
    if (!entry) continue;

    const missing = entry.dependsOn.filter((dep) => !set.has(dep));
    if (missing.length > 0) {
      errors.push({ module: modKey, missing });
    }
  }

  return {
    valid: errors.length === 0 && missingCore.length === 0,
    errors,
    missingCore,
  };
}

/**
 * Computes all hospital roles unlocked by the given set of enabled modules.
 * Always includes hospital_admin, receptionist, doctor, and accounts.
 */
export function resolveUnlockedRoles(modules: string[]): string[] {
  const roles = new Set<string>(ALWAYS_AVAILABLE_ROLES);

  for (const modKey of modules) {
    const entry = CATALOGUE_MAP.get(modKey);
    if (entry && entry.rolesUnlocked) {
      for (const role of entry.rolesUnlocked) {
        roles.add(role);
      }
    }
  }

  return Array.from(roles);
}

/**
 * Repairs a module list: adds core modules and, transitively, every dependency of every
 * enabled module (e.g. emergency -> nursing -> ipd -> housekeeping). Unknown keys are kept
 * so callers can still report them. Order of the input is preserved; additions are appended.
 */
export function autoRepairModuleDependencies(modules: string[]): string[] {
  const out = [...new Set(modules)];
  const set = new Set(out);
  const add = (key: string) => {
    if (!set.has(key)) { set.add(key); out.push(key); }
  };
  for (const core of CORE_MODULE_KEYS) add(core);
  let changed = true;
  while (changed) {
    changed = false;
    for (const key of [...out]) {
      for (const dep of CATALOGUE_MAP.get(key)?.dependsOn ?? []) {
        if (!set.has(dep)) { add(dep); changed = true; }
      }
    }
  }
  return out;
}
