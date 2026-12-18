import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/svelte";
import ViewSelector from "../lib/components/ViewSelector.svelte";
import ViewSidebar from "../lib/components/ViewSidebar.svelte";
import SaveViewModal from "../lib/components/SaveViewModal.svelte";
import { fakeStore, view } from "./fake-store.js";
import { config } from "./helpers.js";
import type { Writable } from "svelte/store";
import { tick } from "svelte";
import type { SavedView } from "../lib/types.js";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  globalThis.localStorage?.clear();
});

describe("ViewSelector", () => {
  it("shows the active view's name, and the list when opened", async () => {
    const a = view({ name: "Alpha" });
    const b = view({ name: "Beta" });
    const store = fakeStore([a, b]);
    store.activeViewId.set(a.id);
    render(ViewSelector, { viewStore: store });

    const trigger = screen.getByRole("button", { name: /Alpha/ });
    await fireEvent.click(trigger);
    expect(screen.getByPlaceholderText("Search views...")).toBeTruthy();
    expect(screen.getAllByText("Beta").length).toBeGreaterThan(0);
  });

  it("says Saved Views with no active view", () => {
    render(ViewSelector, { viewStore: fakeStore() });
    expect(screen.getByRole("button", { name: /Saved Views/ })).toBeTruthy();
  });
});

