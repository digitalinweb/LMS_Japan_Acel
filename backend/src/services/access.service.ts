import { Database } from '../db/client';
import { AuthUser } from '../middleware/auth';
import { AppError } from '../utils/errors';

export interface ModuleRow {
  id: number;
  slug: string;
  name: string;
  parent_id: number | null;
  sort_order: number;
}

export interface ModuleMenuItem extends ModuleRow {
  locked: boolean;
}

export async function getAllModules(db: Database): Promise<ModuleRow[]> {
  const result = await db.query<ModuleRow>(
    `SELECT id, slug, name, parent_id, sort_order
     FROM modules
     ORDER BY COALESCE(parent_id, 0) ASC, sort_order ASC, id ASC`,
  );
  return result.rows;
}

export async function resolveModule(db: Database, idOrSlug: string | number): Promise<ModuleRow> {
  const value = String(idOrSlug).trim();
  const isNumeric = /^\d+$/.test(value);

  const result = isNumeric
    ? await db.query<ModuleRow>(
        `SELECT id, slug, name, parent_id, sort_order FROM modules WHERE id = $1`,
        [Number(value)],
      )
    : await db.query<ModuleRow>(
        `SELECT id, slug, name, parent_id, sort_order FROM modules WHERE slug = $1`,
        [value],
      );

  if (result.rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Modul tidak ditemukan.');
  }
  return result.rows[0];
}

export async function computeModuleAccessSets(
  db: Database,
  user: AuthUser,
): Promise<{
  modules: ModuleRow[];
  contentAccessIds: Set<number>;
  menuUnlockedIds: Set<number>;
}> {
  const modules = await getAllModules(db);

  if (user.role === 'admin') {
    const allIds = new Set(modules.map((m) => m.id));
    return { modules, contentAccessIds: allIds, menuUnlockedIds: new Set(allIds) };
  }

  const directResult = await db.query<{ module_id: number }>(
    `SELECT DISTINCT pm.module_id
     FROM user_packages up
     JOIN package_modules pm ON pm.package_id = up.package_id
     WHERE up.user_id = $1
       AND (up.expired_at IS NULL OR up.expired_at > NOW())`,
    [user.id],
  );

  const directIds = new Set(directResult.rows.map((r) => r.module_id));
  const byId = new Map<number, ModuleRow>(modules.map((m) => [m.id, m]));

  // Top-down inheritance: owning parent unlocks all descendants
  const contentAccessIds = new Set<number>();
  for (const mod of modules) {
    let cursor: ModuleRow | undefined = mod;
    const visited = new Set<number>();
    while (cursor && !visited.has(cursor.id)) {
      visited.add(cursor.id);
      if (directIds.has(cursor.id)) {
        contentAccessIds.add(mod.id);
        break;
      }
      cursor = cursor.parent_id !== null ? byId.get(cursor.parent_id) : undefined;
    }
  }

  // Bottom-up visibility for parent container menus:
  // If a student owns `tg2-kenchiku`, parent `tg2` is unlocked in the menu,
  // while sibling `tg2-doboku` remains locked.
  const menuUnlockedIds = new Set<number>(contentAccessIds);
  for (const unlockedId of contentAccessIds) {
    let cursor = byId.get(unlockedId);
    const visited = new Set<number>();
    while (cursor && cursor.parent_id !== null && !visited.has(cursor.parent_id)) {
      visited.add(cursor.parent_id);
      menuUnlockedIds.add(cursor.parent_id);
      cursor = byId.get(cursor.parent_id);
    }
  }

  return { modules, contentAccessIds, menuUnlockedIds };
}

export async function getUserModulesMenu(db: Database, user: AuthUser): Promise<ModuleMenuItem[]> {
  const { modules, menuUnlockedIds } = await computeModuleAccessSets(db, user);
  return modules.map((m) => ({
    ...m,
    locked: !menuUnlockedIds.has(m.id),
  }));
}

export async function assertModuleContentAccess(
  db: Database,
  user: AuthUser,
  idOrSlug: string | number,
): Promise<ModuleRow> {
  const mod = await resolveModule(db, idOrSlug);
  const { contentAccessIds } = await computeModuleAccessSets(db, user);
  if (!contentAccessIds.has(mod.id)) {
    throw new AppError(403, 'MODULE_LOCKED', 'Modul ini tidak termasuk dalam paket aktif Anda.');
  }
  return mod;
}
