---
session: Theme tokens
type: feature
status: closed
opened: 2026-12-18
closed: 2026-12-18
outcome: success
summary: >-
  All three components read svelte-gridlite-kit's --gl-* tokens, with the 0.2 colours
  as fallbacks, so one map themes the grid and the views (dark mode). SaveViewModal and
  ViewSelector moved off Tailwind onto scoped CSS, so they keep their layout without the
  app's Tailwind. ViewSidebar's 0.2 variables stay as deprecated aliases in front of the
  tokens. Source scans (T1-T4) pin the rules; the demo has a ?theme=dark toggle.
decisions:
  - what: "ViewSidebar's 0.2 variables stay as aliases in front of --gl-* (removed in 0.4.0)"
    why: "The consuming app's stopgap sets them; it keeps working until it maps --gl-*"
    result: "var(--old, var(--gl-token, <0.2 colour>)), pinned by T4"
  - what: "Inherit only: no palette ships"
    why: "One palette, the kit's; an app maps --gl-* or uses the kit's .gridlite-dark"
    result: "The demo's ?theme=dark carries its own copy, for the check only"
lessons:
  - Vitest runs every test file on disk, not just staged ones; set a red test file aside to commit a green part.
  - Without Node types in the project, read sources in tests with import.meta.glob and ?raw, not node:fs.
version: "0.3"
plan: .claude/plans/2026-12-18-theme-tokens.md   # approved 2026-12-18 (r1)
issue: "#5"
---

# Session: Theme tokens (CLOSED)

## Problem

The three components are light-only. `SaveViewModal` and `ViewSelector` are styled only with Tailwind utilities, so an app can't theme them, and without the app's Tailwind they lose their layout (S1 Finding 10). `ViewSidebar` reads its own variable names, not the kit's. Plan: `.claude/plans/2026-12-18-theme-tokens.md`, approved 2026-12-18.

## Todo

