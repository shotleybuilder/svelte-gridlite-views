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
    await renameGroup(db, a.id, "A2");
    await updateGroupIcon(db, a.id, "folder");
    await reorderGroups(db, [b.id, a.id]);
    expect(await groupNames("g")).toEqual(["B", "A2"]);
    expect(await groupNameExists(db, "g", "A2", a.id)).toBe(false);
  });

  it("moves a view into a group, and ungroups it when the group is deleted", async () => {
    const group = await createGroup(db, "g", { name: "A" });
    const view = await saveView(db, "g", { name: "v", config: config() });
    await moveViewToGroup(db, view.id, group.id);
    expect((await loadView(db, view.id))?.groupId).toBe(group.id);
    await deleteGroup(db, group.id);
    expect((await loadView(db, view.id))?.groupId).toBeUndefined();
    expect(await getGroupCount(db, "g")).toBe(0);
  });
});
