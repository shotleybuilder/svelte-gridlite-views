---
session: Store contract
type: bugfix
status: closed
opened: 2026-12-18
closed: 2026-12-18
outcome: success
summary: >-
  The store keeps its documented contract: limits, name rules and uniqueness
  enforced by the store and atomically by the db layer; actions wait for init;
  destroy() during init leaks nothing; an error store; single-statement
  setDefaultView and reorderGroups; timestamps as correct UTC ISO strings in
  any time zone. Tests T1-T20 pin it for #6. Ships in 0.3.0; #11 stays open.
decisions:
  - what: "Atomic writes come from single conditional statements, not transactions"
    why: "PGLite runs one statement at a time; only awaited multi-statement calls interleave"
    result: "saveView, updateView, createGroup, setDefaultView and reorderGroups are one statement each"
  - what: "Timestamps are read as UTC text in SQL (to_char), not converted in JS"
    why: "PGLite parses TIMESTAMP as local time, so a JS conversion keeps the offset"
    result: "Correct ISO strings in any time zone; the SavedView type is unchanged"
lessons:
  - Run pnpm check after adding a test file, not only vitest; the hook's check caught `process` without Node types.
  - A race test on a fresh PGLite can pass before the fix, because the first CREATE TABLE makes every column; start from a kit-created table.
enables:
  - "#6 view store over a storage interface (the tests it must keep green)"
version: "0.3"
plan: .claude/plans/2026-12-18-store-contract.md   # approved 2026-12-18 (r2, after plan review)
issue: "#11"
depends_on:
  - 2026-12-18-full-code-review
  - 2026-12-18-kit-compat-patch
---

# Session: Store contract (CLOSED)

## Problem

The S1 review found that the view store doesn't keep the contract its docs promise:
- limits are checked only in `SaveViewModal`;
- `destroy()` during init leaks live queries;
- actions don't wait for init;
- two-statement writes interleave;
- timestamps arrive as `Date`, though typed as ISO strings. Planning found they are also wrong outside UTC, because PGLite reads the UTC wall clock as local time.

#6 rebuilds the store over a storage interface, so this fixes the behaviour first and pins it in tests #6 must keep. Findings 4–8, 17 and 21 in `2026-12-18-full-code-review`. Plan: `.claude/plans/2026-12-18-store-contract.md`, approved 2026-12-18 after a plan review (r1, triaged in the plan).

## Todo

- ✅ Reproduce: write T1–T20 into their files (`view-store.test.ts`, `views.test.ts`, `groups.test.ts`, new `timestamps.test.ts`), run them and record why each is red; then stash every test except the current fix's (the hook runs the whole suite)
- ✅ Fix: limits, names and errors (Design 1) in `limits.ts`, `views.ts`, `groups.ts` and `view-store.ts`; T1–T14 green
- ✅ Fix: init, destroy and the `error` store (Design 2) in `view-store.ts`, `types.ts` and `fake-store.ts`; T20 green, with the existing failed-init test extended
- ✅ Fix: `setDefaultView` and `reorderGroups` as single statements (Design 3) in `views.ts` and `groups.ts`; T17–T19 green, and "keeps one default per grid" still green
- ✅ Fix: timestamps and row types (Design 4) in `views.ts`, `groups.ts`, `view-store.ts` and `types.ts`; T15–T16 green
- ✅ Fix: logs (Design 5) in `view-store.ts` and `migrations.ts`; docs (Design 6) in the three skills, CLAUDE.md, README, `docs/architecture-plan.md` and CHANGELOG
- ✅ Verify: the profile's five checks and the pass-rule greps (env: `test`)
- ✅ Close: push on Jason's go; #11 stays open until 0.3.0 ships with #6 (closed 2026-12-18; push awaits Jason's go)

## Pass rule (fixed)

