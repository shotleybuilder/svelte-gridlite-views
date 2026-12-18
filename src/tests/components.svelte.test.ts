import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/svelte";
import ViewSelector from "../lib/components/ViewSelector.svelte";
import ViewSidebar from "../lib/components/ViewSidebar.svelte";
import SaveViewModal from "../lib/components/SaveViewModal.svelte";
import { fakeStore, view } from "./fake-store.js";
import { config } from "./helpers.js";
import type { Writable } from "svelte/store";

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
