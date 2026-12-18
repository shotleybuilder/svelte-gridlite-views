---
session: Store contract
type: bugfix
status: pending
opened: 2026-12-18
version: "0.3"
issue: "#11"
depends_on:
  - 2026-12-18-full-code-review
  - 2026-12-18-kit-compat-patch
---

# Session: Store contract (PENDING)

## Problem

The S1 review found that the view store doesn't keep the contract its docs promise: limits are enforced only in `SaveViewModal`, `destroy()` during init leaks live queries, actions don't wait for init, two-statement writes interleave, and timestamps arrive as `Date` though typed as ISO strings. #6 reworks the store over a storage interface, so this fixes the behaviour first and pins it in tests that #6 must keep. Findings 4–8, 17 and 21 in `2026-12-18-full-code-review`.

## Todo (draft, set in plan mode)

- ⬜ Fix: limits (50 views, 20 groups, 100/500 chars, unique names) enforced in the store for save, update, rename and duplicate; group count and insert atomic (Finding 4)
- ⬜ Fix: `destroy()` during init releases every live query (Finding 5)
- ⬜ Fix: actions await init; `setDefaultView` as one statement; `reorderGroups` atomic, with `syncToFs()` after any transaction (Finding 6)
- ⬜ Fix: timestamps converted to ISO strings in `rowToView`/`rowToGroup`; `ViewRow` JSONB types as parsed (Finding 7, Decision 3)
- ⬜ Add: a readable `error` store (Decision 2, 0.3.0 half; an additive export)
- ⬜ Test: a unit test for each fix above (Finding 8)
- ⬜ Docs: skills and README say what the store enforces; drop the cascade and live-query claims; the nits (Findings 17, 21)
- ⬜ Close

## Dependencies

- ✅ S1 review (`2026-12-18-full-code-review`)
- ⬜ R1 patch (`2026-12-18-kit-compat-patch`): the grid-scoped queries land first
