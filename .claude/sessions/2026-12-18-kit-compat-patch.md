---
session: Kit 1.0 compatibility patch
type: bugfix
status: closed
opened: 2026-12-18
version: "0.3"
plan: .claude/plans/2026-12-18-kit-compat-patch.md   # approved 2026-12-18
issue: "#7, #8, #9, #10"
depends_on:
  - 2026-12-18-devkit-tooling-baseline
  - 2026-12-18-full-code-review
closed: 2026-12-18
outcome: success
summary: >
  Shipped 0.2.2, which makes sgv safe beside svelte-gridlite-kit's pglite adapter. Every view and group query
  matches grid_id and id, and moveViewToGroup refuses another grid's view or group (#7). Migrations build their
  indexes after the columns they use, so they work on a kit-created table, and a failed init rejects
  waitForReady with ready left false (#8). The peers are Svelte 5 and PGLite >=0.5 <0.7 (#10), and the docs and
  demo are corrected (#9). Tagged v0.2.2 (the repo's first tag), published by Jason, and closed #2 and #7-#10.
decisions:
  - what: "The low-level db functions take gridId after db: (db, gridId, id, ...)"
    why: "It matches saveView(db, gridId, input). An old JavaScript call then puts the id in gridId and leaves id undefined, so it matches nothing, rather than the wrong row"
    result: "Breaking for direct callers, in the CHANGELOG; the store API and the consuming app are unchanged"
  - what: "moveViewToGroup checks both grids in one UPDATE and throws when no row changes"
    why: "A separate check then update could race; a silent no-op would hide a wrong group id"
    result: "groups.test.ts covers both the other grid's view and the other grid's group"
  - what: "initPromise never rejects; waitForReady rethrows the stored error"
    why: "An app that never calls waitForReady gets no unhandled rejection"
    result: "view-store.test.ts covers the rejection and ready staying false"
metrics:
  tests: { before: 25, after: 33, it_fails_flipped: 2 }
  lint_warnings: { before: 16, after: 14 }
  commits: 9
  issues_closed: 5
lessons:
  - title: "A signature change can make a new test pass before its fix"
    detail: "Calling renameGroup(db, 'h', id, 'Z') against the old (db, id, name) signature shifted every argument, so it matched nothing and the 'ignores another grid' test passed with the bug still there. Read each red-then-green test for why it is red, not just that it is."
    tag: testing
  - title: "The pre-commit hook runs the tests over the working tree, not the staged files"
    detail: "A red test for a later fix, left in the tree, blocks the commit of an earlier fix. Write each fix's tests just before that fix, or finish the fixes before committing."
    tag: process
---

# Session: Kit 1.0 compatibility patch (CLOSED)

## Problem

sgv shares `_gridlite_views` with svelte-gridlite-kit's pglite adapter, and two bugs break it there. Queries match a view or group on `id` alone, though since kit migration 4 an id is unique only per grid (#7). The migration builds the `last_used` index before adding the column, so it throws on a table the kit created first, and the store then reports ready over empty lists (#8). The S1 review added doc errors (#9) and the peer ranges (#10); Decisions 1 and 2 set the API changes. This fixes all four and ships 0.2.2. Plan: `~/.claude/plans/mossy-prancing-lobster-of-9bb97bb9-b276-4199-9868-6d6c03784a97.md`, approved 2026-12-18.

## Todo

- ✅ Reproduce: unit tests for the cross-grid reads and writes, cross-grid `moveViewToGroup`, a failed init and `aggregate_filters` kept (red now, beside the two `it.fails`)
- ✅ Fix: migration order; flip the `it.fails` in `migrations.test.ts` (#8)
- ✅ Fix: a failed init leaves `ready` false and rejects `waitForReady` (#8, Decision 2)
- ✅ Fix: every view and group query scoped by `grid_id`; `(db, gridId, …)` on the db functions; `moveViewToGroup` checks the group's grid; flip the `it.fails` in `views.test.ts` (#7, Decision 1)
- ✅ Fix: peer ranges `svelte ^5.0.0`, `pglite >=0.5.0 <0.7.0` (#10)
- ✅ Fix: docs and demo: CLAUDE.md examples, `PGlite.create` with no `as any`, README version, pnpm, Guides and props, the new signatures (#9); CHANGELOG `[Unreleased]`
- ✅ Verify: the profile's five checks and the pass-rule greps (env: `test`)
- ✅ Close: push; with CI green, date the CHANGELOG, bump to 0.2.2, tag and publish; close #2 and #7–#10 (each on Jason's go)

## Pass rule (fixed)

1. Both `it.fails` tests are now `it` and pass.
2. New unit tests pass:
   - each scoped function, with two grids sharing an id, reads or changes only the caller's grid's row (views: load, update, delete, touch, setDefault; groups: rename, icon, delete, reorder);
   - `moveViewToGroup` refuses another grid's group and leaves the row unchanged;
   - a failed init (a pre-made `_gridlite_views` without `grid_id`) makes `waitForReady` reject, and `ready` stays false;
   - `aggregate_filters` on a kit-created table survives `updateView`.
3. `pnpm check`, `pnpm test:run`, `pnpm lint` (no new warnings: ≤ 16, the `initPromise` one gone), `pnpm package` and `pnpm build` pass.
4. `grep` finds no `new PGlite(` and no `db as any` in README, `.claude/skills/` or the demo; CLAUDE.md's examples match `types.ts`.
5. `package.json` peers are `^5.0.0` and `>=0.5.0 <0.7.0`; the CHANGELOG has the 0.2.2 entries, marking the breaking change.
6. The session doc and the index check are clean.

**The stop:** go back to Jason if a fix needs a table shape change, if the consuming app uses a changed signature, if a test shows the kit's migrations failing after sgv's, and before each run that writes (push, version and tag, publish, closing issues).

## Scope

- **In:**
  - db modules `src/lib/db/views.ts`, `groups.ts` (grid scope) and `migrations.ts` (order only, no shape change);
  - the store `src/lib/stores/view-store.ts`;
  - the public signatures of `loadView`, `deleteView`, `renameGroup`, `deleteGroup`, `reorderGroups` and `moveViewToGroup` (same export names), and the `waitForReady` doc comment in `types.ts`;
  - `package.json`; the unit tests;
  - CLAUDE.md, README, CHANGELOG, the consumer skills where #9 or the signatures touch them, and the demo's db setup.
- **Out:** components (#12); limits, destroy, races, timestamps and the `error` store (#11); removing the raw db exports (#6); `~/svelte-gridlite-kit`.
- **Consumers:**
  - npm 0.2.2, breaking for direct callers of the six raw functions (flagged in the CHANGELOG);
  - `_gridlite_views` keeps its shape;
  - the consuming app uses only `runViewMigrations` and the store, so it needs no code change.

## Dependencies

- ✅ S0 baseline (`2026-12-18-devkit-tooling-baseline`)
- ✅ S1 review (`2026-12-18-full-code-review`): added Finding 2's error half, Findings 16, 19 and 20, and Decision 1's `gridId`

## Parking list

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|
| 1 | Nit | git tags, `CHANGELOG.md` link refs | The repo had no git tags, though npm has 0.0.1–0.2.1, so the CHANGELOG's compare links for 0.0.1–0.2.0 point at tags that don't exist. `v0.2.2` is the first tag. | Parked | Recreate the old tags from history, or rewrite those links, in a later ops or docs session |

## Outcome

**Success.** 0.2.2 is published (Jason ran `pnpm publish`) from tag `v0.2.2`. CI passed on `8b47881` and on `79d3fae`.

1. PASS: both `it.fails` tests are now `it` and pass (`885f67c`, `24080f2`).
2. PASS: the new tests pass:
   - views (load, update, delete, touch, setDefault) and groups (rename, icon, delete, reorder) act only on the caller's grid;
   - `moveViewToGroup` refuses another grid's group and another grid's view;
   - a failed init rejects `waitForReady` with `ready` false;
   - `aggregate_filters` survives `updateView` on a kit-created table.

   Two group tests passed before the fix only because of the old signatures (Lessons).
3. PASS: `check` (0 errors, 10 warnings), `test:run` (33/33), `lint` (0 errors, 14 warnings, down from 16), `package` and `build`.
4. PASS: no `new PGlite(` and no `db as any` in README, `.claude/skills/` or the demo. CLAUDE.md's `viewSelected` and `update` examples match `types.ts`.
5. PASS: the peers are `^5.0.0` and `>=0.5.0 <0.7.0`, and the CHANGELOG `[0.2.2] - 2026-12-18` marks the breaking change.
6. PASS: the index check is clean.

- Docs: CLAUDE.md, README.md, CHANGELOG.md, the quick-start and recipes skills, and the demo. The store-api, view-crud and components skills needed no change for 0.2.2; their limits and cascade claims are #11's.
- Knowledge: none.
- Changelog: `[0.2.2]`, dated.
- Cross-repo: the consuming app is on `^0.2.1`, so it takes 0.2.2 on its next install with no code change.
- Next: `2026-12-18-store-contract` (#11).

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
