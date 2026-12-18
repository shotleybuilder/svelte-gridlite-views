/**
 * Focus helpers for the components (internal: not exported from the package).
 */

/** Svelte action: focus the element once it is mounted (replaces `autofocus`). */
export function focusOnMount(node: HTMLElement): void {
  queueMicrotask(() => node.focus());
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The elements inside `root` that Tab can reach, in document order. */
export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
}

/**
 * Keep Tab and Shift+Tab inside `root`: from the last element Tab goes to the
 * first, and from the first (or from outside) Shift+Tab goes to the last.
 * Call from a keydown handler; it acts only on Tab.
 */
export function trapTab(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== "Tab") return;
  const items = focusables(root);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement as HTMLElement | null;
  const inside = active !== null && root.contains(active);
  if (event.shiftKey && (!inside || active === first)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (!inside || active === last)) {
    event.preventDefault();
    first.focus();
  }
}

let counter = 0;

/** A unique id prefix per component instance. */
export function uid(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}