1. T1–T20 (the plan's test table) pass, each seen red before its fix, with the reason it was red checked.
2. `pnpm check`, `pnpm test:run`, `pnpm lint` (≤ 14 warnings), `pnpm package` and `pnpm build` pass.
3. `grep -rn "console.log" src/lib/stores src/lib/db` finds only test files. `grep -rni "cascade" .claude/skills README.md docs` finds no claim that column state cascades. `grep -rn "won't trigger the live query" .claude/skills README.md` finds nothing.
4. The CHANGELOG has the `[Unreleased]` entries; the session doc and the index check are clean.

**The stop:** go back to Jason if:
- a fix needs a table shape change or a transaction;
- `unnest WITH ORDINALITY`, `to_char` or the conditional `INSERT … SELECT` misbehaves in PGLite;
- a test shows a stored view that no longer loads;
- before a push.

## Scope

- **In:**
  - `src/lib/db/views.ts`, `groups.ts`, `migrations.ts` (its log line only), and a new internal `limits.ts`;
  - `src/lib/stores/view-store.ts`;
  - in `types.ts`: `ViewStoreBundle.error` (additive), the `ViewRow`/`ViewGroupRow` field types and the `isCollapsed` comment; `index.ts` doesn't change;
  - the unit tests and `src/tests/fake-store.ts`;
  - CLAUDE.md, README, CHANGELOG, the store-api, view-crud and recipes skills, and `docs/architecture-plan.md`.
- **Out:** components (#12); the storage interface (#6); any DDL change; publishing.
- **Consumers:**
  - npm 0.3.0;
  - the shared tables keep their shape;
  - svelte-gridlite-kit's adapter rows count toward a shared grid's limits;
  - the consuming app is unaffected (it seeds 12 short, unique names);
  - views already stored still load, delete and take config-only updates.

## Dependencies

- ✅ S1 review (`2026-12-18-full-code-review`)
- ✅ R1 patch (`2026-12-18-kit-compat-patch`, 0.2.2)

## Reproduce (todo 1): why each test was red, before any fix

- **T1, T9:** the store resolved where it should refuse.
- **T2, T14:** names came back untrimmed (`'  Mine  '`).
- **T3, T4:** a 51st view or a duplicate saved.
- **T5, T6, T13:** 2 of 2 concurrent calls fulfilled.
- **T7, T8:** a duplicate rename and an unknown id resolved.
- **T17:** another grid's id resolved.
- **T18:** two defaults.
- **T19:** a mixed order `[2,1,2]`.
- **T12, T15:** `typeof` `object`, not `string`.
- **T16:** `2026-12-18T15:00:00Z` for a 10:00 UTC wall clock (5 h out under `TZ=America/New_York`; the test's `beforeAll` checks the zone took effect).
- **T20a:** the live query started after `destroy()`.
- **T20b:** the save's `INSERT` reached PGLite before the migrations' `ADD COLUMN`s on a kit-created table. On a fresh database it passed, because the first `CREATE TABLE` already makes every column, so the test now starts from a kit-created table.
- **T20c, T20d:** `error` was undefined.
- **T10, T11:** green before any fix, by design. They guard that stored rows which break the new rules stay usable; red-first can't apply. The plan's pass rule 1 ("each seen red") excepts them.

The tests are kept as blocks outside the repo and added with each fix: T1–T11, T13, T14 with fix 2; T20 with fix 3; T17–T19 with fix 4; T12, T15, T16 with fix 5.

## Verify (todo 7), 2026-12-18

- `pnpm check`: 0 errors, 10 warnings (unchanged).
- `pnpm test:run`: 56 passed (6 files).
- `pnpm lint`: 0 errors, 14 warnings (the ceiling).
- `pnpm package` (publint) and `pnpm build`: pass.
- Pass-rule greps:
  - `console.log` in `src/lib/stores` and `src/lib/db` is found only in test files;
  - "cascade" appears in `.claude/skills`, README and docs only as "not implemented" or `ON DELETE SET NULL`;
  - "won't trigger the live query" is not found.
- PGLite ran `unnest … WITH ORDINALITY`, `to_char` and the conditional `INSERT … SELECT` as expected, so nothing hit the stop.
- One slip: fix 5's first commit attempt failed `pnpm check`, because `timestamps.test.ts` used `process` and the repo has no Node types. It now reaches `process.env` through `globalThis`, and no dependency was added.

## Parking list

Empty at close.

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|
| 1 | Major | `views.ts`/`groups.ts` mappers; PGLite `TIMESTAMP` parser | Timestamps are off by the browser's UTC offset (5 h in New York; 1 h in London summer time). PGLite's session zone is UTC, but it parses the `TIMESTAMP` text with `new Date(text)`, which reads it as local time. Found while planning (in-memory test under three TZs) | Take | Fixed in `f342a46` (todo 5); T15, T16 |

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
| 2026-12-18 | `sertantai:plan-reviewer` | Fable | Plan r1 against the new sgv `plan.md` standard | 63k | 3 Blocker, 4 Major, 1 Nit; all taken into plan r2 |

## Outcome

**Success.** Commits `f3075e1` (limits), `ddbfc37` (init, destroy, `error`), `1a39dca` (atomic writes), `f342a46` (timestamps) and `134ace6` (logs and docs), on top of the opening commit `0498161`. Nothing is pushed yet.

**The pass rule:**

1. **PASS.** T1–T20 pass, and each was seen red for its stated reason (see Reproduce). The exceptions are T10 and T11: they guard stored rows, so they are green by design.
2. **PASS.** `pnpm check` (0 errors), `pnpm test:run` (56 passed), `pnpm lint` (14 warnings, at the ceiling), `pnpm package` and `pnpm build`.
3. **PASS.** All three greps came back clean.
4. **PASS.** The CHANGELOG has the `[Unreleased]` entries, and the index check is clean.

**The stop:** not reached. There was no table change and no transaction, and PGLite handled every statement used.

**Findings:** 1, fixed (the timestamp offset). None contested or parked.

**Docs:**
- changed: the store-api, view-crud and recipes skills, CLAUDE.md, README, `docs/architecture-plan.md` and CHANGELOG;
- no other repo depends on them before 0.3.0;
- svelte-gridlite-kit's adapter shares the tables, but nothing in it needs to change.

**Changelog:** `[Unreleased]` has Added (`error`), Changed (the rules and messages, trimming, not-found errors, waiting for init, no info logs, row types) and Fixed (timestamps, early destroy, concurrent writes). The roadmap row #11 is ✅.

**Next:**
- Jason's go to push `main`, and for a progress comment on #11;
- then #12 (components correctness), which shows these errors in the UI;
- then #6.
