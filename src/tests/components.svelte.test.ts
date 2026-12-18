import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/svelte";
import ViewSelector from "../lib/components/ViewSelector.svelte";
import ViewSidebar from "../lib/components/ViewSidebar.svelte";
import SaveViewModal from "../lib/components/SaveViewModal.svelte";
import { fakeStore, view } from "./fake-store.js";
import { config } from "./helpers.js";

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
