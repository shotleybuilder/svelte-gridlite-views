---
session: Theme tokens
type: feature
status: active
opened: 2026-12-18
version: "0.3"
plan: .claude/plans/2026-12-18-theme-tokens.md   # approved 2026-12-18 (r1)
issue: "#5"
---

# Session: Theme tokens (ACTIVE)

## Problem

The three components are light-only. `SaveViewModal` and `ViewSelector` are styled only with Tailwind utilities, so an app can't theme them, and without the app's Tailwind they lose their layout (S1 Finding 10). `ViewSidebar` reads its own variable names, not the kit's. Plan: `.claude/plans/2026-12-18-theme-tokens.md`, approved 2026-12-18.

## Todo

- ✅ Build: the token scan tests (T1–T4), with the red recorded on today's sources. Files: `src/tests/theme.test.ts`. (Committed with todo 4, once all three components pass: the pre-commit hook runs the tests, so red tests can't land.)
- ✅ Build: `SaveViewModal` on scoped CSS and tokens (Design 1–2). Its part of T1/T2 green; the component tests green.
- ✅ Build: `ViewSelector` on scoped CSS and tokens (Design 1, 3), plus the line-242 test selector. Its part of T1/T2 green.
- ✅ Build: `ViewSidebar`'s style block, with every colour on a token behind its alias (Design 1). T2 and T4 green.
- ⬜ Build: the demo dark toggle, the docs and the CHANGELOG (Design 4).
- ⬜ Verify: the five checks, the pass-rule searches, and the demo in light and `?theme=dark` (Jason's eye, in a browser).
- ⬜ Close: the push, and a comment on #5 (the token list, and that the stopgap can go), each on Jason's go.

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

## Parking list

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
