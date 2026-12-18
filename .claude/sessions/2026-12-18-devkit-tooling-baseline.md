---
session: Devkit and tooling baseline
type: ops
status: closed
opened: 2026-12-18
version: "0.3"
closed: 2026-12-18
plan: .claude/plans/2026-12-18-devkit-tooling-baseline.md
outcome: success
summary: >
  sgv adopted the sertantai devkit (session plugin, profile, session index, light hooks, roadmap) and an
  sgk-style toolchain: pnpm 12.28.0, Vite 6, Vitest 3, Prettier, ESLint, 25 tests and CI. No change to
  src/lib beyond one format-only commit. Writing the tests found two Major bugs with svelte-gridlite-kit's
  shared table, pinned by it.fails and parked for the R1 patch.
decisions:
  - what: eslint-plugin-svelte 3 instead of sgk's 2
    why: v2's parser fails on ViewSelector's reactive store destructuring
    result: lint parses every file; baseline debt kept as warnings for S1
  - what: known bugs pinned with it.fails, not fixed
    why: S0 changes no behaviour; fixes belong in a release (R1)
    result: the tests turn red when R1 fixes them
lessons:
  - Writing characterisation tests against the real shared-table shape found two bugs no one had hit; test against the neighbour package's schema, not only your own.
  - With a window stubbed in Node, PGLite takes its browser path and fails; create the db before stubbing.
artifacts:
  - .claude/settings.json
  - .claude/session-profile.md
  - .claude/versions/v0.3.md
  - .githooks/
  - .github/workflows/ci.yml
  - scripts/maintenance/session_index.py
  - src/tests/
  - src/lib/**/*.test.ts
enables:
  - 2026-12-18-full-code-review
  - 2026-12-18-kit-compat-patch
---

# Session: Devkit and tooling baseline (CLOSED)

## Problem

sgv 0.2.1 has no tests, no CI, a broken lint script and none of the fleet's session process, and it is about to take the #6 storage refactor and a full review (S1), as svelte-gridlite-kit did on its way to 1.0. This session puts the devkit process and an sgk-style toolchain in place, with no change to runtime behaviour.
Plan: `~/.claude/plans/starry-hugging-lerdorf-of-c2299c61-bd27-418b-b692-a83212174ac7.md`, approved 2026-12-18 (copy: `.claude/plans/2026-12-18-devkit-tooling-baseline.md`). Start commit: `ef97ba3`.

## Todo

- ✅ Prepare: session doc and v0.3 roadmap; install the devkit plugin and add the session profile; delete the old session commands
- ✅ Prepare: session index copy and conf, sessions README, `.gitignore`
- ✅ Run: pnpm pin, dev dependency upgrades, lockfile swap; `pnpm check` and `pnpm package` green
- ✅ Run: Prettier and ESLint configs; format-only commit plus `.git-blame-ignore-revs`
- ✅ Run: Vitest projects; characterisation tests for migrations, views, groups and the store; component mount tests
- ✅ Run: `.githooks` (light copy, pre-commit, commit-msg, pre-push, setup) and `ci.yml`
- ✅ Smoke-test: the full pipeline locally, one commit through the hooks, the demo starts
- ✅ Close: CLAUDE.md, CHANGELOG, roadmap row ✅, `/sertantai:session-close`

## Pass rule (fixed)

1. `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test:run`, `pnpm lint` and `pnpm package` (publint) all exit 0.
2. Tests cover migrations, views CRUD, groups CRUD and the store against in-memory PGLite, and mount all three components.
3. `git diff ef97ba3` over `src/lib/` holds formatting only (`git diff -w` and the blame-ignore commit). The packaged `dist/` exports are the same as 0.2.1's.
4. `scripts/maintenance/session_index.py --check` is clean, and `session_index.py` and `sertantai-light.sh` are byte for byte the hub masters (`cmp`).
5. `git config core.hooksPath` is `.githooks`, and the session's commits went through the hooks (no `--no-verify`).
6. `pnpm dev` serves the demo page.

**The stop:** a dependency upgrade needs a change to `src/lib` beyond types or formatting; a test shows a bug that blocks the baseline; the plugin install or profile conflicts with the devkit README; a step would need to write to the hub.

## Scope

- **In:** the devkit plugin and profile, session index, git hooks, pnpm and dev dependencies, Prettier/ESLint, Vitest and tests, CI, CLAUDE.md.
- **Out:** `src/lib` behaviour, peer ranges, published output; #2, #5, #6; the hub (`fleet.conf`); sgk adopting the devkit.
- **Consumers:** none (no release).

## Dependencies

