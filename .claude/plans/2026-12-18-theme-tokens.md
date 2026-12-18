# Plan: Theme tokens (#5), r1

## Context

In 0.2.x the three components are light-only, so on a dark app the views UI is a light island. The consuming app saw this on its Browse and Glossary pages.
- `ViewSidebar` reads about 27 sidebar-specific custom properties (`--sidebar-bg`, `--text-primary`…), each with a light fallback. The consuming app's stopgap sets them today. A few colours stay fixed (the delete and confirm hovers, the error colours and others).
- `SaveViewModal` (35 class attributes) and `ViewSelector` (45) are styled only with Tailwind palette and layout utilities. An app can't theme them. In an app that doesn't run Tailwind over the package, they also lose their layout: the dropdown has no position, the modal no overlay (S1 Finding 10). `bg-opacity-*` no longer exists in Tailwind v4.

svelte-gridlite-kit closed kit#43 with a shared token set: `--gl-*`, light values as `var()` fallbacks, and opt-in dark palettes on `.gridlite-dark` / `data-gridlite-theme="dark"`, all in `~/svelte-gridlite-kit/packages/core/src/lib/styles/gridlite.css:16-72`. #5 puts the views components on the same names, so one map themes the grid and the views.

**Jason's decisions (2026-12-18):**
- **The old sidebar variables stay as aliases:** `var(--sidebar-bg, var(--gl-bg, <today's colour>))`. They're deprecated in 0.3.0 and removed in 0.4.0. The consuming app's stopgap keeps working until it maps `--gl-*`.
- **Inherit only:** the package ships no palette. Dark comes from the app's `--gl-*` map, or from the kit's `.gridlite-dark` on an ancestor. There's one palette, the kit's.

## Session

- **Type and title:** `feature`, "Theme tokens"
- **Aim:** Style all three components with scoped CSS that reads the kit's `--gl-*` tokens, so one map themes the grid and the views, and nothing depends on the app's Tailwind.
- **Version:** `"0.3"`, the Should row "#5 Dark mode: `--gl-*` theme tokens, **0.3.0**".

## Scope

**In:**
- **Components:** `src/lib/components/SaveViewModal.svelte`, `ViewSelector.svelte` and `ViewSidebar.svelte` (its `<style>` block only).
- **Tests:**
  - a new `src/tests/theme.test.ts`, a source scan;
  - `src/tests/components.svelte.test.ts`, where one selector (`.ring-2.ring-indigo-400`, line 242) changes.
- **Demo:** `src/routes/demo/+page.svelte` gets a dark toggle (`?theme=dark`). It is a wrapper class with a dark `--gl-*` map in the demo's own CSS, a copy of the kit's dark values, used for the check only.
- **Docs:**
  - the components skill: a Theming section listing the tokens each component reads, plus the deprecated aliases;
  - README (a Theming paragraph), CHANGELOG and CLAUDE.md (one line).

**Out:**
- A palette shipped in the package; `prefers-color-scheme`.
- Any change to markup structure, behaviour, events or a11y, beyond class names.
- The store, the storages, the db modules and the exports. A CSS custom property is no export.
- The kit (read only).
- Publishing.

**Consumers:**
- **npm 0.3.0:** additive for theming.
- **Light apps:** the fallbacks are today's colours, so a light app with no tokens set looks the same.
- **Apps relying on their own Tailwind:** `SaveViewModal` and `ViewSelector` now style themselves, and stop relying on it.
- **The consuming app:** its stopgap keeps working. It can replace it with one `--gl-*` map in its own session.
- **Shared tables:** none.

## Design

### 1. Token mapping (one table, used by all three components)

Every colour is `var(--gl-<token>, <today's colour>)`. In `ViewSidebar` it is `var(--<old>, var(--gl-<token>, <today's colour>))`.

