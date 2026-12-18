---
session: Components correctness
type: bugfix
status: closed
opened: 2026-12-18
closed: 2026-12-18
outcome: success
summary: >-
  SaveViewModal saves once and traps and returns focus; ViewSelector fires viewSelected
  only for a loaded view, keeps keys to its search box and follows the highlighted view;
  ViewSidebar has a live count, per-grid state (gridId on the bundle), inline errors,
  a real group toggle, and keyboard move and reorder. All three show a failed store.
  Lint and svelte-check are at 0 warnings with the S0 overrides gone; C1-C20 pin it.
decisions:
  - what: "gridId on ViewStoreBundle; ViewSidebar's default storageKey is per grid"
    why: "The shared default let two grids' sidebars overwrite each other's state"
    result: "view-sidebar-state:<gridId>, with state under the old key carried over once"
  - what: "Keyboard move and reorder as plain buttons (a Move to group list, Move up/down)"
    why: "Simpler and testable, unlike a keyboard drag mode"
    result: "Same store calls as a drop; drag-and-drop stays"
  - what: "A failed store shows 'Saved views are unavailable: <message>' in each component"
    why: "Otherwise it looks like an empty store"
    result: "C20 in all three components"
lessons:
  - Fire test keys where both the old and the new handler can hear them (C1), or the red reason proves nothing about the bug.
  - Node's own localStorage global hides jsdom's; component tests need an in-memory stub.
version: "0.3"
plan: .claude/plans/2026-12-18-components-correctness.md   # approved 2026-12-18 (r2, after plan review)
issue: "#12"
depends_on:
  - 2026-12-18-full-code-review
---

# Session: Components correctness (CLOSED)

## Problem

The S1 review found behaviour and accessibility bugs in `ViewSelector`, `ViewSidebar` and `SaveViewModal`, and component tests that cover almost none of it. Findings 9, 11–15 and 22 in `2026-12-18-full-code-review`. Styling (Finding 10, Tailwind-only) is #5's, not this session's.

## Todo

Each fix todo reproduces first: it writes its cases, runs them, records the red reasons here, then fixes.

- ✅ **Fix:** SaveViewModal: double save, store errors, dialog focus, ids, textarea, failed store (Designs 1, 7); C1–C5 and C20 (modal) green
- ✅ **Fix:** ViewSelector: `viewSelected` guard, keyboard model, selection by id, keyed lists, names, errors, duplicate names, failed store (Designs 2, 7); C6–C10 and C20 (selector) green
- ✅ **Fix:** ViewSidebar state: `gridId` on the bundle and the fake, count, per-grid reactive `storageKey`, errors and refusals, fallback groups, `viewSelected` guard, failed store (Designs 3, 7); C11–C14, C17–C19 and C20 (sidebar) green
- ✅ **Fix:** ViewSidebar keyboard: group toggle button, focus-within actions, Move to group, Move up/down, names, `focusOnMount` (Design 4); C15–C16 green
- ✅ **Fix:** debt: demo lint, unused imports, S0 overrides removed (Design 5)
- ✅ **Fix:** docs: the components and Store API skills, README, CLAUDE.md, CHANGELOG (Design 6)
- ✅ **Verify:** the profile's five checks, the pass-rule greps and the demo pass
- ✅ **Close:** push on Jason's go; #12 stays open until 0.3.0 ships (closed 2026-12-18; push awaits Jason's go)

## Pass rule (fixed)

1. C1–C20 pass, each seen red before its fix or recorded as green by design, with the reason.
2. `pnpm check` with **0 warnings** (from 10); `pnpm test:run`; `pnpm lint` with **0 warnings** and no S0 overrides in `eslint.config.js`; `pnpm package`; `pnpm build`.
3. `grep -n "autofocus\|alert(\|selectedIndex\|role=\"button\"" src/lib/components/*.svelte` finds nothing; `grep -rn "console.log" src/lib/components` finds nothing.
4. The CHANGELOG has the `[Unreleased]` entries; the session doc and the index check are clean.

**The stop (go back to Jason):**
- a fix needs a db, SQL or store behaviour change beyond adding `gridId`;
- the focus trap or menus seem to need a dependency;
- jsdom can't drive a case (focus or drag), and the test would have to be dropped;
- before a push.

## Scope

- **In:**
  - the three components and a new internal `src/lib/components/focus.ts`;
  - `ViewStoreBundle.gridId` (additive, returned by `view-store.ts`);
  - the unused imports in `view-store.ts` and `types.ts`;
  - the demo routes' lint;
  - `components.svelte.test.ts`, `fake-store.ts` and `eslint.config.js`;
  - docs: the components and Store API skills, README, CLAUDE.md, CHANGELOG.
