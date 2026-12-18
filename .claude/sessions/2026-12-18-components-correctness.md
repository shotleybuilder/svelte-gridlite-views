---
session: Components correctness
type: bugfix
status: pending
opened: 2026-12-18
version: "0.3"
issue: "#12"
depends_on:
  - 2026-12-18-full-code-review
---

# Session: Components correctness (PENDING)

## Problem

The S1 review found behaviour and accessibility bugs in `ViewSelector`, `ViewSidebar` and `SaveViewModal`, and component tests that cover almost none of it. Findings 9, 11–15 and 22 in `2026-12-18-full-code-review`. Styling (Finding 10, Tailwind-only) is #5's, not this session's.

## Todo (draft, set in plan mode)

- ⬜ Fix: SaveViewModal double save and Escape mid-save (Finding 9)
- ⬜ Fix: a11y: focus trap and return, keyboard-reachable actions, a keyboard path to move views and reorder groups, a real group header button, key handling scoped to the dropdown, `aria-expanded` and names (Finding 11)
- ⬜ Fix: ViewSidebar's stale count, swallowed group errors, prop-fallback drops and a per-grid `storageKey` default (Finding 12)
- ⬜ Fix: `viewSelected` only for a view that loaded; errors caught (Finding 13)
- ⬜ Fix: keyed `{#each}` and a selected id, with no state written during render (Finding 14)
- ⬜ Fix: the lint and a11y debt left from S0 Finding 3 (Finding 22); shrink `eslint.config.js`'s warning list
- ⬜ Test: component tests for each behaviour above; the fake store matches the types (Finding 15)
- ⬜ Close

## Dependencies

- ✅ S1 review (`2026-12-18-full-code-review`)
- ⬜ Store contract (`2026-12-18-store-contract`) for the errors the components surface (limits)