describe("ViewSidebar", () => {
  it("lists the grid's views", () => {
    render(ViewSidebar, {
      viewStore: fakeStore([view({ name: "Alpha" }), view({ name: "Beta" })]),
    });
    expect(screen.getAllByText("Alpha").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Beta").length).toBeGreaterThan(0);
  });
});

describe("SaveViewModal", () => {
  it("renders nothing while closed", () => {
    render(SaveViewModal, { viewStore: fakeStore(), config: config() });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("saves the entered name with the given config", async () => {
    const store = fakeStore();
    const cfg = config({ pageSize: 25 });
    render(SaveViewModal, { viewStore: store, open: true, config: cfg });
    expect(screen.getByRole("dialog")).toBeTruthy();

    await fireEvent.input(screen.getByLabelText(/Name/), {
      target: { value: "Mine" },
    });
    await fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await vi.waitFor(() =>
      expect(store.actions.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Mine", config: cfg }),
      ),
    );
  });
});

// ── #12: SaveViewModal (Design 1, 7) ─────────────────────────────

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function typeName(value: string, index = 0) {
  await fireEvent.input(screen.getAllByLabelText(/^Name/)[index], {
    target: { value },
  });
}

describe("SaveViewModal behaviour", () => {
  it("C1 Ctrl+Enter twice during a save saves once and fires save once", async () => {
    const store = fakeStore();
    const pending = deferred<ReturnType<typeof view>>();
    vi.mocked(store.actions.save).mockReturnValue(pending.promise);
    const onSave = vi.fn();
    render(SaveViewModal, {
      props: { viewStore: store, open: true, config: config() },
      events: { save: onSave },
    });
    await typeName("Mine");
    // Fired at the input, so it reaches the old and the new key handler
    const input = screen.getByLabelText(/^Name/);
    await fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    await fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    await vi.waitFor(() => expect(store.actions.save).toHaveBeenCalled());
    pending.resolve(view({ name: "Mine" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(store.actions.save).toHaveBeenCalledTimes(1);
  });

  it("C2 while saving, Escape, Cancel and the backdrop keep it open", async () => {
    const store = fakeStore();
    const pending = deferred<ReturnType<typeof view>>();
    vi.mocked(store.actions.save).mockReturnValue(pending.promise);
    render(SaveViewModal, {
      viewStore: store,
      open: true,
      config: config(),
    });
    await typeName("Mine");
    await fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await vi.waitFor(() => expect(store.actions.save).toHaveBeenCalled());

    await fireEvent.keyDown(screen.getByLabelText(/^Name/), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeNull();
    await fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog")).not.toBeNull();

    pending.resolve(view({ name: "Mine" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("C3 a rejected save shows the store's message", async () => {
    const store = fakeStore();
    vi.mocked(store.actions.save).mockRejectedValue(
      new Error("View limit reached (50 views per grid)"),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(SaveViewModal, { viewStore: store, open: true, config: config() });
    await typeName("Mine");
    await fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    expect(
      await screen.findByText("View limit reached (50 views per grid)"),
    ).toBeTruthy();
  });

  it("C4 focuses the name, traps Tab, and returns focus on close", async () => {
    const opener = document.createElement("button");
    opener.textContent = "Open";
    document.body.appendChild(opener);
    opener.focus();

    const { rerender } = render(SaveViewModal, {
      viewStore: fakeStore(),
      open: false,
      config: config(),
    });
    await rerender({ open: true });
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(/^Name/)),
    );

    await typeName("Mine");
    const save = screen.getByRole("button", { name: /^Save/ });
    save.focus();
    await fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByLabelText(/^Name/));

    await fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(save);

    await fireEvent.keyDown(window, { key: "Escape" });
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("C5 two mounted modals have distinct ids", () => {
    render(SaveViewModal, {
      viewStore: fakeStore(),
      open: true,
      config: config(),
    });
    render(SaveViewModal, {
      viewStore: fakeStore(),
      open: true,
      config: config(),
    });
    const inputs = screen.getAllByLabelText(/^Name/);
    expect(inputs).toHaveLength(2);
    expect(inputs[0].id).not.toBe(inputs[1].id);
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("C20 a failed store shows the error and disables Save", async () => {
    const store = fakeStore();
    (store.error as unknown as Writable<Error | null>).set(new Error("boom"));
    render(SaveViewModal, { viewStore: store, open: true, config: config() });
    await typeName("Mine");
    expect(screen.getByText("Saved views are unavailable: boom")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /^Save/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});

// ── #12: ViewSelector (Design 2, 7) ──────────────────────────────

async function openSelector() {
  await fireEvent.click(screen.getByRole("button", { name: /Saved Views/ }));
}

function searchInput() {
  return screen.getByPlaceholderText("Search views...");
}

/** The highlighted row's text: the new aria-current marker, or the old ring. */
function highlighted(): string | undefined {
  const el =
    document.querySelector('[aria-current="true"]') ??
    document.querySelector(".ring-2.ring-indigo-400");
  return el?.textContent?.trim();
}

describe("ViewSelector behaviour", () => {
  it("C6 fires viewSelected only for a loaded view, shows load errors, manages focus", async () => {
    const a = view({ name: "A" });
    const store = fakeStore([a]);
    const onSelected = vi.fn();
    render(ViewSelector, {
      props: { viewStore: store },
      events: { viewSelected: onSelected },
    });
    const trigger = screen.getByRole("button", { name: /Saved Views/ });
    await openSelector();
    await vi.waitFor(() => expect(document.activeElement).toBe(searchInput()));

    await fireEvent.click(screen.getByText("A"));
    expect(await screen.findByText("This view no longer exists")).toBeTruthy();
    expect(onSelected).not.toHaveBeenCalled();

    vi.mocked(store.actions.load).mockRejectedValueOnce(new Error("db gone"));
    await fireEvent.click(screen.getByText("A"));
    expect(await screen.findByText("db gone")).toBeTruthy();
    expect(onSelected).not.toHaveBeenCalled();

    await fireEvent.keyDown(window, { key: "Escape" });
    await vi.waitFor(() =>
      expect(screen.queryByPlaceholderText("Search views...")).toBeNull(),
    );
    expect(document.activeElement).toBe(trigger);
  });

  it("C7 Enter on a focused action button does not load the highlighted view", async () => {
    const a = view({ name: "A" });
    const store = fakeStore([a, view({ name: "B" })]);
    render(ViewSelector, { viewStore: store });
    await openSelector();
    await fireEvent.keyDown(searchInput(), { key: "ArrowDown" });
    expect(highlighted()).toContain("A");

    const del = screen.getAllByTitle("Delete")[0];
    del.focus();
    await fireEvent.keyDown(del, { key: "Enter" });
    expect(store.actions.load).not.toHaveBeenCalled();

    await fireEvent.keyDown(searchInput(), { key: "ArrowUp" });
    expect(highlighted()).toBeUndefined();
  });

  it("C8 the highlight follows the view when the list re-sorts", async () => {
    const a = view({ name: "A" });
    const store = fakeStore([a, view({ name: "B" })]);
    render(ViewSelector, { viewStore: store });
    await openSelector();
    await fireEvent.keyDown(searchInput(), { key: "ArrowDown" });
    expect(highlighted()).toContain("A");

    // A is renamed Z elsewhere: the list re-sorts to B, Z
    (store.savedViews as unknown as Writable<SavedView[]>).update((vs) =>
      vs.map((v) => (v.id === a.id ? { ...v, name: "Z" } : v)),
    );
    await tick();
    expect(highlighted()).toContain("Z");
  });

  it("C9 names its buttons and state; a refused rename keeps the input", async () => {
    const a = view({ name: "A" });
    const store = fakeStore([a, view({ name: "B" })]);
    vi.mocked(store.actions.rename).mockRejectedValue(
      new Error('A view named "B" already exists'),
    );
    render(ViewSelector, { viewStore: store });
    const trigger = screen.getByRole("button", { name: /Saved Views/ });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await openSelector();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: 'Delete "A"' })).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: 'Rename "A"' }));
    const input = screen.getByDisplayValue("A");
    await fireEvent.input(input, { target: { value: "B" } });
    await fireEvent.keyDown(input, { key: "Enter" });
    expect(
      await screen.findByText('A view named "B" already exists'),
    ).toBeTruthy();
    expect(screen.getByDisplayValue("B")).toBeTruthy();
  });

  it("C10 duplicate names fit 100 characters, skip taken names, show refusals", async () => {
    const long = view({ name: "x".repeat(98) });
    const store = fakeStore([long]);
    render(ViewSelector, { viewStore: store });
    await openSelector();
    await fireEvent.click(screen.getAllByTitle("Duplicate")[0]);
    await vi.waitFor(() => expect(store.actions.save).toHaveBeenCalled());
    const name1 = vi.mocked(store.actions.save).mock.calls[0][0].name;
    expect(name1.length).toBeLessThanOrEqual(100);
    expect(name1.endsWith(" (Copy)")).toBe(true);

    vi.mocked(store.actions.save).mockClear();
    vi.mocked(store.actions.nameExists).mockImplementation(async (n) =>
      n.endsWith(" (Copy)"),
    );
    await fireEvent.click(screen.getAllByTitle("Duplicate")[0]);
    await vi.waitFor(() => expect(store.actions.save).toHaveBeenCalled());
    expect(
      vi.mocked(store.actions.save).mock.calls[0][0].name.endsWith(" (Copy 2)"),
    ).toBe(true);

    vi.mocked(store.actions.save).mockClear();
    vi.mocked(store.actions.nameExists).mockResolvedValue(false);
    vi.mocked(store.actions.save).mockRejectedValue(
      new Error("View limit reached (50 views per grid)"),
    );
    vi.spyOn(window, "alert").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    await fireEvent.click(screen.getAllByTitle("Duplicate")[0]);
    expect(
      await screen.findByText("View limit reached (50 views per grid)"),
    ).toBeTruthy();
    expect(store.actions.save).toHaveBeenCalledTimes(1);
  });

  it("C20 a failed store shows the error and no lists", async () => {
    const store = fakeStore([view({ name: "A" })]);
    (store.error as unknown as Writable<Error | null>).set(new Error("boom"));
    render(ViewSelector, { viewStore: store });
    await openSelector();
    expect(screen.getByText("Saved views are unavailable: boom")).toBeTruthy();
    expect(screen.queryByText("A")).toBeNull();
  });
});
