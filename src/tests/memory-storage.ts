/**
 * The reference ViewStorage for tests: the shared rules over documents in
 * a Map. Not part of the package.
 */

import { docStorage, emptyDoc, type GridDoc } from "../lib/storage/rules.js";
import type { ViewStorage } from "../lib/storage/types.js";

export function memoryStorage(): ViewStorage {
  const docs = new Map<string, GridDoc>();
  return docStorage({
    read: (gridId) => structuredClone(docs.get(gridId) ?? emptyDoc()),
    write: (gridId, doc) => {
      docs.set(gridId, structuredClone(doc));
    },
  });
}
