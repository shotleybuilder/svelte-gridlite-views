# Review: full code review, chunk A (data layer), code standard

- Date: 2026-12-18
- Reviewer: `sertantai:code-reviewer` (Fable)
- Target: files at HEAD `b8341cc`: `src/lib/db/{views,groups,migrations}.ts`, `src/lib/stores/view-store.ts`, `src/lib/types.ts`, `src/lib/index.ts`, `src/lib/db/*.test.ts`, `src/lib/stores/view-store.test.ts`, `src/tests/helpers.ts`
- Report as returned (paths shortened to repo-relative):

No tests were run; findings come from reading the code, the kit's migrations and PGLite 0.5.17's built files.

### View and group queries match on `id` alone — Blocker
- Where: `src/lib/db/views.ts:88,100,168,178,188,204`; `src/lib/db/groups.ts:49,62,73,83,92,104`
- Finding: `loadView`, `updateView`, `deleteView`, `touchViewUsage`, the second statement of `setDefaultView`, and every group write use `WHERE id = $1` with no `grid_id`.
  - With the kit's key `(grid_id, id)`, `deleteView(db, "same")` removes both grids' rows (pinned by `it.fails`, `views.test.ts:118`).
  - Without duplicate ids: a store for grid `g` calling `actions.setDefaultView(<id of a view in h>)` clears `g`'s default and gives `h` a second one.
  - `moveViewToGroup` accepts a group from another grid.
- Fix: Pass `gridId` to every function and add `AND grid_id = $n`. In `moveViewToGroup`, check the group belongs to the grid. Flip the `it.fails`.

### Migration throws on a kit-created table; store reports ready — Blocker
- Where: `src/lib/db/migrations.ts:63-66` (index) before `:81-99` (ADD COLUMN); `src/lib/stores/view-store.ts:113-116`
- Finding: `idx_gridlite_views_last_used` is created before `last_used` is added. On a table from kit migrations 1–4 this fails with "column last_used does not exist" (pinned by `it.fails`, `migrations.test.ts:52`). The catch then sets `ready` true, no live query starts, and `waitForReady` resolves. The consumer sees an empty view list, and `save` inserts into a table missing columns.
- Fix: Add the columns before any index. On failure, reject `waitForReady` and expose an error state; never set `ready`.

### Limits not enforced for views — Major
- Where: `src/lib/stores/view-store.ts:122-126,143,160`
- Finding: `actions.save`, `update` and `rename` have no count, name-length, description-length or empty-name check. The 50-view and 100-char checks exist only in `SaveViewModal.svelte:38,50`, so a direct `actions.save` or the exported `saveView` bypasses them. `createGroup` (`:222-232`) counts then inserts, so two concurrent calls at 19 groups both pass.
- Fix: Validate in the store or db layer. Make count and insert one statement (`INSERT … SELECT … WHERE (SELECT COUNT(*) …) < $n`) or one transaction followed by `syncToFs()`.

### `destroy()` leaks live queries when init is slow — Major
- Where: `src/lib/stores/view-store.ts:284-289`, `:67-103`
- Finding: If `destroy()` runs before `setupLiveQueries` finishes (a component unmounted during migrations), the three unsubscribe handles are still null. Init then subscribes all three and nothing ever releases them.
- Fix: Set a `destroyed` flag. `destroy` awaits `initPromise`; `setupLiveQueries` unsubscribes at once when the flag is set.

### Actions don't wait for ready; multi-statement writes can interleave — Major
- Where: `src/lib/stores/view-store.ts:121-216`; `src/lib/db/views.ts:199-206`; `src/lib/db/groups.ts:85-95`
- Finding: `initPromise` is never awaited by any action, so `save` before migrations fails with a raw "relation does not exist". `setDefaultView` is two awaited statements: two concurrent calls run clear, clear, set A, set B and leave two defaults, and `loadDefaultView`'s `LIMIT 1` then picks arbitrarily. `reorderGroups` is a loop of separate updates.
- Fix: Await `initPromise` in each action. Use a single statement (`SET is_default = (id = $2) WHERE grid_id = $1`) or a transaction with `syncToFs()`.

### Types don't match runtime — Major
- Where: `src/lib/types.ts:62-64,78-91`; `src/lib/db/views.ts:47-49`
- Finding: PGLite's timestamp parser returns `Date` (`parse: e => … new Date(e)` in `dist/chunk-Y6PULSM7.js`). `rowToView` and `rowToGroup` pass it through, so `lastUsed`, `createdAt` and `updatedAt` are `Date` objects typed `string // ISO timestamp`. `ViewRow` types the JSONB columns as `string`, but they arrive parsed. No test asserts a type; `views.test.ts:55` compares two values that are both `Date`.
- Fix: Convert with `.toISOString()` in the mappers, or change the types. Add an assertion.

### Internal helpers exported as public API — Major
- Where: `src/lib/index.ts:17-32,46-48`
- Finding: The raw db functions and `ViewRow` / `ViewGroupRow` are exported and documented (`README.md:111-115`, `.claude/skills/recipes/SKILL.md:219`). They bypass validation and are not grid-scoped. Fixing the first Blocker changes their signatures, which is a semver break.
- Fix: Name the export change in the session plan. Drop them, or re-export grid-scoped versions, and update the README and skills.

### Test gaps — Major
- Where: `src/lib/stores/view-store.test.ts`; `src/lib/db/groups.test.ts`
- Finding: No test covers a failed init, `destroy` during init, actions before ready, view limits, the group limit, concurrent calls, cross-grid update / touch / setDefault / group writes, or `updateView` preserving `aggregate_filters` on a kit-created table.
- Fix: Add them alongside the fixes.

### Nit
- `src/lib/db/views.ts:177`: the "cascades via ON DELETE CASCADE" comment is false, since no FK exists to `_gridlite_column_state`.
- `updateView` cannot clear a description.
- `console.log` runs on every action in a library.
- `ViewGroup.isCollapsed` is never set.
