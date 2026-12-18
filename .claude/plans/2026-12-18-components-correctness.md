# Plan: Components correctness (resume `2026-12-18-components-correctness`, #12), r2 after plan review

## Context

The S1 review (Findings 9, 11–15 and 22 of `2026-12-18-full-code-review`; details in `.claude/reviews/2026-12-18-full-code-review-B-code.md`) found these problems in `SaveViewModal`, `ViewSelector` and `ViewSidebar`:
- a double save;
- keyboard and screen-reader gaps;
- stale or silent sidebar state;
- `viewSelected` firing for views that didn't load;
- unkeyed lists with a positional highlight;
- leftover lint and a11y debt;
- component tests that only check rendering.

#11 (closed today) made the store refuse bad input with clear messages; the components now have to show those messages. The pending session doc already holds the draft todos. This plan fixes them for 0.3.0, before #6 rebuilds the store. Styling (Tailwind-only, Finding 10) stays #5's.

**Jason's decisions (2026-12-18):**
- **Per-grid `storageKey`:** add `gridId` to `ViewStoreBundle`.
- **Keyboard path for moving and reordering:** a "Move to group" menu and Move up/down buttons.
- **Review:** run the plan reviewer before approval.

**Consumers checked (read-only, `~/Desktop/sertantai-compliance/frontend/src/routes/`):**
- **`storageKey`:** both sidebars pass one explicitly: `browse/+page.svelte:941-946` (`browse-sidebar`) and `app/glossary/+page.svelte:269-271` (`glossary-sidebar`).
- **`viewSelected`:** the handler (`browse/+page.svelte:833-838`) reads only `e.detail.view`.
- **Bundles:** it builds none by hand; it uses `initViewStore`.

So no change here affects it.

## Plan review (r1, `sertantai:plan-reviewer`, 2026-12-18): triage

| # | Finding | Triage | Where answered |
|---|---|---|---|
| B1 | The selector's keyboard model is undecided | Take | Design 2 "Keyboard": focus goes to the search input, keys are handled there and at the window, ArrowUp behaviour is set |
| M1 | How the duplicate retry recognises a duplicate | Take | Design 2 "Duplicate": `nameExists` picks the name, one save, any error shown; C10 adds the limit case |
| M2 | The modal's markup conflicts with 0 warnings | Take | Design 1 "Dialog": keys and click-outside on `svelte:window`, no handlers on divs |
| M3 | Todo 1's fake `gridId` breaks `pnpm check` | Take | Each todo writes its own tests first (red, recorded), then fixes; the fake's `gridId` comes with todo 4 |
| M4 | No failed-init case or design | Take | Design 7 and C20 (a decision for Jason at approval) |
| M5 | Sidebar error and menu details left open | Take | Design 3 "Errors", Design 4 "Move to group", "`storageKey`" swap |
| M6 | Designed behaviour without a test | Take | C2, C6, C9, C16 and C17 extended; C19 added; drag only in the demo check |
| M7 | Consumer claims are not recorded | Take in part | The checkout is at `~/Desktop/sertantai-compliance` (the reviewer looked elsewhere); the lines are cited above. A Changed note for hand-built bundles is added (Design 6) |
| Nit | The README row has no defaults | Take | Design 6: the row gains "(`storageKey` defaults per grid)" |

## Session

- **Type and title:** `bugfix`, "Components correctness"
- **Aim:** Make the three components safe against double actions, usable by keyboard and screen reader, honest about errors and state, and covered by behaviour tests.
- **Version:** `"0.3"`, Must row "#12 Components correctness (`2026-12-18-components-correctness`), 0.3.0".

## Scope

**In:**
- **Components:** `src/lib/components/SaveViewModal.svelte`, `ViewSelector.svelte`, `ViewSidebar.svelte`, plus a new internal `src/lib/components/focus.ts` (Svelte actions, not exported).
- **Store:** `view-store.ts` returns `gridId`; the unused `Writable` import goes.
- **Public types:**
  - `ViewStoreBundle.gridId: string` (additive; a hand-built bundle must add it);
  - `PGliteWithLive`, unused in `types.ts`, goes.
  - `index.ts` doesn't change.
