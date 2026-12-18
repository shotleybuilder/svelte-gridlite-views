import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/svelte";
import ViewSelector from "../lib/components/ViewSelector.svelte";
import ViewSidebar from "../lib/components/ViewSidebar.svelte";
import SaveViewModal from "../lib/components/SaveViewModal.svelte";
import { fakeStore, view } from "./fake-store.js";
import { initViewStore } from "../lib/stores/view-store.js";
import { localStorageViewStorage } from "../lib/storage/local.js";
import { config } from "./helpers.js";
import { get, type Writable } from "svelte/store";
import { tick } from "svelte";
import type { SavedView, ViewGroup } from "../lib/types.js";

// Node's own localStorage global (undefined without --localstorage-file)
// hides jsdom's, so the tests get an in-memory one.
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubGlobal("localStorage", memoryStorage());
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

// ── #12: ViewSidebar state and errors (Design 3, 7) ──────────────

function group(over: Partial<ViewGroup> = {}): ViewGroup {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    gridId: "g",
    name: "G",
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
    ...over,
  };
}

function setViews(store: ReturnType<typeof fakeStore>, views: SavedView[]) {
  (store.savedViews as unknown as Writable<SavedView[]>).set(views);
}

describe("ViewSidebar state and errors", () => {
  it("C11 the count follows savedViews", async () => {
    const a = view({ name: "A" });
    const store = fakeStore([a]);
    render(ViewSidebar, { viewStore: store });
    await tick();
    expect(screen.getByText("1/50")).toBeTruthy();
    setViews(store, [a, view({ name: "B" })]);
    await tick();
    expect(screen.getByText("2/50")).toBeTruthy();
    expect(store.actions.getStorageStats).not.toHaveBeenCalled();
  });

  it("C12 a refused createGroup shows the message and keeps the input", async () => {
    const store = fakeStore();
    vi.mocked(store.groupActions.createGroup).mockRejectedValue(
      new Error('A group named "G" already exists'),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(ViewSidebar, { viewStore: store });
    await fireEvent.click(screen.getByTitle("New group"));
    const input = screen.getByPlaceholderText("Group name...");
    await fireEvent.input(input, { target: { value: "G" } });
    await fireEvent.keyDown(input, { key: "Enter" });
    expect(
      await screen.findByText('A group named "G" already exists'),
    ).toBeTruthy();
    expect(screen.getByPlaceholderText("Group name...")).toBeTruthy();
  });

  it("C13 fallback groups take no drops and offer no move controls", async () => {
    const a = view({ name: "A" });
    const store = fakeStore([a]);
    render(ViewSidebar, {
      viewStore: store,
      groups: [{ id: "p1", name: "P", sortOrder: 0 } as ViewGroup],
    });
    const row = screen.getByText("A").closest("li")!;
    await fireEvent.dragStart(row);
    await fireEvent.drop(screen.getByRole("group", { name: "P" }));
    expect(store.groupActions.moveViewToGroup).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: /^Move .* to group/ }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /^Move group/ })).toBeNull();
  });

  it("C14 sidebar state is kept per grid, reads the old key once, follows a swap", async () => {
    const a = view({ name: "A", gridId: "a" });
    const b = view({ name: "B", gridId: "b" });
    const storeA = fakeStore([a], [], "a");
    const storeB = fakeStore([b], [], "b");

    const one = render(ViewSidebar, { viewStore: storeA });
    await fireEvent.click(within(one.container).getByTitle("Pin"));
    expect(localStorage.getItem("view-sidebar-state:a")).toContain(a.id);
    expect(localStorage.getItem("view-sidebar-state:b")).toBeNull();
    one.unmount();

    // The old shared default key is read once by a grid with no state yet
    localStorage.clear();
    localStorage.setItem(
      "view-sidebar-state",
      JSON.stringify({ collapsedGroups: [], pinnedViews: [b.id] }),
    );
    const two = render(ViewSidebar, { viewStore: storeB });
    await tick();
    expect(within(two.container).getByText("Pinned")).toBeTruthy();
    expect(localStorage.getItem("view-sidebar-state:b")).toContain(b.id);
    two.unmount();

    // A swapped viewStore loads the new grid's state
    localStorage.clear();
    localStorage.setItem(
      "view-sidebar-state:b",
      JSON.stringify({ collapsedGroups: [], pinnedViews: [b.id] }),
    );
    const three = render(ViewSidebar, { viewStore: storeA });
    await tick();
    expect(within(three.container).queryByText("Pinned")).toBeNull();
    await three.rerender({ viewStore: storeB });
    await tick();
    expect(within(three.container).getByText("Pinned")).toBeTruthy();
  });

  it("C17 fires viewSelected only for a loaded view; shows load errors", async () => {
    const store = fakeStore([view({ name: "A" })]);
    const onSelected = vi.fn();
    render(ViewSidebar, {
      props: { viewStore: store },
      events: { viewSelected: onSelected },
    });
    await fireEvent.click(screen.getByText("A"));
    await tick();
    expect(onSelected).not.toHaveBeenCalled();
    expect(await screen.findByText("This view no longer exists")).toBeTruthy();

    vi.mocked(store.actions.load).mockRejectedValueOnce(new Error("db gone"));
    await fireEvent.click(screen.getByText("A"));
    expect(await screen.findByText("db gone")).toBeTruthy();
  });

  it("C18 fires deleteView, pin and groupRenamed with their details", async () => {
    const g = group({ name: "G" });
    const a = view({ name: "A", groupId: g.id });
    const store = fakeStore([a], [g]);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const onDelete = vi.fn();
    const onPin = vi.fn();
    const onGroupRenamed = vi.fn();
    render(ViewSidebar, {
      props: { viewStore: store },
      events: {
        deleteView: onDelete,
        pin: onPin,
        groupRenamed: onGroupRenamed,
      },
    });
    await fireEvent.click(screen.getByTitle("Pin"));
    expect(onPin.mock.calls[0][0].detail).toEqual({ view: a, isPinned: true });

    await fireEvent.click(screen.getByTitle("Delete"));
    await vi.waitFor(() => expect(onDelete).toHaveBeenCalled());
    expect(onDelete.mock.calls[0][0].detail).toEqual({ id: a.id });

    await fireEvent.click(screen.getByTitle("Rename group"));
    const input = screen.getByDisplayValue("G");
    await fireEvent.input(input, { target: { value: "H" } });
    await fireEvent.keyDown(input, { key: "Enter" });
    await vi.waitFor(() => expect(onGroupRenamed).toHaveBeenCalled());
    expect(onGroupRenamed.mock.calls[0][0].detail).toEqual({
      id: g.id,
      name: "H",
    });
  });

  it("C19 refusals keep inputs open; failed actions show and then clear", async () => {
    const g1 = group({ name: "G1", sortOrder: 0 });
    const g2 = group({ name: "G2", sortOrder: 1 });
    const a = view({ name: "A", groupId: g1.id });
    const store = fakeStore([a], [g1, g2]);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(ViewSidebar, { viewStore: store });

    // A refused view rename keeps its input
    vi.mocked(store.actions.rename).mockRejectedValueOnce(
      new Error('A view named "B" already exists'),
    );
    await fireEvent.click(screen.getByTitle("Rename"));
    let input = screen.getByDisplayValue("A");
    await fireEvent.input(input, { target: { value: "B" } });
    await fireEvent.keyDown(input, { key: "Enter" });
    expect(
      await screen.findByText('A view named "B" already exists'),
    ).toBeTruthy();
    expect(screen.getByDisplayValue("B")).toBeTruthy();
    await fireEvent.keyDown(screen.getByDisplayValue("B"), { key: "Escape" });

    // A refused group rename keeps its input
    vi.mocked(store.groupActions.renameGroup).mockRejectedValueOnce(
      new Error('A group named "G2" already exists'),
    );
    await fireEvent.click(screen.getAllByTitle("Rename group")[0]);
    input = screen.getByDisplayValue("G1");
    await fireEvent.input(input, { target: { value: "G2" } });
    await fireEvent.keyDown(input, { key: "Enter" });
    expect(
      await screen.findByText('A group named "G2" already exists'),
    ).toBeTruthy();
    expect(screen.getByDisplayValue("G2")).toBeTruthy();
    await fireEvent.keyDown(screen.getByDisplayValue("G2"), { key: "Escape" });

    // Delete, set default, move and reorder failures show their message
    vi.mocked(store.actions.delete).mockRejectedValueOnce(
      new Error("no delete"),
    );
    await fireEvent.click(screen.getByTitle("Delete"));
    expect(await screen.findByText("no delete")).toBeTruthy();

    vi.mocked(store.actions.setDefaultView).mockRejectedValueOnce(
      new Error("no default"),
    );
    await fireEvent.click(screen.getByTitle("Set as default"));
    expect(await screen.findByText("no default")).toBeTruthy();
    expect(screen.queryByText("no delete")).toBeNull();

    vi.mocked(store.groupActions.moveViewToGroup).mockRejectedValueOnce(
      new Error("no move"),
    );
    await fireEvent.dragStart(screen.getByText("A").closest("li")!);
    await fireEvent.drop(screen.getByRole("group", { name: "G2" }));
    expect(await screen.findByText("no move")).toBeTruthy();

    vi.mocked(store.groupActions.reorderGroups).mockRejectedValueOnce(
      new Error("no reorder"),
    );
    const headers = document.querySelectorAll(".group-toggle");
    await fireEvent.dragStart(headers[1]);
    await fireEvent.drop(screen.getByRole("group", { name: "G1" }));
    expect(await screen.findByText("no reorder")).toBeTruthy();
  });

  it("C20 a failed store shows the error, no count and no lists", async () => {
    const store = fakeStore([view({ name: "A" })]);
    (store.error as unknown as Writable<Error | null>).set(new Error("boom"));
    render(ViewSidebar, { viewStore: store });
    await tick();
    expect(screen.getByText("Saved views are unavailable: boom")).toBeTruthy();
    expect(screen.queryByText(/\/50$/)).toBeNull();
    expect(screen.queryByText("A")).toBeNull();
  });
});

