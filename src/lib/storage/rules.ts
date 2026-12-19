/**
 * The storage rules over one grid's in-memory document (internal: not
 * exported from the package). `localStorageViewStorage` and the tests'
 * reference storage apply these synchronously, so a check and its write
 * can't interleave within a page. PGLite enforces the same rules in SQL.
 */

import type { SavedView, ViewConfig, ViewGroup } from "../types.js";
import type {
  ColumnStateEntry,
  GroupRecord,
  ViewStorage,
  ViewUpdates,
} from "./types.js";
import { GROUP_LIMIT, VIEW_LIMIT } from "../db/limits.js";

/** One grid's views, groups and column state. */
export interface GridDoc {
  views: SavedView[];
  groups: ViewGroup[];
  /** Keyed by view id; `""` is the grid's own state. */
  columnState: Record<string, ColumnStateEntry[]>;
}

export function emptyDoc(): GridDoc {
  return { views: [], groups: [], columnState: {} };
}

const now = () => new Date().toISOString();

/** Code-point order, as PGLite's `ORDER BY name` sorts. */
export function byName(a: { name: string }, b: { name: string }): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

export function byOrder(a: ViewGroup, b: ViewGroup): number {
  return a.sortOrder - b.sortOrder;
}

/** A copy of the config; no aggregate filters reads back as absent, as in PGLite. */
function storedConfig(config: ViewConfig): ViewConfig {
  const copy = structuredClone(config);
  if (copy.aggregateFilters?.length === 0) delete copy.aggregateFilters;
  return copy;
}

// ─── Views ────────────────────────────────────────────────────────

function findView(doc: GridDoc, id: string): SavedView {
  const view = doc.views.find((v) => v.id === id);
  if (!view) throw new Error("View not found in this grid");
  return view;
}

export function insertView(
  doc: GridDoc,
  gridId: string,
  view: SavedView,
): SavedView {
  if (doc.views.length >= VIEW_LIMIT) {
    throw new Error(`View limit reached (${VIEW_LIMIT} views per grid)`);
  }
  if (doc.views.some((v) => v.name === view.name)) {
    throw new Error(`A view named "${view.name}" already exists`);
  }
  if (view.groupId && !doc.groups.some((g) => g.id === view.groupId)) {
    throw new Error("Group not found in this grid");
  }
  const stored: SavedView = structuredClone({
    ...view,
    config: storedConfig(view.config),
    gridId,
    isDefault: false,
  });
  doc.views.push(stored);
  return structuredClone(stored);
}

export function updateView(
  doc: GridDoc,
  id: string,
  updates: ViewUpdates,
): void {
  const view = findView(doc, id);
  const { name, description, config, originalQuery } = updates;
  if (
    name !== undefined &&
    name !== view.name &&
    doc.views.some((v) => v.id !== id && v.name === name)
  ) {
    throw new Error(`A view named "${name}" already exists`);
  }
  if (
    name === undefined &&
    description === undefined &&
    config === undefined &&
    originalQuery === undefined
  ) {
    return;
  }
  if (name !== undefined) view.name = name;
  if (description !== undefined) {
    view.description = description.trim() || undefined;
  }
  if (config !== undefined) view.config = storedConfig(config);
  if (originalQuery !== undefined) view.originalQuery = originalQuery;
  view.updatedAt = now();
}

export function touchView(doc: GridDoc, id: string): void {
  const view = doc.views.find((v) => v.id === id);
  if (!view) return;
  const at = now();
  view.usageCount += 1;
  view.lastUsed = at;
  view.updatedAt = at;
}

export function deleteView(doc: GridDoc, id: string): void {
  doc.views = doc.views.filter((v) => v.id !== id);
  if (id !== "") delete doc.columnState[id];
}

export function setDefaultView(doc: GridDoc, id: string): void {
  const view = findView(doc, id);
  for (const v of doc.views) {
    if (v.isDefault && v !== view) v.isDefault = false;
  }
  if (!view.isDefault) {
    view.isDefault = true;
    view.updatedAt = now();
  }
}

export function loadViews(doc: GridDoc): SavedView[] {
  return structuredClone(doc.views).sort(byName);
}

export function loadView(doc: GridDoc, id: string): SavedView | null {
  const view = doc.views.find((v) => v.id === id);
  return view ? structuredClone(view) : null;
}

export function loadDefaultView(doc: GridDoc): SavedView | null {
  const view = doc.views.find((v) => v.isDefault);
  return view ? structuredClone(view) : null;
}

// ─── Groups ───────────────────────────────────────────────────────

function findGroup(doc: GridDoc, id: string): ViewGroup {
  const group = doc.groups.find((g) => g.id === id);
  if (!group) throw new Error("Group not found in this grid");
  return group;
}

