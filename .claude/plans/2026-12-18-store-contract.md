# Plan: Store contract (resume `2026-12-18-store-contract`, #11), r2 after plan review

## Context

The S1 review found that the view store doesn't keep the contract its docs promise:
- limits are checked only in `SaveViewModal`;
- `destroy()` during init leaks live queries;
- actions don't wait for init;
- two-statement writes interleave;
- timestamps arrive as `Date`, though typed as ISO strings.

#6 rebuilds the store over a storage interface, so this session fixes the behaviour first and pins it in tests #6 must keep. Findings 4–8, 17 and 21 of `2026-12-18-full-code-review`; Decisions 2 and 3. Ships in 0.3.0 with #6, with no publish this session.

Found while planning:
- **Timestamps are wrong, not just mistyped.** PGLite's session zone is UTC and `TIMESTAMP` holds the UTC wall clock. But PGLite parses that text with `new Date(text)`, which JavaScript reads as local time. Tested in-memory with `TZ=America/New_York`: every timestamp read 5 h late, and London summer time is off by 1 h. Converting with `.toISOString()` would keep the error, so the UTC text is read in SQL. That still meets Decision 3: ISO strings, with the documented `SavedView` type unchanged.
- **Atomicity:** PGLite runs one statement at a time, but awaited statements from concurrent calls interleave. One conditional statement is atomic and needs no `transaction()`, so this session adds no transactions (and no `syncToFs` concern).
- **The consuming app** (`~/Desktop/sertantai-compliance/frontend/src/lib/views/seed-defaults.ts`, `glossary-views.ts`, `routes/browse/+page.svelte`, read-only):
  - it seeds 12 views with unique names, the longest 26 characters;
  - it saves only names that are missing, after removing duplicates by name.

  The new rules don't affect it.
- **svelte-gridlite-kit's adapter** inserts its own rows into `_gridlite_views` (`~/svelte-gridlite-kit/packages/pglite/src/views.ts:62`). Rows with the same `grid_id` count toward that grid's 50-view limit and its name check, as they already count in `getStorageStats` today.

## Plan review (r1, `sertantai:plan-reviewer`, 2026-12-18): triage

