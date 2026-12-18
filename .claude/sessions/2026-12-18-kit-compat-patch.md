---
session: Kit 1.0 compatibility patch
type: bugfix
status: pending
opened: 2026-12-18
version: "0.3"
issue: "#7, #8, #9, #10"
depends_on:
  - 2026-12-18-devkit-tooling-baseline
---

# Session: Kit 1.0 compatibility patch (PENDING)

## Problem

Two bugs found in S0 break sgv beside svelte-gridlite-kit's pglite adapter, which shares `_gridlite_views`. (1) Since kit migration 4 a view id is unique only per grid, but sgv's updates and deletes match `WHERE id = $1`, so they can hit another grid's view. (2) `runViewMigrations` creates the `last_used` index before adding the column, so on a table the kit created first it throws, and `initViewStore` silently never starts its live queries. Both are pinned by `it.fails` tests. The S1 review may add to this patch.

## Todo (draft, set in plan mode)

- ⬜ Fix: migration order (S0 Finding 2); flip the `it.fails` in `migrations.test.ts`
- ⬜ Fix: scope view and group updates and deletes by `grid_id` (S0 Finding 1); flip the `it.fails` in `views.test.ts`
- ⬜ Fix: peer ranges (Svelte 5 only; PGLite range as kit's adapter)
- ⬜ Fix: a required `gridId` on the exported db functions (S1 Decision 1, 0.2.2 half; breaking, flagged in the CHANGELOG)
- ⬜ Fix: a failed init rejects `waitForReady` and leaves `ready` false (S1 Decision 2, 0.2.2 half)
- ⬜ Docs: CLAUDE.md's `viewSelected` and `update` examples; `PGlite.create` in every snippet, no `as any`; README version, pnpm, Guides and props (S1 Findings 16, 19, 20)
- ⬜ Close: #2 on GitHub (shipped in 0.2.0, `bc05628`), 0.2.2 CHANGELOG, publish on Jason's go

## Dependencies

- ✅ S0 baseline (`2026-12-18-devkit-tooling-baseline`)
- ✅ S1 review (`2026-12-18-full-code-review`): added Findings 2's error half, 16, 19, 20 and Decision 1's `gridId`