export function insertGroup(
  doc: GridDoc,
  gridId: string,
  group: GroupRecord,
): ViewGroup {
  if (doc.groups.length >= GROUP_LIMIT) {
    throw new Error(`Group limit reached (${GROUP_LIMIT} groups per grid)`);
  }
  if (doc.groups.some((g) => g.name === group.name)) {
    throw new Error(`A group named "${group.name}" already exists`);
  }
  const sortOrder = Math.max(-1, ...doc.groups.map((g) => g.sortOrder)) + 1;
  const stored: ViewGroup = {
    id: group.id,
    gridId,
    name: group.name,
    ...(group.icon !== undefined ? { icon: group.icon } : {}),
    sortOrder,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
  doc.groups.push(stored);
  return { ...stored };
}

export function renameGroup(doc: GridDoc, id: string, name: string): void {
  const group = findGroup(doc, id);
  if (doc.groups.some((g) => g.id !== id && g.name === name)) {
    throw new Error(`A group named "${name}" already exists`);
  }
  group.name = name;
  group.updatedAt = now();
}

export function updateGroupIcon(
  doc: GridDoc,
  id: string,
  icon: string | null,
): void {
  const group = findGroup(doc, id);
  if (icon === null) delete group.icon;
  else group.icon = icon;
  group.updatedAt = now();
}

export function deleteGroup(doc: GridDoc, id: string): void {
  if (!doc.groups.some((g) => g.id === id)) return;
  doc.groups = doc.groups.filter((g) => g.id !== id);
  for (const v of doc.views) {
    if (v.groupId === id) delete v.groupId;
  }
}

export function reorderGroups(doc: GridDoc, orderedIds: string[]): void {
  const at = now();
  orderedIds.forEach((id, index) => {
    const group = doc.groups.find((g) => g.id === id);
    if (group) {
      group.sortOrder = index;
      group.updatedAt = at;
    }
  });
}

export function moveViewToGroup(
  doc: GridDoc,
  viewId: string,
  groupId: string | null,
): void {
  const view = doc.views.find((v) => v.id === viewId);
  if (
    !view ||
    (groupId !== null && !doc.groups.some((g) => g.id === groupId))
  ) {
    throw new Error("View or group not found in this grid");
  }
  if (groupId === null) delete view.groupId;
  else view.groupId = groupId;
  view.updatedAt = now();
}

export function loadGroups(doc: GridDoc): ViewGroup[] {
  return doc.groups.map((g) => ({ ...g })).sort(byOrder);
}

// ─── Column state ─────────────────────────────────────────────────

/** By position, nulls last, then by name: PGLite's `ORDER BY` (and kit's). */
export function byPosition(a: ColumnStateEntry, b: ColumnStateEntry): number {
  if (a.position !== b.position) {
    if (a.position === null) return 1;
    if (b.position === null) return -1;
    return a.position - b.position;
  }
  return byName(a, b);
}

export function loadColumnState(
  doc: GridDoc,
  viewId?: string,
): ColumnStateEntry[] {
  return structuredClone(doc.columnState[viewId ?? ""] ?? []).sort(byPosition);
}

/** Replace the state; one entry per column name, the last one given. */
export function saveColumnState(
  doc: GridDoc,
  columns: ColumnStateEntry[],
  viewId?: string,
): void {
  const byColumn = new Map(columns.map((c) => [c.name, c]));
  doc.columnState[viewId ?? ""] = structuredClone([...byColumn.values()]);
}

// ─── A storage over per-grid documents ───────────────────────────

/** How a document-backed storage reads and writes one grid's document. */
export interface DocIO {
  /** The grid's document; an empty one if none is stored. */
  read(gridId: string): GridDoc;
  /** Replace the grid's document. Throws if it can't be stored. */
  write(gridId: string, doc: GridDoc): void;
}

/**
 * A `ViewStorage` whose every method reads the grid's document, applies a
 * rule and writes it back, with no await in between: so within a page
 * two calls can't interleave.
 */
export function docStorage(io: DocIO): ViewStorage {
  function change<T>(gridId: string, apply: (doc: GridDoc) => T): T {
    const doc = io.read(gridId);
    const result = apply(doc);
    io.write(gridId, doc);
    return result;
  }
  const read = (gridId: string) => io.read(gridId);

  return {
    async loadViews(gridId) {
      return loadViews(read(gridId));
    },
    async loadView(gridId, id) {
      return loadView(read(gridId), id);
    },
    async insertView(gridId, view) {
      return change(gridId, (doc) => insertView(doc, gridId, view));
    },
    async updateView(gridId, id, updates) {
      change(gridId, (doc) => updateView(doc, id, updates));
    },
    async touchView(gridId, id) {
      if (!read(gridId).views.some((v) => v.id === id)) return;
      change(gridId, (doc) => touchView(doc, id));
    },
    async deleteView(gridId, id) {
      const doc = read(gridId);
      if (!doc.views.some((v) => v.id === id) && !(id in doc.columnState)) {
        return;
      }
      change(gridId, (d) => deleteView(d, id));
    },
    async setDefaultView(gridId, id) {
      change(gridId, (doc) => setDefaultView(doc, id));
    },
    async loadDefaultView(gridId) {
      return loadDefaultView(read(gridId));
    },
    async loadGroups(gridId) {
      return loadGroups(read(gridId));
    },
    async insertGroup(gridId, group) {
      return change(gridId, (doc) => insertGroup(doc, gridId, group));
    },
    async renameGroup(gridId, id, name) {
      change(gridId, (doc) => renameGroup(doc, id, name));
    },
    async updateGroupIcon(gridId, id, icon) {
      change(gridId, (doc) => updateGroupIcon(doc, id, icon));
    },
    async deleteGroup(gridId, id) {
      if (!read(gridId).groups.some((g) => g.id === id)) return;
      change(gridId, (doc) => deleteGroup(doc, id));
    },
    async reorderGroups(gridId, orderedIds) {
      change(gridId, (doc) => reorderGroups(doc, orderedIds));
    },
    async moveViewToGroup(gridId, viewId, groupId) {
      change(gridId, (doc) => moveViewToGroup(doc, viewId, groupId));
    },
    async loadColumnState(gridId, viewId) {
      return loadColumnState(read(gridId), viewId);
    },
    async saveColumnState(gridId, columns, viewId) {
      change(gridId, (doc) => saveColumnState(doc, columns, viewId));
    },
  };
}
