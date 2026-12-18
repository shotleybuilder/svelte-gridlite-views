import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { moveViews } from "./move.js";
import { pgliteViewStorage } from "./pglite.js";
import { localStorageViewStorage } from "./local.js";
import type { ViewStorage } from "./types.js";
import { memoryDb, fakeLocalStorage } from "../../tests/helpers.js";
import { memoryStorage } from "../../tests/memory-storage.js";
import { viewRecord, groupRecord } from "../../tests/storage-contract.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("moveViews (S10)", { timeout: 30_000 }, () => {
  it("S10a PGLite → localStorage keeps ids, groups, the default, usage and times; renames legacy duplicates; a re-run copies nothing; from is unchanged", async () => {
    const db = await memoryDb();
    const from = pgliteViewStorage(db);
    await from.init!();
    vi.stubGlobal("localStorage", fakeLocalStorage());
    const to = localStorageViewStorage();
    await to.init!();

    const team = await from.insertGroup(
      "browse",
      groupRecord({ name: "Team", icon: "★" }),
    );
    const later = await from.insertGroup(
      "browse",
      groupRecord({ name: "Later" }),
    );
    const a = await from.insertView(
      "browse",
      viewRecord({
        name: "Alpha",
        groupId: team.id,
        usageCount: 9,
        lastUsed: "2026-04-05T06:07:08.901Z",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-02-02T00:00:00.000Z",
        description: "First",
      }),
    );
    // Two rows that share a name, as 0.2.x could store them.
    await db.query(
      `INSERT INTO _gridlite_views (id, grid_id, name, last_used, created_at, updated_at)
       VALUES ('dup-1', 'browse', 'Same', '2026-03-03 00:00:00', '2026-03-03 00:00:00', '2026-03-03 00:00:00'),
              ('dup-2', 'browse', 'Same', '2026-03-04 00:00:00', '2026-03-04 00:00:00', '2026-03-04 00:00:00')`,
    );
    await from.setDefaultView("browse", a.id);
    await from.insertView(
      "glossary",
      viewRecord({ gridId: "glossary", name: "G" }),
    );

    const before = {
      views: await from.loadViews("browse"),
      groups: await from.loadGroups("browse"),
    };

    const result = await moveViews(from, to, ["browse", "glossary"]);
    expect(result.grids.browse).toEqual({
      groups: { copied: 2, merged: 0, skipped: 0 },
      views: { copied: 3, renamed: 1, skipped: 0 },
      errors: [],
    });
    expect(result.grids.glossary.views.copied).toBe(1);

    const moved = await to.loadViews("browse");
    expect(moved.map((v) => v.name)).toEqual(["Alpha", "Same", "Same (2)"]);
    // Setting the default bumps the view's updatedAt, as it does on PGLite.
    const fromA = await from.loadView("browse", a.id);
    const toA = await to.loadView("browse", a.id);
    expect({ ...toA, updatedAt: "" }).toEqual({ ...fromA, updatedAt: "" });
    expect(toA).toMatchObject({
      usageCount: 9,
      lastUsed: "2026-04-05T06:07:08.901Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      groupId: team.id,
      isDefault: true,
    });
    expect(await to.loadView("browse", "dup-1")).toEqual(
      await from.loadView("browse", "dup-1"),
    );
    expect((await to.loadDefaultView("browse"))?.id).toBe(a.id);
    expect(
      (await to.loadGroups("browse")).map((g) => [g.id, g.name, g.icon]),
    ).toEqual([
      [team.id, "Team", "★"],
      [later.id, "Later", undefined],
    ]);
    expect((await to.loadView("browse", "dup-2"))?.createdAt).toBe(
      "2026-03-04T00:00:00.000Z",
    );

    const again = await moveViews(from, to, ["browse", "glossary"]);
    expect(again.grids.browse).toEqual({
      groups: { copied: 0, merged: 0, skipped: 2 },
      views: { copied: 0, renamed: 0, skipped: 3 },
      errors: [],
    });
    expect(await to.loadViews("browse")).toEqual(moved);

    expect(await from.loadViews("browse")).toEqual(before.views);
    expect(await from.loadGroups("browse")).toEqual(before.groups);
  });

  describe("conflicts", () => {
    let from: ViewStorage;
    let to: ViewStorage;

    beforeEach(() => {
      from = memoryStorage();
      to = memoryStorage();
    });

    it("S10b a group whose name `to` already has is merged; its views go there", async () => {
      const theirs = await to.insertGroup("g", groupRecord({ name: "Team" }));
      const mine = await from.insertGroup("g", groupRecord({ name: "Team" }));
      const v = await from.insertView("g", viewRecord({ groupId: mine.id }));
      const result = await moveViews(from, to, ["g"]);
      expect(result.grids.g.groups).toEqual({
        copied: 0,
        merged: 1,
        skipped: 0,
      });
      expect((await to.loadView("g", v.id))?.groupId).toBe(theirs.id);
      expect(await to.loadGroups("g")).toHaveLength(1);
    });

    it("S10c at the limit, the refusal is in errors and the rest of the grid stops; other grids go on", async () => {
      for (let i = 0; i < 49; i++) {
        await to.insertView("g", viewRecord({ name: `to ${i}` }));
      }
      for (const name of ["a", "b", "c"]) {
        await from.insertView("g", viewRecord({ name }));
      }
      await from.insertView(
        "h",
        viewRecord({ gridId: "h", name: "other grid" }),
      );

      const result = await moveViews(from, to, ["g", "h"]);
      expect(result.grids.g.views.copied).toBe(1);
      expect(result.grids.g.errors).toEqual([
        "View limit reached (50 views per grid)",
      ]);
      expect(await to.loadViews("g")).toHaveLength(50);
      expect(result.grids.h.views.copied).toBe(1);
      expect(result.grids.h.errors).toEqual([]);
    });

    it("S10d when both sides have a default, `to`'s stays", async () => {
      const theirs = await to.insertView("g", viewRecord({ name: "Theirs" }));
      await to.setDefaultView("g", theirs.id);
      const mine = await from.insertView("g", viewRecord({ name: "Mine" }));
      await from.setDefaultView("g", mine.id);
      await moveViews(from, to, ["g"]);
      expect((await to.loadDefaultView("g"))?.id).toBe(theirs.id);
      expect((await to.loadView("g", mine.id))?.isDefault).toBe(false);
    });

    it("S10e column state goes with the copied views when both storages keep it", async () => {
      const cols = [
        { name: "x", visible: false, width: 5, position: 0, label: null },
      ];
      const v = await from.insertView("g", viewRecord());
      await from.saveColumnState!("g", cols);
      await from.saveColumnState!("g", cols, v.id);
      await moveViews(from, to, ["g"]);
      expect(await to.loadColumnState!("g")).toEqual(cols);
      expect(await to.loadColumnState!("g", v.id)).toEqual(cols);
    });

    it("S10f rejects, changing nothing, when `from` can't be read", async () => {
      await from.insertView("g", viewRecord());
      const broken: ViewStorage = {
        ...from,
        loadViews: async (gridId) => {
          if (gridId === "bad") throw new Error("unreadable");
          return from.loadViews(gridId);
        },
      };
      await expect(moveViews(broken, to, ["g", "bad"])).rejects.toThrow(
        "unreadable",
      );
      expect(await to.loadViews("g")).toEqual([]);
    });
  });
});
