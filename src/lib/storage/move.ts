/**
 * Copy saved views from one storage to another (#6), for apps leaving
 * PGLite. `from` is never changed; a re-run is safe, because ids already
 * in `to` are skipped.
 */

import type { SavedView, ViewGroup } from "../types.js";
import type { ViewStorage } from "./types.js";
import { NAME_MAX } from "../db/limits.js";

/** What `moveViews` did for each grid. */
export interface MoveResult {
  grids: Record<
    string,
    {
      groups: { copied: number; merged: number; skipped: number };
      views: { copied: number; renamed: number; skipped: number };
      /** A refusal (such as a limit) stops the rest of that grid. */
      errors: string[];
    }
  >;
}

/** `Name (n)`, with the name cut so the whole fits in NAME_MAX. */
function numbered(name: string, n: number): string {
  const suffix = ` (${n})`;
  return name.slice(0, NAME_MAX - suffix.length) + suffix;
}

function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) {
    const candidate = numbered(name, n);
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Copy each grid's groups, views, default and (when both storages keep
 * it) column state from `from` to `to`, keeping ids, group links, usage
 * and timestamps:
 * - a group whose id `to` already has is skipped; one whose name it
 *   already has is merged (its views go to the existing group);
 * - a view whose id `to` already has is skipped; one whose name it
 *   already has is renamed `Name (2)`, `Name (3)`…;
 * - the default is copied only when `to` has none for the grid (setting
 *   it gives that view the move's time as its `updatedAt`).
 *
 * Rejects only if `from` can't be read; a refusal from `to` is recorded in
 * that grid's `errors` and the other grids go on. `from` is not changed.
 */
export async function moveViews(
  from: ViewStorage,
  to: ViewStorage,
  gridIds: string[],
): Promise<MoveResult> {
  // Read everything first, so a failed read changes nothing.
  const sources = new Map<
    string,
    { groups: ViewGroup[]; views: SavedView[]; defaultId: string | null }
  >();
  for (const gridId of gridIds) {
    const [groups, views, defaultView] = await Promise.all([
      from.loadGroups(gridId),
      from.loadViews(gridId),
      from.loadDefaultView(gridId),
    ]);
    sources.set(gridId, {
      groups,
      views,
      defaultId: defaultView?.id ?? null,
    });
  }

  const result: MoveResult = { grids: {} };
  for (const [gridId, source] of sources) {
    const report = {
      groups: { copied: 0, merged: 0, skipped: 0 },
      views: { copied: 0, renamed: 0, skipped: 0 },
      errors: [] as string[],
    };
    result.grids[gridId] = report;
    try {
      await moveGrid(from, to, gridId, source, report);
    } catch (err) {
      report.errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  return result;
}

async function moveGrid(
  from: ViewStorage,
  to: ViewStorage,
  gridId: string,
  source: { groups: ViewGroup[]; views: SavedView[]; defaultId: string | null },
  report: MoveResult["grids"][string],
): Promise<void> {
  const [toGroups, toViews, toDefault] = await Promise.all([
    to.loadGroups(gridId),
    to.loadViews(gridId),
    to.loadDefaultView(gridId),
  ]);

  // Groups, in their order; groupIds maps a source group to its target.
  const groupIds = new Map<string, string>();
  for (const group of [...source.groups].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  )) {
    if (toGroups.some((g) => g.id === group.id)) {
      groupIds.set(group.id, group.id);
      report.groups.skipped++;
      continue;
    }
    const sameName = toGroups.find((g) => g.name === group.name);
    if (sameName) {
      groupIds.set(group.id, sameName.id);
      report.groups.merged++;
      continue;
    }
    await to.insertGroup(gridId, {
      id: group.id,
      gridId,
      name: group.name,
      icon: group.icon,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
    });
    groupIds.set(group.id, group.id);
    report.groups.copied++;
  }

  // Views, in name order.
  const ids = new Set(toViews.map((v) => v.id));
  const names = new Set(toViews.map((v) => v.name));
  const copied: string[] = [];
  for (const view of source.views) {
    if (ids.has(view.id)) {
      report.views.skipped++;
      continue;
    }
    const name = freeName(view.name, names);
    await to.insertView(gridId, {
      ...view,
      gridId,
      name,
      groupId: view.groupId ? groupIds.get(view.groupId) : undefined,
      isDefault: false,
    });
    ids.add(view.id);
    names.add(name);
    copied.push(view.id);
    report.views.copied++;
    if (name !== view.name) report.views.renamed++;
  }

  // The default, only when `to` has none.
  if (source.defaultId && !toDefault && ids.has(source.defaultId)) {
    await to.setDefaultView(gridId, source.defaultId);
  }

  // Column state, when both storages keep it: the grid's own (if `to` has
  // none) and each copied view's.
  if (from.loadColumnState && to.loadColumnState && to.saveColumnState) {
    const gridState = await from.loadColumnState(gridId);
    if (
      gridState.length > 0 &&
      (await to.loadColumnState(gridId)).length === 0
    ) {
      await to.saveColumnState(gridId, gridState);
    }
    for (const viewId of copied) {
      const state = await from.loadColumnState(gridId, viewId);
      if (state.length > 0) await to.saveColumnState(gridId, state, viewId);
    }
  }
}