- ✅ Hub devkit masters (`devkit/sessions/session_index.py`, `devkit/githooks/sertantai-light.sh`, plugin `sertantai`)
- ✅ sgk's toolchain as the reference (pnpm 12.28.0, Vitest workspace, `ci.yml`)

## Parking list

- Add sgv (and sgk) to the hub's `fleet.conf` with the app-only columns off, so `drift.sh` watches the copies. → Handed to Jason for a hub session (S0 writes nothing to the hub).
- sgk adopts the devkit plugin and session index. → Handed to Jason for an sgk session.

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|
| 1 | Major | `src/lib/db/views.ts`, `groups.ts` | Updates and deletes match `WHERE id = $1` with no `grid_id`; since kit migration 4 (`PRIMARY KEY (grid_id, id)`) a view id is unique only per grid, so they can hit another grid's view | Parked | R1 (0.2.2); pinned by `it.fails` in `views.test.ts` |
| 2 | Major | `src/lib/db/migrations.ts` | `runViewMigrations` creates `idx_gridlite_views_last_used` before the ADD COLUMN loop adds `last_used`, so on a `_gridlite_views` that svelte-gridlite-kit created first it throws; `initViewStore` catches it, sets `ready` and never starts its live queries (silently empty stores) | Parked | R1 (0.2.2); pinned by `it.fails` in `migrations.test.ts` |
| 3 | Nit | components, demo | Baseline lint debt kept as warnings: missing `{#each}` keys (7), unused vars (`confirmDeleteId`, `Writable`, `initPromise`, `PGliteWithLive`), demo `href` without `resolve()`, one `any`; svelte-check a11y warnings (10: dialog tabindex, click without key handler, autofocus ×6, self-closing `<textarea />`) | Parked | S1 review |
| 5 | Major | `ViewSelector.svelte`, `SaveViewModal.svelte` | Markup styled with Tailwind utility classes (`w-80 bg-white border-gray-200 …`), which a consumer without Tailwind scanning the package doesn't get; the components also carry scoped `<style>`. Overlaps #5 (theme tokens) | Parked | S1 review, with #5 |
| 4 | Nit | `CLAUDE.md` | The "Save Current Config" example calls `actions.save('My View', config, 'desc')`; the API is `save({ name, config, description })` | Take | this session's CLAUDE.md update |

## Run notes

- **eslint-plugin-svelte 3, not 2 as in sgk:** v2's parser fails on `ViewSelector.svelte` (`$: ({ … } = viewStore)` reactive destructuring with store auto-subscriptions); v3 parses it. Config names `recommended` / `prettier` instead of `flat/…`.
- **Node 26's own `localStorage`** (experimental, needs `--localstorage-file`) shadows jsdom's in the component project; `ViewSidebar`'s sidebar-state persistence isn't exercised yet.
- **Tests:** 25 (unit 20: migrations 3, views 8, groups 4, store 5; component 5), two of them `it.fails` pinning Findings 1 and 2.

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|

## Outcome

**Success.** Commits: `5f6529a` (devkit, toolchain, tests, hooks, CI), `6d28d47` (Prettier, format only; in `.git-blame-ignore-revs`), and this close.

Pass rule:
1. PASS: `pnpm install --frozen-lockfile`, `check` (0 errors, 10 a11y warnings: Finding 3), `test:run` (25/25), `lint` (0 errors, 16 warnings: Finding 3), `package` (publint "All good").
2. PASS: migrations 3, views 8, groups 4, store 5 against in-memory PGLite; ViewSelector, ViewSidebar, SaveViewModal mounted (5).
3. PASS: `src/lib` sources changed only in `6d28d47` (format); the packaged file list and every `.d.ts` (normalised) are identical before and after; test files are excluded from the tarball by `files`.
4. PASS: `session_index.py --check` clean; both copies `cmp`-identical to the hub masters.
5. PASS: `core.hooksPath` = `.githooks`; both commits ran pre-commit (light, check, 25 tests) and commit-msg.
6. PASS: `pnpm dev` serves `/demo` (HTTP 200). Not exercised in a browser.

CI: green on GitHub after the push (run 50263012753, 47 s; the 16 lint warnings show as annotations).

Docs: CLAUDE.md (pnpm commands, Testing, Git hooks, Sessions and roadmap, peer-range note, the `save()` example: Finding 4); new `.claude/sessions/README.md`, `.claude/session-profile.md`.

Changelog: none — dev tooling, tests and formatting only; no consumer sees a difference. `## [Unreleased]` added (empty) for the fleet's roadmap check.

Findings: 1 and 2 (Major) parked to `2026-12-18-kit-compat-patch`, 3 and 5 parked to `2026-12-18-full-code-review`, 4 fixed in CLAUDE.md.
