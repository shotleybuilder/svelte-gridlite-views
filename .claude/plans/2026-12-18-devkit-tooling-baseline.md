# S0: Devkit and tooling baseline (svelte-gridlite-views)

## Context

sgv (0.2.1) has to take a large refactor next: #6 (views stored through a `ViewStorage` interface, which blocks compliance's move off PGLite), #5 (`--gl-*` theme tokens), and whatever a full Fable 5.2 review finds (S1), following the path sgk took to 1.0. Today it has nothing to make that safe:
- no tests at all (about 2,800 lines);
- no CI;
- `npm run lint` is broken (no ESLint or Prettier config), and the source mixes tabs and spaces;
- the old session commands and four legacy session docs;
- none of the hub devkit's session process, agents, index or hooks.

S0 puts the fleet process and an sgk-style toolchain in place. **It changes no runtime behaviour and publishes nothing.**

- **Type:** `ops`. Phases: Prepare · Run · Smoke-test · Close.
- **Title:** Devkit and tooling baseline.
- **Aim:** sgv runs the devkit session process and has a green check, test, lint and package pipeline in hooks and CI. S1 and the releases build on that.
- **Version:** creates the first roadmap, `.claude/versions/v0.3.md` (`status: active`). Its Must rows are #6, then the S1 review, then this session (S0). Its Should row is #5. Under "Not this version": R1, the kit-1.0 `grid_id` patch (it may ship as 0.2.2). S1 reshapes the roadmap. The doc's frontmatter is `version: "0.3"`.

## Scope

**In** (all in the sgv repo):

1. **Devkit plugin.**
   - `claude plugin marketplace add ~/Desktop/sertantai-hub/devkit --scope project`
   - `claude plugin install sertantai@sertantai-devkit --scope project`
   - These write `.claude/settings.json`.
   - Then add `.claude/session-profile.md` (sections Sessions, Scope, Agents, Stack, Secrets, Agent limits, Checks, Docs, Extras; Deploy is replaced by a Publish note: npm, Jason's go).
   - Delete `.claude/commands/session-start.md` and `session-end.md`. Keep `create-github-issue.md`.
2. **Session index.**
   - Copy `devkit/sessions/session_index.py` verbatim to `scripts/maintenance/session_index.py`.
   - Add `scripts/maintenance/session-index.conf` with `format_start=2026-12-18`, so the four March docs count as legacy.
   - Add `.claude/sessions/README.md`, adapted from the hub's: the types, the skeleton, and Verify = `test` or `dev` (the demo).
   - Add `sessions.db` to `.gitignore`.
3. **Git hooks.**
   - Copy `devkit/githooks/sertantai-light.sh` verbatim to `.githooks/sertantai-light.sh`.
   - Add `.githooks/pre-commit`: the light check first. Then, unless every staged file is a doc (`docs-only`), run `pnpm check` and `pnpm test:run`.
   - Add `.githooks/commit-msg` and `.githooks/pre-push` (light checks; pre-push also runs lint and package).
   - Add `.githooks/setup.sh` and run `git config core.hooksPath .githooks`.
4. **Toolchain, mirroring sgk.**
   - `packageManager: pnpm@12.28.0` and `pnpm-workspace.yaml` (`allowBuilds`). Replace `package-lock.json` with `pnpm-lock.yaml`.
   - Dev dependencies at sgk core's majors: vite 6, vite-plugin-svelte 5, vitest 3, `@testing-library/svelte`, jsdom, and `@electric-sql/pglite` ^0.5 as a dev dependency (what sgk's adapter uses).
   - **Peer ranges stay as they are**: changing them is R1.
   - Scripts: `test:run`, `lint`, `format`, `format:check`.
5. **Lint.**
   - Add `.prettierrc.json` and `.prettierignore` (copied from sgk) and an `eslint.config.js` (flat config, from sgk core).
   - Make one format-only commit, and list it in `.git-blame-ignore-revs`.
