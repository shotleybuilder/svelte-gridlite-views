# Plan: Kit 1.0 compatibility patch, 0.2.2 (resume `2026-12-18-kit-compat-patch`)

## Context

sgv shares `_gridlite_views` with svelte-gridlite-kit's pglite adapter, and two bugs break it there:
- **#7:** queries match a view or group on `id` alone, but since kit migration 4 an id is unique only per grid, so a delete can remove another grid's view.
- **#8:** the migration builds the `last_used` index before adding the column, so it throws on a table the kit created first. The store then reports ready over empty lists.

The S1 review added doc errors (#9) and the peer ranges (#10), and Jason's Decisions 1 and 2 set the API changes. This session fixes all four and ships 0.2.2. The pending doc has draft todos and no plan; this plan sets them.

What planning found:
- **Exported functions whose signatures change** (`src/lib/index.ts`): `loadView`, `deleteView`, `renameGroup`, `deleteGroup`, `reorderGroups`, `moveViewToGroup`. Also unscoped:
  - `setDefaultView`: its second statement is unscoped, but it already takes `gridId`, so only its SQL changes;
  - the internal `updateView`, `touchViewUsage`, `updateGroupIcon`;
  - the read-back `SELECT`s in `saveView` and `createGroup`.
- **New argument order** `(db, gridId, …)`, as in `saveView(db, gridId, input)`. An old JavaScript call such as `deleteView(db, "v1")` then puts the id where `gridId` goes and leaves `id` undefined. It matches nothing, so it changes nothing, rather than hitting the wrong row.
- **The consuming app** (read-only check) imports only `runViewMigrations` (unchanged), the components, the store and types. It uses Svelte 5.57 and PGLite 0.5.5, both inside the new ranges. Its `^0.2.1` range takes 0.2.2 automatically.
- **Kit adapter peer:** `@electric-sql/pglite >=0.5.0 <0.7.0`.
- **`waitForReady`** is called only by the demo; no component reads `ready`.

## Session

- **Type and title:** `bugfix`, "Kit 1.0 compatibility patch"
- **Aim:** Make sgv safe beside svelte-gridlite-kit's pglite adapter and correct its peer ranges and docs, then ship 0.2.2.
- **Version:** `"0.3"`, Must row "#7 #8 #9 #10 Kit 1.0 compatibility patch … 0.2.2".

## Scope

**In:**
- **DB modules:** `src/lib/db/views.ts`, `src/lib/db/groups.ts` (grid scope); `src/lib/db/migrations.ts` (order only, with no table shape change).
- **Store:** `src/lib/stores/view-store.ts`, for the new db signatures and a failed init.
- **Public exports:** the six signatures above (named here as the profile requires); `index.ts` keeps the same names. Types: only the `waitForReady` doc comment in `types.ts`.
- **Package:** `package.json` (peer ranges, version).
- **Tests:** `src/lib/db/*.test.ts`, `src/lib/stores/view-store.test.ts`.
- **Docs and demo:** `CLAUDE.md`, `README.md`, `CHANGELOG.md`, `.claude/skills/{quick-start,store-api,recipes,view-crud,components}/SKILL.md` (only where #9 or the new signatures touch them), and `src/routes/demo/+page.svelte` (`PGlite.create`, no `as any`).

**Out:**
- Components: S1's Findings 9–15 are #12.
- Limits, destroy, races, timestamps and the `error` store: #11.
- Removing the raw db exports: #6, 0.3.0.
- Editing `~/svelte-gridlite-kit`.

**Cross-repo impact:**
- npm: 0.2.2, with a breaking change to six raw db functions, flagged in the CHANGELOG (Decision 1).
- Shared table `_gridlite_views`: no shape change. Migrations now succeed after the kit's 1–4.
- Consuming app: no code change needed. It gets the fix on its next install.

## Design

1. **Migration order (#8):** move the `last_used` index, and all the `_gridlite_views` indexes, after the ADD COLUMN loop and before the FK and `group_id` index. Statements are unchanged, so it stays idempotent. The ADD COLUMN loop interpolates `column`/`type` from the fixed `extensionColumns` list (allowed by the standard).
2. **Failed init (#8, Decision 2):**
   - `initPromise` keeps catching, and stores the error in `initError`. `ready` stays false.
   - `waitForReady()` becomes `await initPromise; if (initError) throw initError;`.
   - The `console.error` stays.
3. **Grid scope (#7, Decision 1):**
   - Every view and group query that takes an id adds `AND grid_id = $n`. The functions take `(db, gridId, id, …)`: `loadView`, `updateView`, `deleteView`, `touchViewUsage`; `renameGroup`, `updateGroupIcon`, `deleteGroup`, `reorderGroups(db, gridId, ids)`.
   - `setDefaultView`'s second statement is scoped too.
   - `moveViewToGroup(db, gridId, viewId, groupId)` updates only when the view is in the grid and the group is null or in the same grid. Done in one statement: `… WHERE id = $v AND grid_id = $g AND ($grp IS NULL OR EXISTS (SELECT 1 FROM _gridlite_view_groups WHERE id = $grp AND grid_id = $g))`. If no row changed, it throws "View or group not found in this grid".
   - The store passes its `gridId` throughout.
4. **Peer ranges (#10):** `svelte: ^5.0.0`; `@electric-sql/pglite: >=0.5.0 <0.7.0` (as the kit's adapter).
5. **Docs (#9):**
   - CLAUDE.md: `e.detail.view.config`; `update(id, { config })`; "12 view actions"; the peer-deps paragraph.
   - README: version, pnpm, the Guides line, the ViewSidebar props `storageKey` and `searchPlaceholder`.
   - Every snippet uses `await PGlite.create({ extensions: { live } })` with no `as any`, in the README, the skills and the demo.
   - The raw-function signatures follow the code (README, recipes skill).
6. **CHANGELOG `[Unreleased]`:**
   - Fixed: #7, #8.
   - Changed (breaking for direct callers): the six signatures.
   - Changed: `waitForReady` rejects on a failed init.
   - Changed: the peer ranges.
   - Fixed: the docs.

## Pass rule

1. Both `it.fails` tests are now `it` and pass.
2. New unit tests pass for each of these:
   - for each scoped function: two grids share an id, and only the caller's grid's row is read or changed (views: load, update, delete, touch, setDefault; groups: rename, icon, delete, reorder);
   - `moveViewToGroup` refuses a group from another grid and leaves the row unchanged;
   - a failed init (a pre-made `_gridlite_views` without `grid_id`) makes `waitForReady` reject, and `ready` stays false;
   - `aggregate_filters` on a kit-created table survives `updateView`.
3. `pnpm check`, `pnpm test:run`, `pnpm lint` (no new warnings: the count is ≤ 16 and the `initPromise` one is gone), `pnpm package` and `pnpm build` pass.
4. `grep` finds no `new PGlite(` and no `db as any` in README, `.claude/skills/` or the demo. CLAUDE.md's examples match `types.ts`.
5. `package.json` peers are `^5.0.0` and `>=0.5.0 <0.7.0`. The CHANGELOG has the 0.2.2 entries, marking the breaking change.
6. The session doc and the index check are clean.

**The stop (go back to Jason):**
- a fix needs a table shape change;
- the consuming app turns out to use a changed signature;
- a test shows the kit's migrations failing after sgv's (an order sgv can't fix alone);
- before each run that writes, below.

## Todos (bugfix phases)

1. ⬜ **Reproduce:** unit tests for the cross-grid reads and writes, cross-grid `moveViewToGroup`, a failed init and `aggregate_filters` kept (red now, beside the two `it.fails`)
2. ⬜ **Fix:** migration order; flip the `it.fails` in `migrations.test.ts` (#8)
3. ⬜ **Fix:** a failed init leaves `ready` false and rejects `waitForReady` (#8, Decision 2)
4. ⬜ **Fix:** every view and group query scoped by `grid_id`; `(db, gridId, …)` on the db functions; `moveViewToGroup` checks the group's grid; flip the `it.fails` in `views.test.ts` (#7, Decision 1)
5. ⬜ **Fix:** peer ranges `svelte ^5.0.0`, `pglite >=0.5.0 <0.7.0` (#10)
6. ⬜ **Fix:** docs and demo: CLAUDE.md examples, `PGlite.create` with no `as any`, README version, pnpm, Guides and props, the new signatures (#9); CHANGELOG `[Unreleased]`
7. ⬜ **Verify:** the profile's five checks and the pass-rule greps (env: `test`)
8. ⬜ **Close:** push; with CI green, date the CHANGELOG, bump to 0.2.2, tag and publish; close #2 and #7–#10 (each on Jason's go)

Commits: tests go in with their fix, because the pre-commit hook runs the tests. One commit each for todos 2–4; 5 and 6 together.

## Agents

| Part | Agent |
|---|---|
| Long check or test output, if any | `sertantai:summariser` (free) |

No review or debugging agent is planned (none asked for).

## Runs that write (each is Jason's go; approving the plan does not give it)

- `git push` to origin `main`
- `npm version 0.2.2` (commit and tag), and pushing the tag
- `pnpm publish` of 0.2.2 to npm, from a clean `main` equal to origin with CI green
- Closing #2, #7, #8, #9 and #10 on GitHub

## Verification

- `pnpm test:run`: the flipped `it` tests and the new tests pass. Before each fix, check that its new test fails without the fix (red, then green).
- `pnpm check`, `pnpm lint`, `pnpm package` (publint), `pnpm build`.
- `pnpm pack --dry-run`: the tarball's `package.json` has the new peers and version.
- The greps from pass rule 4.

## Time box

About 2 hours to a pushed, CI-green 0.2.2 candidate. Publish follows on Jason's go.
