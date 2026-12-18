/**
 * Theme tokens (#5): source scans over the three components. jsdom doesn't
 * apply scoped CSS, so these pin the rules the styles must follow; the look
 * itself is checked by eye in the demo (light and ?theme=dark).
 */

import { describe, it, expect } from "vitest";

const COMPONENTS = ["SaveViewModal", "ViewSelector", "ViewSidebar"] as const;

const SOURCES = import.meta.glob<string>("../lib/components/*.svelte", {
  query: "?raw",
  import: "default",
  eager: true,
});

function source(name: string): string {
  const text = SOURCES[`../lib/components/${name}.svelte`];
  if (!text) throw new Error(`No source for ${name}`);
  return text;
}

/**
 * svelte-gridlite-kit's colour tokens, copied from its light palette
 * (packages/core/src/lib/styles/gridlite.css, `.gridlite-light`).
 */
const KIT_TOKENS = new Set([
  "--gl-bg",
  "--gl-bg-subtle",
  "--gl-bg-muted",
  "--gl-bg-emphasis",
  "--gl-text",
  "--gl-text-secondary",
  "--gl-text-muted",
  "--gl-text-subtle",
  "--gl-border",
  "--gl-border-strong",
  "--gl-accent",
  "--gl-accent-hover",
  "--gl-accent-soft",
  "--gl-accent-border",
  "--gl-on-accent",
  "--gl-focus-ring",
  "--gl-danger",
  "--gl-danger-soft",
  "--gl-danger-border",
  "--gl-success",
  "--gl-success-soft",
  "--gl-warning",
  "--gl-warning-soft",
  "--gl-highlight",
]);

/** ViewSidebar's own colour variables from 0.2.x: deprecated aliases now. */
const SIDEBAR_ALIASES = [
  "--badge-bg",
  "--badge-text",
  "--confirm-color",
  "--delete-color",
  "--drop-target-bg",
  "--drop-target-border",
  "--error-bg",
  "--error-border",
  "--error-color",
  "--focus-color",
  "--focus-ring",
  "--hover-bg",
  "--input-bg",
  "--input-border",
  "--modified-color",
  "--pin-color",
  "--scrollbar-thumb",
  "--scrollbar-thumb-hover",
  "--selected-bg",
  "--selected-text",
  "--sidebar-bg",
  "--sidebar-border",
  "--text-muted",
  "--text-primary",
  "--text-secondary",
];

/** A Tailwind utility, optionally behind variants such as `hover:`. */
const TAILWIND =
  /^(?:[a-z-]+:)*-?(?:bg|text|border|ring|p[xytblr]?|m[xytblr]?|gap|rounded|shadow|w|h|min-w|max-w|min-h|max-h|inset|top|left|right|bottom|z|space-[xy]|opacity|animate|items|justify|font|leading|tracking|overflow|divide|outline|resize|whitespace|cursor|transition|duration|translate|rotate|origin|self|grid|col|row)-[\w./[\]-]+$|^(?:[a-z-]+:)*(?:flex|inline-flex|block|inline-block|hidden|fixed|absolute|relative|sticky|truncate|uppercase|italic|underline|group|sr-only|grow|shrink-0|flex-1)$/;

/** Every class name a component's markup can set. */
function classNames(text: string): string[] {
  const names: string[] = [];
  for (const m of text.matchAll(/\bclass="([^"]*)"/g)) {
    // Drop {expressions}, keeping the string literals inside them.
    const value = m[1].replace(/\{([^}]*)\}/g, (_, expr: string) =>
      [...expr.matchAll(/'([^']*)'|"([^"]*)"|`([^`]*)`/g)]
        .map((q) => q[1] ?? q[2] ?? q[3])
        .join(" "),
    );
    names.push(...value.split(/\s+/).filter(Boolean));
  }
  for (const m of text.matchAll(/\bclass:([\w-]+)/g)) names.push(m[1]);
  return names;
}

/** Colour literals with their offsets. */
function colours(text: string): Array<{ colour: string; at: number }> {
  return [...text.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g)].map((m) => ({
    colour: m[0],
    at: m.index!,
  }));
}

/** Black with alpha: the scrim and the shadows, the same on both themes. */
const ALLOWED = /^rgb\(0 0 0 \/ [\d.]+\)$|^rgba\(0,\s*0,\s*0,\s*[\d.]+\)$/;

describe("theme tokens (#5)", () => {
  it.each(COMPONENTS)("T1 %s uses no Tailwind utility classes", (name) => {
    const tailwind = classNames(source(name)).filter((c) => TAILWIND.test(c));
    expect(tailwind).toEqual([]);
  });

  it.each(COMPONENTS)(
    "T2 %s: every colour is a var() fallback (or black-alpha)",
    (name) => {
      const text = source(name);
      const bare = colours(text)
        .filter(({ colour }) => !ALLOWED.test(colour))
        .filter(({ at }) => !/var\(--[\w-]+,\s*$/.test(text.slice(at - 80, at)))
        .map(({ colour, at }) => {
          const line = text.slice(0, at).split("\n").length;
          return `${line}: ${colour}`;
        });
      expect(bare).toEqual([]);
    },
  );

  it.each(COMPONENTS)("T3 %s reads only the kit's --gl-* names", (name) => {
    const used = [...source(name).matchAll(/var\((--gl-[\w-]+)/g)].map(
      (m) => m[1],
    );
    expect(used.filter((t) => !KIT_TOKENS.has(t))).toEqual([]);
  });

  it("T3b each component reads the kit's tokens", () => {
    for (const name of COMPONENTS) {
      expect(source(name)).toMatch(/var\(--gl-bg[,)]/);
    }
  });

  it.each(SIDEBAR_ALIASES)(
    "T4 ViewSidebar still reads %s, in front of a --gl-* token",
    (alias) => {
      const text = source("ViewSidebar");
      const uses = [
        ...text.matchAll(new RegExp(`var\\(${alias},([^;]*)`, "g")),
      ];
      expect(uses.length).toBeGreaterThan(0);
      for (const use of uses) {
        expect(use[1].trim()).toMatch(/^var\(--gl-[\w-]+,/);
      }
    },
  );
});