6. **Test baseline.**
   - Split Vitest into a `unit` project (Node, in-memory PGLite) and a `component` project (jsdom), as sgk's `vitest.workspace.ts` does.
   - Characterisation tests of today's behaviour:
     - `runViewMigrations` (idempotent; works with and without sgk's tables already present);
     - views CRUD and defaults (`db/views.ts`);
     - groups CRUD, reorder and move (`db/groups.ts`);
     - `initViewStore`;
     - one mount test each for `ViewSelector`, `ViewSidebar` and `SaveViewModal`.
7. **CI.** `.github/workflows/ci.yml` from sgk's: pnpm action, Node 24, then install `--frozen-lockfile`, check, test:run, lint, package, build.
8. **Docs.** CLAUDE.md (pnpm commands, tests, hooks, session process); `CHANGELOG.md` gets `## [Unreleased]` if it's missing.

**Out:**
- Any change to `src/lib` behaviour, peer ranges or published output. The `grid_id` scoping bug and other defects found while writing tests are logged under Findings for S1/R1, and not fixed here.
- #5, #6, #2.
- The hub repo: adding sgv to `fleet.conf` is a hub-session change, so it's proposed, not done.
- sgk adopting the devkit (its own session).

**Cross-repo:** none. The plugin and the copies read from the hub, and nothing is written to it.

## Todos

1. ⬜ Prepare: session doc and v0.3 roadmap; install the devkit plugin and add the session profile; delete the old session commands
2. ⬜ Prepare: session index copy and conf, sessions README, `.gitignore`
3. ⬜ Run: pnpm pin, dev dependency upgrades, lockfile swap; `pnpm check` and `pnpm package` green
4. ⬜ Run: Prettier and ESLint configs; format-only commit plus `.git-blame-ignore-revs`
5. ⬜ Run: Vitest projects; characterisation tests for migrations, views, groups and the store; component mount tests
6. ⬜ Run: `.githooks` (light copy, pre-commit, commit-msg, pre-push, setup) and `ci.yml`
7. ⬜ Smoke-test: the full pipeline locally, one commit through the hooks, the demo starts
8. ⬜ Close: CLAUDE.md, CHANGELOG, roadmap row ✅, `/sertantai:session-close`

## Pass rule

1. `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test:run`, `pnpm lint` and `pnpm package` (publint) all exit 0.
2. Tests cover migrations, views CRUD, groups CRUD and the store against in-memory PGLite, and mount all three components.
3. `git diff` from the start of the session over `src/lib/` holds formatting only (checked with `git diff -w` and the blame-ignore commit). The packaged `dist/` exports are the same as 0.2.1's.
4. `scripts/maintenance/session_index.py --check` is clean, and `session_index.py` and `sertantai-light.sh` are byte for byte the same as the hub masters (`cmp`).
5. `git config core.hooksPath` is `.githooks`, and the session's commits went through the hooks (no `--no-verify`).
6. `pnpm dev` serves the demo page.

**The stop** (go back to Jason before carrying on):
- a dependency upgrade needs a change to `src/lib` beyond types or formatting;
- a test shows a bug that blocks the baseline;
- the plugin install or the profile conflicts with the devkit README;
- a step would need to write to the hub.

## Agents

- `sertantai:summariser` (Haiku): optional, for the close summary.
- No Fable review or debugger agents: the review is S1.

## Runs that write (each needs Jason's go; approving this plan doesn't give it)

- `git push` to `origin/main`. This also triggers the first CI run, which is needed to confirm CI is green.
- Nothing is published to npm, no GitHub issue is opened or closed, and nothing is written to the hub.

(Local commits, `pnpm install` and the project-scope plugin install are part of the approved plan.)

## Verification

- Pass rules 1–6, run locally in order.
- Then, after Jason's push go, the CI run on `main` is green (`gh run watch`).

**Time box:** one sitting, about 2–3 hours of work.