- **Out:** styling and Tailwind (#5), the storage interface (#6), any db or SQL change, new dependencies, publishing.
- **Consumers:**
  - the consuming app passes an explicit `storageKey` to both its sidebars, and reads only `e.detail.view`, so it is unaffected;
  - a hand-built bundle needs `gridId`.

## Decisions (Jason, 2026-12-18)

- **Per-grid `storageKey`:** `gridId` on the bundle, and the old default key is read once.
- **Keyboard move:** a "Move to group" menu and Move up/down buttons.
- **Plan review:** done before approval.
- **A failed store:** each component shows `Saved views are unavailable: <message>` (Design 7); approved with the plan.

## Dependencies

- ✅ S1 review (`2026-12-18-full-code-review`)
- ✅ Store contract (`2026-12-18-store-contract`) for the errors the components surface (limits)

## Reproduce: why each test was red, before its fix

**Todo 1 (SaveViewModal):**
- **C1:** `save` was called 2 times. The first draft fired the keys at `window`, which the old backdrop handler never heard, so the test was red for the wrong reason; the keys now come from the name input, which reaches both handlers.
- **C2:** Escape mid-save closed the dialog.
- **C3:** the generic "Failed to save view" was shown, not the store's message.
- **C4:** focus stayed on the opener (`autofocus` did nothing when the modal opened later).
- **C5:** only one input was found by its label, because both modals used `id="view-name"`.
- **C20 (modal):** no message was shown for a failed store.

**Todo 2 (ViewSelector):**
- **C6:** opening left focus on the body, so the search input had no focus. The test stops at its first assertion, so the `viewSelected` guard part wasn't reached before the fix; it passes after.
- **C7:** Enter on a focused Delete button loaded the highlighted view (`load` called once).
- **C8:** after the re-sort the highlight was on B, not on the renamed Z.
- **C9:** the trigger had no `aria-expanded`.
- **C10:** the copy of a 98-character name was 105 characters.
- **C20 (selector):** no message was shown for a failed store.

**Todo 3 (ViewSidebar state):**
- **C11:** the count read `0/50` from `getStorageStats`, not `1/50` from the views.
- **C12:** a refused `createGroup` showed no message.
- **C13:** a drop on a fallback group called `moveViewToGroup`.
- **C14:** state went to the shared key; `view-sidebar-state:a` was empty. A first run failed on `localStorage` itself: Node's own global (undefined without `--localstorage-file`) hides jsdom's, so the tests now stub an in-memory one.
- **C17:** `viewSelected` fired for a view that didn't load.
- **C19:** a refused view rename showed no message, and its rejection went unhandled.
- **C20 (sidebar):** no message was shown for a failed store.
- **C18:** green before the fix, by design: those events already carried their documented details. It guards them from now on.

**Todo 4 (ViewSidebar keyboard):**
- **C15:** no `button` with `aria-expanded` in the group header (it was a `role="button"` div). The test stops there, so the Enter-on-Rename check ran only after the fix.
- **C16:** there was no "Move to group" button.
- **Drag handlers moved** from the header div to the toggle button, because a div with drag handlers needs an ARIA role (svelte-check). So C19's reorder drag now starts at `.group-toggle`, not `.group-header`.
- **svelte-check** is at 0 warnings, down from 10.

## Verify (todo 7), 2026-12-18

- `pnpm check`: 0 errors and 0 warnings (from 10).
- `pnpm test:run`: 78 passed.
- `pnpm lint`: 0 warnings, and `eslint.config.js` has no S0 overrides.
- `pnpm package` (publint) and `pnpm build`: pass.
- **Greps:** `autofocus`, `alert(`, `selectedIndex` and `role="button"` in the components, and `console.log` in `src/lib/components`, all find nothing.
- **Not run:** the plan's hands-on pass in `pnpm dev` (`/demo`) needs a browser. It is left to Jason; the jsdom tests cover the same paths except real dragging.

## Findings

| # | Sev | Where | Finding | Triage | Fix |
|---|---|---|---|---|---|

## Agent use

| Date | Agent | Model | Task | Tokens | Outcome |
|---|---|---|---|---|---|
| 2026-12-18 | `sertantai:plan-reviewer` | Fable | Plan r1 | 81k | 1 Blocker, 7 Major, 1 Nit; all taken into plan r2 (one in part) |

## Outcome

**Success.** Commits:
- `2fe5d52` SaveViewModal;
- `5589519` ViewSelector;
- `bb4f319` sidebar state;
- `f28a6f4` sidebar keyboard;
- `ecb5638` lint debt;
- `a52ee73` docs.

These sit on the opening commit `bc8ea52`. Nothing is pushed.

**The pass rule:**

1. **PASS.** C1–C20 pass, and each was seen red for its stated reason, with two exceptions: C18 was green by design, and C6 and C15 stopped at an earlier assertion (see Reproduce).
2. **PASS.**
   - `pnpm check`: 0 warnings.
   - `pnpm test:run`: 78 passed.
   - `pnpm lint`: 0 warnings, with no S0 overrides.
   - `pnpm package` and `pnpm build`: pass.
3. **PASS.** The greps find nothing.
4. **PASS.** The CHANGELOG `[Unreleased]` entries are in, and the index check is clean.

**The stop:** not reached. No db or SQL change, no store change beyond `gridId`, no dependency, no test dropped.

**Findings:** none were raised in the session.

**Open:** the hands-on demo pass (Verify) is left to Jason.

**Docs:**
- the components and Store API skills, README, CLAUDE.md and CHANGELOG;
- no other repo needs a change, and the consuming app is unaffected (explicit `storageKey` values; it reads only `e.detail.view`).

**Changelog:** `[Unreleased]` entries under Added, Changed and Fixed (#12). The roadmap row #12 is ✅.

**Next:**
- Jason's go to push `main`, and for a progress comment on #12;
- then #6 (the storage interface), then #5 (styling).
