import { describe, it, expect, beforeEach } from "vitest";
import type { PGliteWithLive } from "@electric-sql/pglite/live";
import { runViewMigrations } from "./migrations.js";
import { saveView, loadView } from "./views.js";
import {
  createGroup,
  renameGroup,
  updateGroupIcon,
  deleteGroup,
  reorderGroups,
  moveViewToGroup,
  groupNameExists,
  getGroupCount,
} from "./groups.js";
import { memoryDb, config } from "../../tests/helpers.js";

let db: PGliteWithLive;

beforeEach(async () => {
  db = await memoryDb();
  await runViewMigrations(db);
});

async function groupNames(gridId: string): Promise<string[]> {
  const r = await db.query<{ name: string }>(
    `SELECT name FROM _gridlite_view_groups WHERE grid_id = $1 ORDER BY sort_order`,
    [gridId],
  );
  return r.rows.map((g) => g.name);
}

describe("groups CRUD", () => {
  it("creates groups with increasing sort order per grid", async () => {
    const a = await createGroup(db, "g", { name: "A", icon: "star" });
    const b = await createGroup(db, "g", { name: "B" });
    const other = await createGroup(db, "h", { name: "A" });
    expect(a).toMatchObject({
      gridId: "g",
      name: "A",
      icon: "star",
      sortOrder: 0,
    });
    expect(b.sortOrder).toBe(1);
    expect(b.icon).toBeUndefined();
    expect(other.sortOrder).toBe(0);
    expect(await getGroupCount(db, "g")).toBe(2);
  });

  it("refuses a duplicate name in the same grid", async () => {
    await createGroup(db, "g", { name: "A" });
    await expect(createGroup(db, "g", { name: "A" })).rejects.toThrow();
    expect(await groupNameExists(db, "g", "A")).toBe(true);
    expect(await groupNameExists(db, "h", "A")).toBe(false);
  });

  it("renames, sets the icon and reorders", async () => {
    const a = await createGroup(db, "g", { name: "A" });
    const b = await createGroup(db, "g", { name: "B" });
    await renameGroup(db, "g", a.id, "A2");
    await updateGroupIcon(db, "g", a.id, "folder");
    await reorderGroups(db, "g", [b.id, a.id]);
    expect(await groupNames("g")).toEqual(["B", "A2"]);
    expect(await groupNameExists(db, "g", "A2", a.id)).toBe(false);
  });

  it("moves a view into a group, and ungroups it when the group is deleted", async () => {
    const group = await createGroup(db, "g", { name: "A" });
    const view = await saveView(db, "g", { name: "v", config: config() });
    await moveViewToGroup(db, "g", view.id, group.id);
    expect((await loadView(db, "g", view.id))?.groupId).toBe(group.id);
    await deleteGroup(db, "g", group.id);
    expect((await loadView(db, "g", view.id))?.groupId).toBeUndefined();
    expect(await getGroupCount(db, "g")).toBe(0);
  });
});

// #7: group writes act only on the caller's grid's groups, and a view moves
// only into a group of its own grid.
describe("groups are scoped by grid", () => {
  async function group(id: string) {
    const r = await db.query<{
      name: string;
      icon: string | null;
      sort_order: number;
    }>(
      `SELECT name, icon, sort_order FROM _gridlite_view_groups WHERE id = $1`,
      [id],
    );
    return r.rows[0];
  }

  it("refuses rename and icon, ignores reorder and delete, from another grid", async () => {
    const a = await createGroup(db, "g", { name: "A" });
    const b = await createGroup(db, "g", { name: "B" });
    await expect(renameGroup(db, "h", a.id, "Z")).rejects.toThrow(
      "Group not found in this grid",
    );
    await expect(updateGroupIcon(db, "h", a.id, "folder")).rejects.toThrow(
      "Group not found in this grid",
    );
    await reorderGroups(db, "h", [b.id, a.id]);
    await deleteGroup(db, "h", a.id);
    expect(await group(a.id)).toEqual({ name: "A", icon: null, sort_order: 0 });
    expect((await group(b.id)).sort_order).toBe(1);
  });

  it("refuses to move a view into another grid's group", async () => {
    const theirs = await createGroup(db, "h", { name: "Theirs" });
    const view = await saveView(db, "g", { name: "v", config: config() });
    await expect(moveViewToGroup(db, "g", view.id, theirs.id)).rejects.toThrow(
      /not found in this grid/,
    );
    expect((await loadView(db, "g", view.id))?.groupId).toBeUndefined();
  });

  it("refuses to move another grid's view", async () => {
    const mine = await createGroup(db, "g", { name: "Mine" });
    const view = await saveView(db, "h", { name: "v", config: config() });
    await expect(moveViewToGroup(db, "g", view.id, mine.id)).rejects.toThrow(
      /not found in this grid/,
    );
    expect((await loadView(db, "h", view.id))?.groupId).toBeUndefined();
  });
});

// #11 (S1 Findings 4, 6): the group limit and sort order hold under
// concurrent calls, and a reorder is all-or-nothing.
describe("groups under concurrency", () => {
  it("T13 two concurrent createGroup at 19 leave exactly 20, in contiguous order", async () => {
    for (let i = 0; i < 19; i++) {
      await createGroup(db, "g", { name: `G${i}` });
    }
    const results = await Promise.allSettled([
      createGroup(db, "g", { name: "A" }),
      createGroup(db, "g", { name: "B" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason.message).toBe(
      "Group limit reached (20 groups per grid)",
    );
    expect(await getGroupCount(db, "g")).toBe(20);
    const r = await db.query<{ sort_order: number }>(
      `SELECT sort_order FROM _gridlite_view_groups WHERE grid_id = 'g' ORDER BY sort_order`,
    );
    expect(r.rows.map((x) => x.sort_order)).toEqual(
      Array.from({ length: 20 }, (_, i) => i),
    );
  });
});

// #11 (S1 Finding 6): a reorder is all-or-nothing.
describe("group reorder", () => {
  it("T19 two concurrent reorders end in one of the two orders, never a mix", async () => {
    const a = await createGroup(db, "g", { name: "A" });
    const b = await createGroup(db, "g", { name: "B" });
    const c = await createGroup(db, "g", { name: "C" });
    await Promise.all([
      reorderGroups(db, "g", [a.id, b.id, c.id]),
      reorderGroups(db, "g", [c.id, b.id, a.id]),
    ]);
    const r = await db.query<{ name: string; sort_order: number }>(
      `SELECT name, sort_order FROM _gridlite_view_groups WHERE grid_id = 'g' ORDER BY name`,
    );
    const orders = r.rows.map((x) => x.sort_order);
    expect([
      [0, 1, 2],
      [2, 1, 0],
    ]).toContainEqual(orders);
  });
});