// ── #12: ViewSidebar keyboard and names (Design 4) ───────────────

describe("ViewSidebar keyboard", () => {
  function twoGroups() {
    const g1 = group({ name: "G1", sortOrder: 0 });
    const g2 = group({ name: "G2", sortOrder: 1 });
    const a = view({ name: "A", groupId: g1.id });
    return { g1, g2, a, store: fakeStore([a], [g1, g2]) };
  }

  it("C15 the group toggle is a button with aria-expanded; Enter on Rename doesn't toggle", async () => {
    const { store } = twoGroups();
    render(ViewSidebar, { viewStore: store });
    const toggle = within(screen.getByRole("group", { name: "G1" }))
      .getAllByRole("button")
      .find((b) => b.hasAttribute("aria-expanded"));
    expect(toggle?.tagName).toBe("BUTTON");
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");

    const rename = screen.getByRole("button", { name: 'Rename group "G1"' });
    rename.focus();
    await fireEvent.keyDown(rename, { key: "Enter" });
    expect(screen.getByText("A")).toBeTruthy();
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");

    await fireEvent.click(toggle!);
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
  });

  it("C16 moves a view and reorders groups without dragging", async () => {
    const { g1, g2, a, store } = twoGroups();
    const onMoved = vi.fn();
    render(ViewSidebar, {
      props: { viewStore: store },
      events: { viewMoved: onMoved },
    });

    const move = screen.getByRole("button", { name: 'Move "A" to group' });
    await fireEvent.click(move);
    expect(move.getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByRole("group", { name: 'Move "A" to' });
    expect(within(menu).queryByRole("button", { name: "G1" })).toBeNull();
    expect(
      within(menu).getByRole("button", { name: "Ungrouped" }),
    ).toBeTruthy();
    await fireEvent.click(within(menu).getByRole("button", { name: "G2" }));
    await vi.waitFor(() =>
      expect(store.groupActions.moveViewToGroup).toHaveBeenCalledWith(
        a.id,
        g2.id,
      ),
    );
    expect(onMoved.mock.calls[0][0].detail).toEqual({
      viewId: a.id,
      groupId: g2.id,
    });

    await fireEvent.click(move);
    await fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("group", { name: 'Move "A" to' })).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(move));

    const up1 = screen.getByRole("button", { name: 'Move group "G1" up' });
    const down2 = screen.getByRole("button", { name: 'Move group "G2" down' });
    expect((up1 as HTMLButtonElement).disabled).toBe(true);
    expect((down2 as HTMLButtonElement).disabled).toBe(true);
    await fireEvent.click(
      screen.getByRole("button", { name: 'Move group "G1" down' }),
    );
    await vi.waitFor(() =>
      expect(store.groupActions.reorderGroups).toHaveBeenCalledWith([
        g2.id,
        g1.id,
      ]),
    );
  });
});