- ✅ Build: the token scan tests (T1–T4), with the red recorded on today's sources. Files: `src/tests/theme.test.ts`. (Committed with todo 4, once all three components pass: the pre-commit hook runs the tests, so red tests can't land.)
- ✅ Build: `SaveViewModal` on scoped CSS and tokens (Design 1–2). Its part of T1/T2 green; the component tests green.
- ✅ Build: `ViewSelector` on scoped CSS and tokens (Design 1, 3), plus the line-242 test selector. Its part of T1/T2 green.
- ✅ Build: `ViewSidebar`'s style block, with every colour on a token behind its alias (Design 1). T2 and T4 green.
- ✅ Build: the demo dark toggle, the docs and the CHANGELOG (Design 4).
- ✅ Verify: the five checks, the pass-rule searches, and the demo in light and `?theme=dark` (Jason's eye, in a browser).
- ✅ Close: the push, and a comment on #5 (the token list, and that the stopgap can go), each on Jason's go. (closed 2026-12-18; the push and the comment await Jason's go)

## Pass rule (fixed)

1. T1–T4 pass, each seen red first or recorded as green by design. All earlier tests pass.
2. `pnpm check`, `pnpm test:run`, `pnpm lint`, `pnpm package` and `pnpm build` pass, with 0 warnings and no unused-selector warnings.
3. `grep -n 'class="' src/lib/components/{SaveViewModal,ViewSelector}.svelte` shows only `svm-`/`vs-` classes (plus state classes). `src/lib/index.ts` is unchanged.
4. The CHANGELOG has the entries; the index check is clean.

**The stop:**
- markup or behaviour changes beyond class names;
- a colour with no kit token without a visible light-mode change;
- a new token needed (the kit's to add);
- before a push or a comment.

## Scope

- **In:** the three components (the sidebar's `<style>` only); `src/tests/theme.test.ts` and one test selector; the demo dark toggle; the components skill, README, CHANGELOG and CLAUDE.md.
- **Out:** a shipped palette, `prefers-color-scheme`, behaviour or markup changes, the store, storages and exports, the kit, publishing.
- **Consumers:**
  - light apps look the same;
  - the two components no longer need the app's Tailwind;
  - the consuming app's stopgap keeps working (deprecated aliases);
  - shared tables: none.

## Decisions (Jason, 2026-12-18)

- The old sidebar variables stay as aliases in front of `--gl-*`. They're deprecated in 0.3.0 and removed in 0.4.0.
- Inherit only: no palette ships. Dark comes from the app's map or the kit's `.gridlite-dark`.

## Dependencies

- ✅ kit#43 (the `--gl-*` names), closed 2026-12-10
- ✅ #12 (the components' markup this restyles)

## Red before the fix (todo 1, 2026-12-18)

On today's sources, 29 of 35 cases fail, each for its stated reason:
- **T1:** `SaveViewModal` and `ViewSelector` fail on their Tailwind classes. `ViewSidebar` is green: it has no utilities, and the regex doesn't match its own names (`group-header`, `view-item`…).
- **T2:** `ViewSidebar` fails on its bare colours (the delete and confirm hovers, the shadows' siblings). `SaveViewModal` and `ViewSelector` are green only because they have no colour literals yet; the case guards their new CSS.
- **T3:** green by design; it guards typos in `--gl-*` names.
- **T3b:** fails, because no component reads `--gl-bg` yet.
- **T4:** all 25 aliases fail, with no `--gl-*` fallback behind them.

## Verify (todo 6), 2026-12-18

- `pnpm check`: 0 errors, 0 warnings.
- `pnpm test:run`: 170 passed (135 before, plus the 35 scan cases).
- `pnpm lint`: clean.
- `pnpm package` and `pnpm build`: pass, with no unused-selector warnings.
- **Searches:**
  - `class="` in `SaveViewModal` and `ViewSelector` shows only `svm-`/`vs-` classes (and the kept `view-selector` root);
  - `src/lib/index.ts` is unchanged since the session opened.
- **Not run:** the look in a browser (`/demo`, `/demo?theme=dark`, either storage). It is left to Jason.

## Parking list

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|

## Outcome

**Success.** Commits, on the opening commit `0bb6dbd`:
- `5e32dc6` SaveViewModal;
- `4b3d6b1` ViewSelector;
- `8b667e3` ViewSidebar, plus the scan tests;
- `7e3b7f8` the docs and the demo toggle.

Nothing is pushed: 21 commits are ahead of origin (#12, #6 and #5).

**The pass rule:**

1. **PASS.** T1–T4 pass. Each was seen red on the 0.2 sources (see "Red before the fix"), except those recorded as green by design: T3, and T2 on the two Tailwind components. All 135 earlier tests pass; one test selector dropped its Tailwind fallback, as planned.
2. **PASS.** All five checks pass, with 0 warnings and no unused-selector warnings.
3. **PASS.** The class search and `index.ts` (Verify).
4. **PASS.** The CHANGELOG entries are in, and the index check is clean.

**The stop:** not reached.
- No markup or behaviour changed beyond class names. One state class, `vs-highlighted`, replaced the ring classes.
- Every colour found a kit token.
- No new token was needed.

**Findings:** none were raised.

**Open:** the look in a browser (Verify) is left to Jason.

**Docs:** the components skill (Theming, the deprecated variables), README, CHANGELOG and CLAUDE.md.
- **The consuming app:** it can replace its sidebar stopgap with one `--gl-*` map, in its own session. The comment on #5 (Jason's go) says so.

**Changelog:** `[Unreleased]` entries under Added, Changed, Deprecated and Fixed (#5). The roadmap row #5 is ✅.

**Next:**
- Jason's go to push `main` (21 commits), and for the comments on #5, #6 and kit#70;
- then the 0.3.0 release: date the CHANGELOG and bump the version; Jason publishes.
