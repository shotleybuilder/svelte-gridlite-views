# Review: full code review, chunk B (components), code standard

- Date: 2026-12-18
- Reviewer: `sertantai:code-reviewer` (Fable)
- Target: files at HEAD `b8341cc`: `src/lib/components/{ViewSelector,ViewSidebar,SaveViewModal}.svelte`, `src/tests/components.svelte.test.ts`, `src/tests/fake-store.ts`
- Report as returned (paths shortened to repo-relative):

Checks run: `pnpm test:run` 25/25 pass; `pnpm check` 0 errors, 10 warnings, all in these three components. No Blockers: none of the five files touches SQL, and no component path reaches the standard's three-part Rule on its own.

### View limits live only in SaveViewModal — Major
- Where: `src/lib/components/SaveViewModal.svelte:38-53`; `ViewSelector.svelte:119-135, :88-96`; `ViewSidebar.svelte:178-183`
- Finding: The 50-view and 100-char checks exist only in the modal. `actions.save`/`rename` (`view-store.ts:122, :160`) and `saveView` (`db/views.ts:55`) check nothing, and `_gridlite_views` has no constraint. Failing cases:
  - With 50 views, ViewSelector "Duplicate" saves a 51st.
  - Duplicating a 100-char name stores `name + " (Copy)"`, 107 chars.
  - Rename inputs have no `maxlength` (ViewSelector:358, ViewSidebar:596, :767), so a 300-char name is stored.
  - Rename never calls `nameExists`, so two views can share a name.
  - The 500-char description limit is only the textarea's `maxlength`.
- Fix: Enforce limits and name uniqueness in the store or db layer; components only surface the error.

### Double save from Ctrl+Enter — Major
- Where: `SaveViewModal.svelte:32-56, :81-86`
- Finding: `handleSave` has no `saving` guard and sets `saving` only after two awaits. Ctrl+Enter twice (or Ctrl+Enter then click) passes `nameExists` twice, inserts two same-named views and fires `save` twice. Escape mid-save closes the modal while the save still lands.
- Fix: Return early if `saving`; set it before the first await; ignore Escape while saving.

### Tailwind-only styling — Major
- Where: `ViewSelector.svelte:165-498` (own CSS is only `.rotate-180`, :500); `SaveViewModal.svelte:91-291` (no `<style>`)
- Finding: Without Tailwind scanning the package, the dropdown has no positioning or background, and the modal has no overlay (`fixed inset-0 z-50`). The action buttons' `hidden group-hover:flex` also does nothing, so they are always shown. No consumer doc mentions Tailwind.
- Fix: Scoped CSS with custom properties, as ViewSidebar does.

### Dialog and keyboard accessibility — Major
- Where: `SaveViewModal.svelte:91-103`; `ViewSelector.svelte:48-73, :163, :254, :428`; `ViewSidebar.svelte:519-530, :587-592, :1109-1119, :1211-1220`
- Finding:
  - The modal has no focus trap and no focus return; Tab reaches the page behind. Escape works only while focus is inside the dialog.
  - Duplicate/Rename/Delete (selector) and Pin/Rename/Default/Delete plus group actions (sidebar) are `display:none` until mouse hover, so the keyboard cannot reach them.
  - Moving a view to a group and reordering groups are drag-only.
  - The group header is `role="button"` wrapping real buttons. Enter on "Rename group" bubbles to the header keydown (:527), so it also toggles collapse. Space does not `preventDefault`.
  - ViewSelector's window keydown takes Enter while open. With a row highlighted and focus on Delete, Enter loads that view instead.
  - The trigger has no `aria-expanded`; icon buttons are named only by `title`.
- Fix: Trap and restore focus; show actions on `:focus-within`; add a keyboard "Move to group" and reorder path; make the header a real button beside its actions; scope key handling to the dropdown.

### Stale and silent state in ViewSidebar — Major
- Where: `ViewSidebar.svelte:83, :98-100, :224-235, :302-308, :18`
- Finding:
  - `storageStats` loads on mount and after select/delete only. A save through SaveViewModal or Duplicate leaves "3/50" showing; a swapped `viewStore` prop keeps the old grid's count.
  - `handleCreateGroup` swallows errors to the console. A duplicate name or the 21st group leaves the input open with no message.
  - `handleGroupDrop` on a prop-fallback group (`groups`, `gridId: ''`) passes an id absent from the table to `moveViewToGroup`, and the rejection is unhandled.
  - The default `storageKey` is shared, so two grids' sidebars overwrite each other's pinned/collapsed state.
- Fix: Derive the count from `$savedViews.length`; show an inline error; disable drops when `!hasStoreGroups`; default the key per grid.

### `viewSelected` fires for a view that did not load — Major
- Where: `ViewSelector.svelte:75-80`; `ViewSidebar.svelte:143-147`
- Finding: `dispatch` runs whatever `actions.load` returns. For a view deleted elsewhere, `load` returns `undefined`, yet the consumer applies the config while `activeViewId` is unchanged. A throw leaves the dropdown open with an unhandled rejection.
- Fix: Dispatch only when `load` returns a view; catch errors.

### Unkeyed `{#each}` and render-time mutation — Major
- Where: `ViewSelector.svelte:239, :354, :331`
- Finding: Both lists reorder (rename re-sorts; `recentViews` by `last_used`) but are unkeyed, and `selectedIndex` is a position, so the highlight moves to another view when the list changes. `{@const _ = selectedIndex = -1}` assigns state during render.
- Fix: Key by `view.id`; track a selected id; reset in a reactive statement.

### Component tests cover almost nothing — Major
- Where: `src/tests/components.svelte.test.ts`
- Finding: Five render-level tests. Nothing asserts event details, rename, delete, duplicate, limit or duplicate-name errors, Escape/backdrop close, the `save` event, groups, pinning, or drag-and-drop. `fake-store.ts:56` `createGroup: vi.fn()` returns `undefined`, against the `Promise<ViewGroup>` type.
- Fix: Add tests for each behaviour above; make the fake return a group.

### Nit
- `CLAUDE.md:167` shows `e.detail.config`; the event detail is `{ view }`, so that is `undefined`.
- `ViewSidebar.svelte:35` `confirmDeleteId` is unused.
- SaveViewModal uses fixed ids (`modal-title`, `view-name`), which collide if two are mounted.
- `SaveViewModal.svelte:134` has a self-closing `<textarea />`.