| Use | Token |
|---|---|
| Panel and dropdown background | `--gl-bg` |
| Subtle areas (summary box, header strip, hover row) | `--gl-bg-subtle` / `--gl-bg-muted` |
| Text, secondary text, muted text, faint text | `--gl-text` / `--gl-text-secondary` / `--gl-text-muted` / `--gl-text-subtle` |
| Borders, input borders | `--gl-border` / `--gl-border-strong` |
| Primary button, focus, the selected row | `--gl-accent`, `--gl-accent-hover`, `--gl-on-accent`, `--gl-focus-ring`, `--gl-accent-soft`, `--gl-accent-border` |
| Delete, errors, the required mark | `--gl-danger`, `--gl-danger-soft`, `--gl-danger-border` |
| Confirm, the summary ticks | `--gl-success`, `--gl-success-soft` |
| Pin, modified marker | `--gl-warning`, `--gl-warning-soft` |
| Drop target | `--gl-accent-soft`, `--gl-accent-border` |
| Badge | `--gl-bg-muted`, `--gl-text-muted` |
| Scrollbar | `--gl-border-strong`, `--gl-text-subtle` |

**Fixed, with no token in the kit:** the modal scrim `rgb(0 0 0 / 0.5)` and the drop shadows (`rgb(0 0 0 / …)`), which work on both themes. The scan's allow-list names exactly these.

**Sidebar aliases:** each of the 27 old names keeps its place, now in front of the `--gl-*` token. The colours fixed today (the delete and confirm hovers, and the `.sidebar-error` colours via `--error-*`) move onto tokens too. `--sidebar-font` isn't a colour and stays as it is.

### 2. `SaveViewModal`: Tailwind out, scoped CSS in

