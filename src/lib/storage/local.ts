/**
 * The localStorage storage (#6): one JSON document per grid, under
 * `<prefix>:v1:<grid id>`. Each write reads the document, applies the rules
 * and stores it in one synchronous step, so calls in one page can't
 * interleave. Two tabs writing the same grid at once: the last write wins.
 */

import type { ViewStorage } from "./types.js";
import { docStorage, emptyDoc, type GridDoc } from "./rules.js";

/** The stored document's version; bump it with a migration when it changes. */
const SCHEMA = 1;

interface StoredDoc extends GridDoc {
  schema: number;
}

function isDoc(value: unknown): value is StoredDoc {
  const doc = value as StoredDoc | null;
  return (
    typeof doc === "object" &&
    doc !== null &&
    doc.schema === SCHEMA &&
    Array.isArray(doc.views) &&
    Array.isArray(doc.groups) &&
    typeof doc.columnState === "object" &&
    doc.columnState !== null
  );
}

/**
 * A ViewStorage in `window.localStorage`. Views, groups and column state
 * for a grid live under `<prefix>:v1:<grid id>` (the id URI-encoded).
 */
export function localStorageViewStorage(
  prefix = "gridlite-views",
): ViewStorage {
  const key = (gridId: string) =>
    `${prefix}:v${SCHEMA}:${encodeURIComponent(gridId)}`;
  const warned = new Set<string>();

  /** The parsed document, `null` if none, or `undefined` if unreadable. */
  function parse(k: string): StoredDoc | null | undefined {
    const raw = localStorage.getItem(k);
    if (raw === null) return null;
    try {
      const doc: unknown = JSON.parse(raw);
      return isDoc(doc) ? doc : undefined;
    } catch {
      return undefined;
    }
  }

  const storage = docStorage({
    read(gridId) {
      const k = key(gridId);
      const doc = parse(k);
      if (doc === undefined) {
        if (!warned.has(k)) {
          warned.add(k);
          console.warn(
            `[svelte-gridlite-views] Saved views under "${k}" are unreadable; reading them as empty.`,
          );
        }
        return emptyDoc();
      }
      if (doc === null) return emptyDoc();
      return {
        views: doc.views,
        groups: doc.groups,
        columnState: doc.columnState,
      };
    },
    write(gridId, doc) {
      const k = key(gridId);
      if (parse(k) === undefined) {
        throw new Error(`Saved views for this grid are unreadable (key ${k})`);
      }
      const stored: StoredDoc = { schema: SCHEMA, ...doc };
      try {
        localStorage.setItem(k, JSON.stringify(stored));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(`Saved views could not be stored: ${message}`);
      }
    },
  });

  return {
    ...storage,

    async init() {
      try {
        if (typeof localStorage === "undefined" || !localStorage) {
          throw new Error();
        }
        localStorage.getItem(`${prefix}:probe`);
      } catch {
        throw new Error("localStorage is not available");
      }
    },

    async watch(gridId, onChange) {
      const k = key(gridId);
      const listener = (event: StorageEvent) => {
        // A null key means the whole storage was cleared.
        if (event.key === k || event.key === null) onChange();
      };
      window.addEventListener("storage", listener);
      return () => window.removeEventListener("storage", listener);
    },
  };
}