- **Demo:** `src/routes/+layout.svelte`, `+page.svelte`, `demo/+page.svelte` (`resolve()`, keys, the unused arg).
- **Tests and lint:**
  - `src/tests/components.svelte.test.ts` and `src/tests/fake-store.ts`;
  - `eslint.config.js`: the four S0 `warn` overrides are removed.
- **Docs:**
  - `.claude/skills/components/SKILL.md` and `store-api/SKILL.md`;
  - README (component table), CLAUDE.md (store list);
  - CHANGELOG.

**Out:**
- Styling and Tailwind (#5); the classes stay Tailwind in `ViewSelector` and `SaveViewModal`.
- The storage interface (#6).
- Any db or SQL change.
- Any new dependency.
- Publishing.

**Consumers:**
- **npm (0.3.0):**
  - the bundle gains `gridId`;
  - `ViewSidebar`'s default `storageKey` becomes per grid, and state saved under the old default is read once;
  - `viewSelected` fires only for a loaded view;
  - the components show the store's error messages.
- **Shared tables:** none.
- **The consuming app:** unaffected (Context).

## Design

### 1. SaveViewModal

**Double save:**
- `handleSave` returns at once if `saving` is set, and sets it before its first `await`.
- Escape, Cancel and the backdrop do nothing while `saving`.
- The `save` event fires once.

**Errors:**
- The modal's own pre-checks (empty, length, `nameExists`, storage stats) stay as early hints.
- A rejected `actions.save` shows `err.message`, the store's message (for example `View limit reached (50 views per grid)`), instead of "Failed to save view".

**Dialog:**
- **The backdrop** is a plain `div` with no handlers.
- **The panel** is `role="dialog" aria-modal="true" tabindex="-1"`, with `aria-labelledby` pointing at the title. It has no handlers either, and `stopPropagation` goes.
- **`svelte:window`** carries all behaviour while open (window handlers raise no a11y warnings):
  - `on:keydown`: Escape cancels (unless saving); Ctrl+Enter saves; Tab and Shift+Tab wrap between the panel's first and last focusable elements;
  - `on:mousedown`: a press whose target is outside the panel cancels (unless saving).
- **On open:**
  - remember `document.activeElement`;
  - focus the name input (a `use:focusOnMount` action replaces `autofocus`).
- **On close:** focus returns to the remembered element.
- **Ids:** `title`, `name` and `description` are suffixed with a per-instance counter, so two mounted modals don't collide.
- **Textarea:** `<textarea></textarea>` replaces the self-closing tag.

### 2. ViewSelector

**`selectView`:**
- `try { const v = await actions.load(id); if (v) { dispatch('viewSelected', { view: v }); close(); } else error = 'This view no longer exists' } catch (e) { error = e.message }`.
- The event carries the loaded view, not the list's copy.
- The error shows in a `role="alert"` line at the top of the dropdown, and clears on the next action.

**Keyboard:**
- Opening moves focus to the dropdown's search input (`use:focusOnMount`); it is always rendered.
- **The search input's `on:keydown`** handles the shortcuts. An input raises no a11y warning.
  - ArrowDown highlights the next view of `sortedViews`, starting from the first.
  - ArrowUp highlights the previous one; from the first, it clears the highlight.
  - Enter loads the highlighted view.
  - The highlighted row's load button gets `aria-current="true"`, and the input gets `aria-controls` naming the list.
- Tab reaches every row's load and action buttons in order, so the keyboard needs no shortcut.
- **`svelte:window on:keydown`** handles Escape only, while open: it closes the dropdown and focuses the trigger. The rename input handles Escape itself and stops propagation, so Escape there cancels the rename only.
- Enter on any button does that button's job only.
- The click-outside handler stays on the window.

**Selection by id:**
- `selectedIndex` becomes `selectedId`; arrows step through `sortedViews` by id.
- `$: if (selectedId && !sortedViews.some(v => v.id === selectedId)) selectedId = null` replaces `{@const _ = selectedIndex = -1}`.
- Both `{#each}` blocks are keyed `(view.id)`.

**Names and state:**
- The trigger has `aria-expanded` and `aria-controls`.
- Icon buttons get `aria-label` with the view's name (`Duplicate "X"`, `Rename "X"`, `Delete "X"`).
- Row actions show on `group-focus-within:flex` as well as hover (Tailwind, like the rest of this file; #5 restyles).

**Rename, delete and duplicate:** each catches its error into the same alert line.
- A rename refused by the store (a duplicate, or too long) keeps the input open with the message.
- **Duplicate:**
  - the name is `base + suffix`, with `base` cut so the total is ≤ 100 (`" (Copy)"`, `" (Copy 2)"`…);
  - the `nameExists` loop picks the first free name, at most 50 tries; after that it shows `No free name for a copy of "X"`;
  - then it makes one `actions.save`, and any rejection is shown as is (the limit, or a duplicate lost to a race);
  - `alert()` goes.

### 3. ViewSidebar: state and errors

**Count:**
- `{$savedViews.length}/{VIEW_LIMIT}` (import from `../db/limits.js`, internal) replaces `storageStats`.
- `getStorageStats` and `loadStorageStats` go, so the count follows every save, delete and swapped `viewStore`.

**`storageKey`:**
- The prop's default becomes `undefined`, and the key used is `storageKey ?? \`view-sidebar-state:${viewStore.gridId}\``.
- When no `storageKey` was passed and the per-grid key is absent, the legacy `view-sidebar-state` is read once and saved under the new key. The legacy key is left in place for other grids.
- An explicit `storageKey` behaves as before.
- **The load is reactive on the effective key** (`$: loadState(key)`, not `onMount`). A swapped `viewStore` with another grid, or a changed `storageKey`, loads that key's pins and collapsed groups.

**Errors:**
- One `role="alert"` line under the header shows any failed action:
  - groups: create, rename, delete;
  - views: rename, delete, set default;
  - move and reorder.
- It clears when the next action starts.
- **Refusals keep their input open with the store's message:**
  - create (`A group named "x" already exists`, `Group limit reached (20 groups per grid)`);
  - group rename and view rename (until now both closed on any outcome).

**Fallback groups:**
- When `!hasStoreGroups` (the `groups` prop fallback), drop handlers return without calling the store, and views aren't `draggable`.
- The Move-to-group and Move up/down controls are hidden.

**`selectView`:** the same guard and catch as in ViewSelector.

**Dead code:** the unused `confirmDeleteId` goes.

### 4. ViewSidebar: keyboard and names

**The group header:**
- The `role="button"` div becomes a row holding a real `<button class="group-toggle" aria-expanded={!collapsed}>` (icon, name, count) and, beside it as siblings, the group action buttons.
- Rename on Enter no longer bubbles into a toggle.
- The header keeps its drag handlers.

**Reachable actions:**
- CSS: `.view-item:focus-within .action-buttons` and `.group-header:focus-within .group-actions` show the actions, as `:hover` does.

**Move to group** (store groups only):
- Each row in a group or in Ungrouped gets a "Move to group" button (`aria-expanded`, `aria-controls`). Pinned rows don't, because the same view also appears in its group.
- The button opens a `<div role="group" aria-label='Move "X" to'>` of plain buttons, with no menu roles: each group except the current one, plus "Ungrouped" when the view is grouped.
- Picking one calls `moveViewToGroup` and dispatches `viewMoved`, like a drop.
- Picking, Escape (on `svelte:window` while open) or a click outside closes it. Picking or Escape returns focus to the button.
- One menu is open at a time.

**Reorder:**
- Each group header gets "Move up" and "Move down" buttons (disabled at the ends).
- They call `reorderGroups` with the swapped order, the same call a drop makes.

**Names:**
- Every icon-only button gets an `aria-label` that names its target (`Pin "X"`, `Rename group "G"`…).
- `title` stays as the hover tip.

**Autofocus:** the four rename and create inputs use `use:focusOnMount`.

### 5. Debt (Finding 22)

**Lint warnings:**
- `ViewSelector`'s keys (Design 2), `confirmDeleteId`, `Writable` and `PGliteWithLive`;
- the demo's 5 unkeyed `{#each}` blocks, its unused `event` and its `href`s (use `resolve()` from `$app/paths`).

**svelte-check warnings:**
- SaveViewModal's dialog role, click handler and `autofocus`, and the self-closing `<textarea>`;
- the 5 `autofocus` uses.

**ESLint config:** remove the four S0 `warn` overrides from `eslint.config.js`, so those rules are errors again.

### 6. Docs

- **The components skill:**
  - the `storageKey` default and its one-time migration;
  - that `viewSelected` fires only for a loaded view;
  - errors are shown inline;
  - the Move-to-group and Move up/down controls;
  - keyboard behaviour (selector keys, modal focus).
- **The Store API skill and CLAUDE.md:** `gridId` on the bundle (8 stores, plus `gridId`).
- **README:** the `ViewSidebar` row gains "(`storageKey` defaults per grid)".
- **CHANGELOG `[Unreleased]`:**
  - Added: `gridId`, and the keyboard move and reorder controls.
  - Changed:
    - `ViewStoreBundle.gridId` is required, so a hand-built bundle (a test fake) must add it;
    - the per-grid `storageKey` default;
    - `viewSelected` fires only for a loaded view;
    - errors are shown inline, including a failed init;
    - no `alert`.
  - Fixed: the double save, focus trapping and return, the hijacked Enter, the stale count, the jumping highlight, the shared sidebar state.

### 7. A failed store (decision for Jason, at approval)

When `$error` is set (a failed init), each component shows `Saved views are unavailable: <message>` in a `role="alert"` line and offers no actions:
- **ViewSelector:** the dropdown shows only that line;
- **ViewSidebar:** that line replaces the count and the lists;
- **SaveViewModal:** the line is shown and Save is disabled.

Otherwise a failed store would look like an empty one ("0/50", "No saved views").

## Tests (`src/tests/components.svelte.test.ts`; each red before its fix, with the reason read)

**How the tests land:** each fix todo first adds its own cases, runs them, and records why each is red. Then it makes the fix, and commits the cases with it. So the tree never holds red tests at a commit, and no `it.fails` is needed.
- **The fake store:** `createGroup` resolves to a `ViewGroup` (todo 4). `gridId: "g"`, and a `gridId` argument, come in todo 4 with the type.

| # | Component | Case |
|---|---|---|
| C1 | SaveViewModal | Ctrl+Enter twice with a pending `save` calls `actions.save` once and fires `save` once |
| C2 | SaveViewModal | While saving, Escape, Cancel and a mousedown on the backdrop all keep it open; it closes when the save resolves |
| C3 | SaveViewModal | A rejected save shows the store's message (`View limit reached (50 views per grid)`) |
| C4 | SaveViewModal | Opening focuses the name input; Tab from the last button wraps to the first focusable; closing returns focus to the element focused before |
| C5 | SaveViewModal | Two mounted modals have distinct `id`s, and each label targets its own input |
| C6 | ViewSelector | `load` resolving `undefined` fires no `viewSelected` and shows "This view no longer exists"; `load` rejecting shows its message with no unhandled rejection; opening focuses the search input, and Escape closes and focuses the trigger |
| C7 | ViewSelector | With a row highlighted (ArrowDown in the search input), Enter on a focused Delete button doesn't load the view; ArrowUp from the first clears the highlight |
| C8 | ViewSelector | The highlight stays on the same view when `savedViews` re-sorts (rename) |
| C9 | ViewSelector | The trigger's `aria-expanded` follows open/closed; `getByRole('button', { name: 'Delete "A"' })` finds the button; a rename the store refuses keeps the input open with its message |
| C10 | ViewSelector | Duplicating a 98-character name saves a name of ≤ 100 characters; with `nameExists` true for `(Copy)`, it saves `(Copy 2)`; with `save` rejecting the limit, `save` is called once and the limit message shows |
| C11 | ViewSidebar | The count follows `savedViews` (setting the fake's store from 1 to 2 views shows `2/50`) with no `getStorageStats` call |
| C12 | ViewSidebar | `createGroup` rejecting shows its message, and the input stays open |
| C13 | ViewSidebar | With only the `groups` prop: a drop calls no store action, and no Move-to-group or Move up/down control is rendered |
| C14 | ViewSidebar | Two sidebars over stores with `gridId` "a" and "b" keep separate pins; state under the legacy `view-sidebar-state` key is read once by a sidebar with no `storageKey`; swapping `viewStore` to grid "b" shows "b"'s pins |
| C15 | ViewSidebar | The group toggle is a `button` with `aria-expanded`; Enter on "Rename group" opens the rename without collapsing |
| C16 | ViewSidebar | "Move to group" → pick "G2" calls `moveViewToGroup(viewId, g2.id)` and fires `viewMoved`; Escape closes the menu and focuses its button; "Move down" on the first group calls `reorderGroups` with the first two swapped; "Move up" on the first and "Move down" on the last are disabled |
| C17 | ViewSidebar | `load` resolving `undefined` fires no `viewSelected`; `load` rejecting shows its message |
| C18 | ViewSidebar | `deleteView`, `pin` and `groupRenamed` fire with their documented details |
| C19 | ViewSidebar | A refused view rename and a refused group rename keep their inputs open with the message; rejections from delete, set default, move and reorder each show their message in the alert line, which clears on the next action |
| C20 | all three | With `error` set to `new Error("boom")`, each shows `Saved views are unavailable: boom`; the modal's Save is disabled, and the sidebar shows no count |

C18 and parts of C9 and C15 check behaviour that may already work. Any test that is green before its fix is recorded as such, as T10 and T11 were in #11. Dragging itself is checked only by hand in the demo (jsdom has no drag-and-drop).

## Pass rule

1. C1–C20 pass, each seen red before its fix or recorded as green by design, with the reason.
2. `pnpm check` with **0 warnings** (from 10); `pnpm test:run`; `pnpm lint` with **0 warnings** and no S0 overrides in `eslint.config.js`; `pnpm package`; `pnpm build`.
3. `grep -n "autofocus\|alert(\|selectedIndex\|role=\"button\"" src/lib/components/*.svelte` finds nothing; `grep -rn "console.log" src/lib/components` finds nothing.
4. The CHANGELOG has the `[Unreleased]` entries; the session doc and the index check are clean.

**The stop (go back to Jason):**
- a fix needs a db, SQL or store behaviour change beyond adding `gridId`;
- the focus trap or menus seem to need a dependency;
- jsdom can't drive a case (focus or drag), and the test would have to be dropped;
- before a push.

## Todos (bugfix phases)

Each fix todo reproduces first: it writes its cases, runs them, records the red reasons in the session doc, then fixes.

1. ⬜ **Fix:** SaveViewModal: double save, store errors, dialog focus, ids, textarea, failed store (Designs 1, 7); C1–C5 and C20 (modal) green
2. ⬜ **Fix:** ViewSelector: `viewSelected` guard, keyboard model, selection by id, keyed lists, names, errors, duplicate names, failed store (Designs 2, 7); C6–C10 and C20 (selector) green
3. ⬜ **Fix:** ViewSidebar state: `gridId` on the bundle and the fake, count, per-grid reactive `storageKey`, errors and refusals, fallback groups, `viewSelected` guard, failed store (Designs 3, 7); C11–C14, C17–C19 and C20 (sidebar) green
4. ⬜ **Fix:** ViewSidebar keyboard: group toggle button, focus-within actions, Move to group, Move up/down, names, `focusOnMount` (Design 4); C15–C16 green
5. ⬜ **Fix:** debt: demo lint, unused imports, S0 overrides removed (Design 5)
6. ⬜ **Fix:** docs: the components and Store API skills, README, CLAUDE.md, CHANGELOG (Design 6)
7. ⬜ **Verify:** the profile's five checks, the pass-rule greps and the demo pass
8. ⬜ **Close:** push on Jason's go; #12 stays open until 0.3.0 ships

Commits: one per fix todo (1–6), each with its tests.

## Agents

| Part | Agent |
|---|---|
| Plan review r1 | `sertantai:plan-reviewer` (Fable), on Jason's direction, 2026-12-18: done (81k tokens), triaged above |
| Long check or test output, if any | `sertantai:summariser` (free) |

## Runs that write (each is Jason's go)

- `git push` to origin `main`
- A progress comment on #12

## Verification

- `pnpm test:run`, with C1–C20 each read red (or recorded as green by design) before its fix.
- `pnpm check` and `pnpm lint` at 0 warnings; `pnpm package` and `pnpm build`.
- The greps from pass rule 3.
- A manual pass in `pnpm dev` (`/demo`): Tab through the modal, open the selector and use the arrows, and move a view by keyboard.

## Time box

About 4–5 hours.