| # | Finding | Triage | Where answered |
|---|---|---|---|
| B1 | The `console.log` rule contradicts the scope | Take | Pass rule 3 is narrowed to `src/lib/stores/` and `src/lib/db/`; `migrations.ts` is added to scope; component logs stay (#12) |
| B2 | Error strings, layers, update and description behaviour, group trimming, `setDefaultView` `updated_at` and `sort_order` left open | Take | Design 1 and 3: every string and layer fixed |
| B3 | The `ViewRow`/`ViewGroupRow` `_utc` fields are undecided, and the fallbacks untested | Take | Design 4: final field lists; tests T15 and T16 |
| M1 | Rows already stored that break the rules; kit rows | Take | Design 1 "Rows already stored"; T10–T12; the kit adapter is named under consumers |
| M2 | Negative tests missing; reorder not checkable; TZ test file | Take | The test table: T1–T20 with files; reorder is tested by concurrency (T19) |
| M3 | Steps don't name files, or the existing tests they change | Take | Todos list their files and the existing tests they touch |
| M4 | The consuming-app check has no location | Take | Done while planning (Context) |
| Nit | `docs/architecture-plan.md` claims a cascade | Take | Todo 6 corrects it; pass rule 3's grep covers `docs/` |

## Session

- **Type and title:** `bugfix`, "Store contract"
- **Aim:** Make the store enforce what its docs promise (limits, safe init and destroy, atomic writes, correct ISO timestamps, a visible init error) and pin it in tests before #6.
- **Version:** `"0.3"`, Must row "#11 Store contract (`2026-12-18-store-contract`), 0.3.0".

## Scope

**In:**
- **DB modules:** `src/lib/db/views.ts`, `src/lib/db/groups.ts`, `src/lib/db/migrations.ts` (its log line only), and a new internal `src/lib/db/limits.ts`, not exported from `index.ts`.
- **Store:** `src/lib/stores/view-store.ts`.
- **Public types:**
  - `ViewStoreBundle.error: Readable<Error | null>` (additive);
  - `ViewRow` and `ViewGroupRow` field types (Design 4);
  - the `ViewGroup.isCollapsed` comment.

  `index.ts` doesn't change.
- **Tests:**
  - `src/lib/db/views.test.ts`, `src/lib/db/groups.test.ts`, `src/lib/stores/view-store.test.ts`;
  - a new `src/lib/db/timestamps.test.ts`;
  - `src/tests/fake-store.ts` (adds `error`).
- **Docs:**
  - CLAUDE.md (Validation Rules, the store list);
  - README;
  - CHANGELOG;
  - `.claude/skills/store-api/SKILL.md`, `view-crud/SKILL.md`, `recipes/SKILL.md`;
  - `docs/architecture-plan.md` (its cascade lines).

**Out:**
- **Components (#12):** their messages and logs, and Duplicate's "(Copy)" names. A Duplicate of a view whose name is over 93 characters will now be refused by the store (107 > 100), and `ViewSelector` shows its existing alert.
- The storage interface (#6).
- Any DDL change.
- Publishing.

**Consumers:**
- **npm:** 0.3.0, with the Changed entries below.
- **Shared tables:** no shape change; reads add `to_char` columns.
- **svelte-gridlite-kit's adapter:** its rows count toward the limits of a shared `grid_id`.
- **The consuming app:** unaffected (Context).
- **Saved views already in IndexedDB** still load, delete and take config-only updates (Design 1, "Rows already stored").

## Design

### 1. Limits, names and errors

`limits.ts` exports `VIEW_LIMIT = 50`, `GROUP_LIMIT = 20`, `NAME_MAX = 100` and `DESCRIPTION_MAX = 500`, used by the store and the db modules.

**Exact errors, all plain `Error`:**

| Case | Message | Thrown by |
|---|---|---|
| empty view name (after trim) | `View name is required` | store: save, update, rename |
| view name > 100 | `View name must be 100 characters or less` | store: save, update, rename |
| description > 500 | `Description must be 500 characters or less` | store: save, update |
| 51st view in the grid | `View limit reached (50 views per grid)` | db `saveView` |
| duplicate view name in the grid | `A view named "<name>" already exists` | db `saveView`, `updateView` |
| view id not in the grid | `View not found in this grid` | db `updateView` (a non-empty update), `setDefaultView` |
| empty group name, or over 100 | `Group name is required` / `Group name must be 100 characters or less` (unchanged) | store: createGroup, renameGroup |
| 21st group | `Group limit reached (20 groups per grid)` (unchanged text) | db `createGroup` |
| duplicate group name | `A group named "<name>" already exists` | store: createGroup, renameGroup (it maps the unique-constraint error, code `23505`) |

**Layers:**
- The store trims names (views and groups) and checks emptiness and lengths in `actions.save`, `update` (when `name` or `description` is given), `rename`, `createGroup` and `renameGroup`.
- The db layer enforces the count and name uniqueness atomically, so the raw `saveView`, `updateView` and `createGroup` enforce them too. The raw functions don't check lengths; they are removed in 0.3.0 (#6).
- `SaveViewModal` keeps its own checks and messages (#12).

**DB statements:**
- `saveView`: `INSERT … SELECT $1…$14 WHERE (SELECT COUNT(*) FROM _gridlite_views WHERE grid_id = $2) < 50 AND NOT EXISTS (SELECT 1 … WHERE grid_id = $2 AND name = $3)`. On 0 rows it reads the count to choose between the limit and duplicate messages.
- `updateView` with a `name`: the `WHERE` adds `AND (name = $new OR NOT EXISTS (another row in the grid, id <> $id, with name = $new))`. Resending a view's own unchanged name always passes.
  - On 0 rows it checks whether the view exists, and throws not found or duplicate.
  - `updateView` with `{}` stays a no-op that doesn't throw (the existing test "an empty update changes nothing" stays green).
- **Description:**
  - `save` and `update` store `null` for `""` or whitespace (db layer: `description?.trim() || null`);
  - `update({ description: undefined })` leaves it unchanged;
  - the result: `SavedView.description` is `undefined`.
- `createGroup`: one statement: `INSERT … SELECT $1, $2, $3, $4, COALESCE((SELECT MAX(sort_order) … grid), -1) + 1, $5, $5 WHERE (SELECT COUNT(*) … grid) < 20`. On 0 rows it throws the limit error. The read-back is scoped by grid.

**Rows already stored that break the rules** (made by 0.2.x or by the kit):
- they still load, delete and take config-only updates;
- an update that resends the view's own name passes the duplicate check, but still has to be ≤ 100;
- a rename must meet all the rules;
- a grid already holding ≥ 50 rows refuses new saves until it drops below 50.

### 2. Init, destroy and the `error` store

- `whenReady()`: `await initPromise`, then throw `initError` if it is set. Every async action and group action awaits it first. `waitForReady()` is `whenReady()`. `markModified` and `clearActive` stay synchronous.
- `destroyed` flag:
  - `setupLiveQueries` checks it after each `await db.live.query(...)`; if it is set, it unsubscribes that query and returns;
  - init doesn't set `ready` when `destroyed`;
  - `destroy()` sets the flag, awaits `initPromise`, then calls every unsubscribe handle that isn't null.
- `error`: a `writable<Error | null>(null)`, exposed read-only. It is set on a failed init to the error, or to `new Error(String(err))` for a non-Error.
- **Existing tests touched:**
  - `view-store.test.ts` "rejects waitForReady and stays not ready when init fails" gains the `error` assertion;
  - `fake-store.ts` adds `error: writable(null)`.

### 3. Atomic writes

- `setDefaultView`: `UPDATE _gridlite_views SET is_default = (id = $2), updated_at = CASE WHEN id = $2 THEN CURRENT_TIMESTAMP ELSE updated_at END WHERE grid_id = $1 AND (is_default OR id = $2) AND EXISTS (SELECT 1 FROM _gridlite_views WHERE grid_id = $1 AND id = $2)`. On 0 rows it throws `View not found in this grid`. The existing test "keeps one default per grid" is unchanged and still passes.
- `reorderGroups`: `UPDATE _gridlite_view_groups g SET sort_order = o.ord - 1, updated_at = CURRENT_TIMESTAMP FROM unnest($2::text[]) WITH ORDINALITY AS o(id, ord) WHERE g.grid_id = $1 AND g.id = o.id`.

### 4. Timestamps and row types

- One SQL fragment per table, used by every query that feeds a mapper:
  - **views:** `saveView`'s read-back, `loadView`, `loadViews`, `loadDefaultView` and the two live queries;
  - **groups:** `createGroup`'s read-back and the live query.
- The fragment is `SELECT *, to_char(last_used, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS last_used_utc, …created_at_utc, …updated_at_utc` (groups: `created_at_utc`, `updated_at_utc`).
- **Mappers:** `toIso(utc, raw)`: use `utc` if present; otherwise a `Date` is rebuilt as `new Date(Date.UTC(d.getFullYear(), …, d.getMilliseconds())).toISOString()`, and a string becomes `new Date(s.replace(" ", "T") + "Z").toISOString()`.
- **Final `ViewRow`:**
  - `id`, `grid_id`: `string`;
  - `group_id`, `description`, `original_query`: `string | null`;
  - `name`, `filter_logic`: `string`;
  - `filters: FilterCondition[]`, `sorting: SortConfig[]`, `grouping: GroupConfig[]`;
  - `column_visibility: Record<string, boolean>`, `column_order: string[]`, `column_widths: Record<string, number>`;
  - `page_size: number | null`, `is_default: boolean`, `usage_count: number`;
  - `last_used`, `created_at`, `updated_at`: `Date`;
  - `last_used_utc?`, `created_at_utc?`, `updated_at_utc?`: `string`.
- **Final `ViewGroupRow`:** `id`, `grid_id`, `name`; `icon: string | null`; `sort_order: number`; `created_at`, `updated_at: Date`; `created_at_utc?`, `updated_at_utc?: string`.
- The mappers keep their `typeof === "string"` JSON branches (cast through `unknown`).
- `ViewGroup.isCollapsed` comment: "Not set by the store; ViewSidebar keeps collapsed state in localStorage."

### 5. Logs

Remove every `console.log` from `view-store.ts` and `migrations.ts`; keep `console.warn` and `console.error`.

### 6. Docs

- **Store API skill:**
  - the Validation Rules list the table in Design 1: what is enforced, where, and the messages;
  - "Name uniqueness: checked atomically per grid by the store; not a DB constraint for views";
  - remove "(DB UNIQUE constraint)" and "Column state cascades automatically";
  - add `error` to the stores (7 become 8) and note that `waitForReady` rejects.
- **View CRUD skill:** remove the cascade line.
- **Recipes skill:** "Direct SQL calls trigger the live queries like any write, but skip the store's validation."
- **CLAUDE.md:** the store list gains `error`, and the Validation Rules say where each rule is enforced.
- **README:** the same validation summary.
- **`docs/architecture-plan.md:77,93`:** mark the cascade as not implemented.
- **CHANGELOG `[Unreleased]`:**
  - Added: the `error` store.
  - Changed:
    - limits and name uniqueness are enforced by the store and the db layer, with these messages;
    - names are trimmed;
    - an empty description is stored as none;
    - `setDefaultView` and `updateView` throw for a view not in the grid;
    - the informational logs are gone;
    - `ViewRow`/`ViewGroupRow` types match runtime.
  - Fixed:
    - timestamps in non-UTC time zones;
    - `destroy()` during init;
    - concurrent `setDefaultView`, `reorderGroups`, saves and `createGroup`.

## Tests (each red before its fix; read why it fails)

| # | File | Case |
|---|---|---|
| T1 | `view-store.test.ts` | `actions.save` refuses an empty name, a 101-char name and a 501-char description, with the exact messages |
| T2 | `view-store.test.ts` | `actions.save` trims the name; `""` description is stored as `undefined` |
| T3 | `views.test.ts` | raw `saveView` refuses a 51st view in a grid, while another grid still saves |
| T4 | `views.test.ts` | raw `saveView` refuses a duplicate name in a grid, while the same name saves in another grid |
| T5 | `views.test.ts` | 2 concurrent saves at 49 views leave exactly 50, and one rejects with the limit message |
| T6 | `views.test.ts` | 2 concurrent saves of the same name leave one, and one rejects with the duplicate message |
| T7 | `views.test.ts` | `updateView` renaming to another view's name is refused; resending its own name passes |
| T8 | `views.test.ts` | `updateView` on an unknown id with a name throws not found; `{}` stays a no-op |
| T9 | `view-store.test.ts` | `rename` and `update` refuse a 101-char name and an empty name |
| T10 | `views.test.ts` | rows already stored: two views with the same name (inserted raw) both take a config-only update |
| T11 | `views.test.ts` | a 120-char name inserted raw loads, and takes a config-only update |
| T12 | `views.test.ts` | a kit-created table (the migrations test's DDL) with kit-written rows: they count toward the limit, the conditional insert works, and `to_char` reads |
| T13 | `groups.test.ts` | 2 concurrent `createGroup` at 19 leave exactly 20, with contiguous `sort_order` |
| T14 | `view-store.test.ts` | `createGroup` and `renameGroup` trim, and refuse a duplicate with `A group named "x" already exists` |
| T15 | `timestamps.test.ts` | with `process.env.TZ = "America/New_York"` set in `beforeAll` (restored in `afterAll`), `lastUsed`, `createdAt` and `updatedAt` from `saveView`, `loadViews` and `createGroup` are ISO strings within 5 s of `Date.now()` |
| T16 | `timestamps.test.ts` | the fallbacks: `rowToView` with a `Date` and no `_utc` gives the UTC wall clock, and with a string `"2026-12-18 10:00:00"` gives `"2026-12-18T10:00:00.000Z"` |
| T17 | `views.test.ts` | `setDefaultView` for another grid's id throws not found and leaves both grids' defaults unchanged |
| T18 | `views.test.ts` | 2 concurrent `setDefaultView` (A, B) leave exactly one default |
| T19 | `groups.test.ts` | 2 concurrent `reorderGroups` with opposite orders end in one of the two orders, never a mix |
| T20 | `view-store.test.ts` | `destroy()` straight after `initViewStore`, then a raw save: `savedViews` doesn't change, and `ready` stays false. An action called before ready waits and succeeds. After a failed init, `actions.save` rejects with the init error and `error` holds it. On success `error` is null |

## Pass rule

1. T1–T20 pass, each seen red before its fix, with the reason it was red checked.
2. `pnpm check`, `pnpm test:run`, `pnpm lint` (≤ 14 warnings), `pnpm package` and `pnpm build` pass.
3. `grep -rn "console.log" src/lib/stores src/lib/db` finds only test files. `grep -rni "cascade" .claude/skills README.md docs` finds no claim that column state cascades. `grep -rn "won't trigger the live query" .claude/skills README.md` finds nothing.
4. The CHANGELOG has the `[Unreleased]` entries; the session doc and the index check are clean.

**The stop (go back to Jason):**
- a fix needs a table shape change or a transaction;
- `unnest WITH ORDINALITY`, `to_char` or the conditional `INSERT … SELECT` misbehaves in PGLite;
- a test shows a stored view that no longer loads;
- before a push.

## Todos (bugfix phases)

1. ⬜ **Reproduce:** write T1–T20 into their files (`view-store.test.ts`, `views.test.ts`, `groups.test.ts`, new `timestamps.test.ts`), run them and record why each is red; then stash every test except the current fix's (the hook runs the whole suite)
2. ⬜ **Fix:** limits, names and errors (Design 1) in `limits.ts`, `views.ts`, `groups.ts` and `view-store.ts`; T1–T14 green
3. ⬜ **Fix:** init, destroy and the `error` store (Design 2) in `view-store.ts`, `types.ts` and `fake-store.ts`; T20 green, with the existing failed-init test extended
4. ⬜ **Fix:** `setDefaultView` and `reorderGroups` as single statements (Design 3) in `views.ts` and `groups.ts`; T17–T19 green, and "keeps one default per grid" still green
5. ⬜ **Fix:** timestamps and row types (Design 4) in `views.ts`, `groups.ts`, `view-store.ts` and `types.ts`; T15–T16 green
6. ⬜ **Fix:** logs (Design 5) in `view-store.ts` and `migrations.ts`; docs (Design 6) in the three skills, CLAUDE.md, README, `docs/architecture-plan.md` and CHANGELOG
7. ⬜ **Verify:** the profile's five checks and the pass-rule greps (env: `test`)
8. ⬜ **Close:** push on Jason's go; #11 stays open until 0.3.0 ships with #6

Commits: one per fix todo (2–5), plus docs (6), each with its tests.

## Agents

| Part | Agent |
|---|---|
| Plan review r1 | `sertantai:plan-reviewer` (Fable), on Jason's direction, 2026-12-18: done, triaged above |
| Long check or test output, if any | `sertantai:summariser` (free) |

## Runs that write (each is Jason's go)

- `git push` to origin `main`
- A progress comment on #11

## Verification

- `pnpm test:run`, with T1–T20, each confirmed red for the stated reason before its fix.
- `pnpm check`, `pnpm lint`, `pnpm package`, `pnpm build`.
- The greps from pass rule 3.

## Time box

About 3–4 hours.
