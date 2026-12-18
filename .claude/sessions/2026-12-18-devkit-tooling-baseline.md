---
session: Devkit and tooling baseline
type: ops
status: active
opened: 2026-12-18
version: "0.3"
plan: ~/.claude/plans/starry-hugging-lerdorf-of-c2299c61-bd27-418b-b692-a83212174ac7.md   # approved 2026-12-18
---

# Session: Devkit and tooling baseline (ACTIVE)

## Problem

sgv 0.2.1 has no tests, no CI, a broken lint script and none of the fleet's session process, and it is about to take the #6 storage refactor and a full review (S1), as svelte-gridlite-kit did on its way to 1.0. This session puts the devkit process and an sgk-style toolchain in place, with no change to runtime behaviour.
Plan: `~/.claude/plans/starry-hugging-lerdorf-of-c2299c61-bd27-418b-b692-a83212174ac7.md`, approved 2026-12-18 (copy: `.claude/plans/2026-12-18-devkit-tooling-baseline.md`). Start commit: `ef97ba3`.

## Todo

- ✅ Prepare: session doc and v0.3 roadmap; install the devkit plugin and add the session profile; delete the old session commands
- ✅ Prepare: session index copy and conf, sessions README, `.gitignore`
- ✅ Run: pnpm pin, dev dependency upgrades, lockfile swap; `pnpm check` and `pnpm package` green
- ⬜ Run: Prettier and ESLint configs; format-only commit plus `.git-blame-ignore-revs`
- ✅ Run: Vitest projects; characterisation tests for migrations, views, groups and the store; component mount tests
- ✅ Run: `.githooks` (light copy, pre-commit, commit-msg, pre-push, setup) and `ci.yml`
- ⬜ Smoke-test: the full pipeline locally, one commit through the hooks, the demo starts
- ⬜ Close: CLAUDE.md, CHANGELOG, roadmap row ✅, `/sertantai:session-close`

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

- Add sgv (and sgk) to the hub's `fleet.conf` with the app-only columns off (`deploy=none errors=none design=none audit/jobs` off, `e2e=none`), so `drift.sh` watches the copies: a hub session.
- sgk adopts the devkit plugin and session index: an sgk session.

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