// #6: the sidebar works unchanged over a real localStorage-backed store.
describe("ViewSidebar over localStorageViewStorage", () => {
  it("S11 creates a group, moves a view into it, and keeps both after a remount", async () => {
    const first = initViewStore(localStorageViewStorage(), "s11");
    await first.actions.waitForReady();
    const a = await first.actions.save({ name: "A", config: config() });
    const { unmount } = render(ViewSidebar, { viewStore: first });

    await fireEvent.click(screen.getByTitle("New group"));
    const input = screen.getByPlaceholderText("Group name...");
    await fireEvent.input(input, { target: { value: "Team" } });
    await fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByRole("group", { name: "Team" });

    await fireEvent.click(
      screen.getByRole("button", { name: 'Move "A" to group' }),
    );
    const menu = screen.getByRole("group", { name: 'Move "A" to' });
    await fireEvent.click(within(menu).getByRole("button", { name: "Team" }));
    const team = get(first.savedGroups)[0];
    await vi.waitFor(() =>
      expect(get(first.savedViews)[0].groupId).toBe(team.id),
    );
    unmount();
    await first.destroy();

    const second = initViewStore(localStorageViewStorage(), "s11");
    await second.actions.waitForReady();
    render(ViewSidebar, { viewStore: second });
    expect(get(second.savedViews)).toMatchObject([
      { id: a.id, groupId: team.id },
    ]);
    const teamGroup = await screen.findByRole("group", { name: "Team" });
    expect(within(teamGroup).getByText("A")).toBeTruthy();
    await fireEvent.click(
      screen.getByRole("button", { name: 'Move "A" to group' }),
    );
    const again = screen.getByRole("group", { name: 'Move "A" to' });
    expect(
      within(again).getByRole("button", { name: "Ungrouped" }),
    ).toBeTruthy();
    expect(within(again).queryByRole("button", { name: "Team" })).toBeNull();
    await second.destroy();
  });
});