- **Classes:** every utility class becomes a semantic class, styled in a new `<style>` block: `.svm-backdrop`, `.svm-panel`, `.svm-header`, `.svm-title`, `.svm-body`, `.svm-field`, `.svm-label`, `.svm-input`, `.svm-hint`, `.svm-summary`, `.svm-error`, `.svm-footer`, `.svm-btn` / `.svm-btn-primary`, `.svm-tip`, `kbd`, `.svm-spin`.
- **Layout:** the backdrop is `position: fixed; inset: 0; z-index: 50`, a flex centre, and the scrim. The panel is `max-width: 28rem`. The spinner uses `@keyframes` in the same block.
- **Visuals:** the same look as today (Tailwind's colours as fallbacks).

### 3. `ViewSelector`: Tailwind out, scoped CSS in

- **Classes:** the same treatment, as `.vs-*`. Layout too:
  - the dropdown is `position: absolute`, with a z-index, width and max-height scroll;
  - row actions hide by default and show on `:hover` and `:focus-within` (the `group-focus-within:flex` from #12).
- **Highlight:** the highlighted row is styled on `[aria-current="true"]`, not a ring class. Test line 242 drops its `.ring-2.ring-indigo-400` fallback.
- **The existing `.rotate-180`** moves into the new block.

### 4. Docs

- **Components skill, a Theming section:**
  - the token table;
  - a map example (`:root { --gl-bg: var(--app-surface); … }`);
  - the kit's `.gridlite-dark` works when the kit's CSS is loaded;
  - the deprecated sidebar names with their `--gl-*` equivalents;
  - the components no longer need the app's Tailwind.
- **README:** a short Theming paragraph pointing there.
- **CHANGELOG `[Unreleased]`:**
  - Added: the `--gl-*` tokens on all three components.
  - Changed: `SaveViewModal` and `ViewSelector` style themselves (no Tailwind).
  - Deprecated: the old sidebar variables.
  - Fixed: the S1 Finding 10 layout without Tailwind; `bg-opacity` under Tailwind v4.
- **CLAUDE.md:** one line under Component Pattern.

## Tests

| # | Case |
|---|---|
| T1 | **Source scan** (`src/tests/theme.test.ts`, Node `fs`, unit project). No `class=` value in the three components holds a Tailwind utility. The prefix list includes `bg-`, `text-`, `border-`, `ring-`, `px-`/`py-`/`p-`, `m[xytblr]?-`, `flex`, `gap-`, `rounded`, `shadow`, `hover:`, `focus:`, `group-`, `w-`/`h-`, `fixed`, `absolute`, `inset-`, `z-`, `space-`, `opacity-`, `animate-`. |
| T2 | **Source scan.** Every colour literal (`#hex`, `rgb[a](…)`) in the three files sits inside a `var(--…, <colour>)` fallback, except the allow-list (the scrim and the shadows). |
| T3 | **Source scan.** Every `var(--gl-…)` name used is one the kit defines. The list is copied into the test from `gridlite.css:47-70`, so a typo fails. |
| T4 | **Source scan.** Each of ViewSidebar's 27 old names is still read and followed by a `--gl-*` fallback. |
| T5 | **Component.** The existing 135 tests pass unchanged, apart from the line-242 selector. They pin that the markup and behaviour didn't move. |

T1, T2 and T4 fail on today's sources (Tailwind classes and bare colours); that is their red. T3 is green by design and guards typos. jsdom doesn't apply the scoped CSS, so how it looks is checked by hand in the demo.

## Pass rule

1. T1–T4 pass, each seen red first or recorded as green by design. All earlier tests pass.
2. `pnpm check`, `pnpm test:run`, `pnpm lint`, `pnpm package` and `pnpm build` pass, with 0 warnings. There are no unused-selector warnings.
3. `grep -n 'class="' src/lib/components/{SaveViewModal,ViewSelector}.svelte` shows only `svm-`/`vs-` classes (plus state classes such as `selected`). `src/lib/index.ts` is unchanged.
4. The CHANGELOG has the entries; the index check is clean.

**The stop (go back to Jason):**
- a component needs markup or behaviour changes beyond class names;
- a colour can't be mapped to a kit token without a visible change in light mode, other than shades Tailwind and the kit already share;
- the kit's names don't cover a needed colour, and a new token is needed (new tokens are the kit's to add);
- before a push or a comment.

## Todos (feature phases)

1. ⬜ **Build:** the token scan tests (T1–T4), with the red recorded on today's sources. Files: `src/tests/theme.test.ts`.
2. ⬜ **Build:** `SaveViewModal` on scoped CSS and tokens (Design 1–2). Its part of T1/T2 green; the component tests green.
3. ⬜ **Build:** `ViewSelector` on scoped CSS and tokens (Design 1, 3), plus the line-242 test selector. Its part of T1/T2 green.
4. ⬜ **Build:** `ViewSidebar`'s style block, with every colour on a token behind its alias (Design 1). T2 and T4 green.
5. ⬜ **Build:** the demo dark toggle, the docs and the CHANGELOG (Design 4).
6. ⬜ **Verify:** the five checks, the pass-rule searches, and the demo in light and `?theme=dark` (Jason's eye, in a browser).
7. ⬜ **Close:** the push, and a comment on #5 (the token list, and that the stopgap can go), each on Jason's go.

Commits: one per build todo.

## Agents

| Part | Agent |
|---|---|
| Long check output | `sertantai:summariser` |

No review agent: Jason hasn't asked for one this session.

## Runs that write (each is Jason's go)

- `git push` to origin `main`. Note: 16 commits from #12 and #6 already await his go.
- A comment on #5.

## Verification

- `pnpm test:run` (T1–T4 and all earlier tests).
- `pnpm check`, `pnpm lint`, `pnpm package`, `pnpm build`.
- **The demo** (`pnpm dev`, `/demo` and `/demo?theme=dark`, plus `&storage=local`):
  - **light:** the components look as before;
  - **dark:** the sidebar, the selector dropdown and the Save View dialog follow the dark map, with readable text and visible focus rings.

## Time box

About 3–4 hours.
