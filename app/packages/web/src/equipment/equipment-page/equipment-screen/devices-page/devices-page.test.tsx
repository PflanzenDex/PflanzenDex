// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  changeServer,
  row,
  showEquipment,
  where,
} from "../device-page/change-server/change-server.test-helpers";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const TAB = "/collection?view=equipment";
const COSTS = `${TAB}&sheet=costs`;
const LIST = "/collection/devices";
const UNPRICED = `${LIST}?tab=unpriced`;

const PRICED = row({ id: "p1", name: "Stecklingslampe", priceEur: 59 });
const SOIL = row({ id: "u1", type: "Substrate", name: "Erde", status: null });
const PUMP = row({ id: "u2", type: "Pump", name: "Pumpe" });

/** The row that leads to the list, inside the sheet "Kosten": the tile behind it names the gap too. */
const unpricedRow = async () =>
  within(await screen.findByRole("dialog", { name: "Kosten" })).findByRole("link", {
    name: /ohne Preis$/,
  });

const added = () => screen.getAllByRole("button", { name: "Gerät erfassen" });
/** The page with its list: its bar stands before that, and its "+" waits inactive until the list is there (SG-BTN-05). */
const page = async () => {
  const region = await screen.findByRole("region", { name: "Geräte" });
  await waitFor(() => expect(added().map((b) => b.hasAttribute("disabled"))).not.toContain(true));
  return region;
};
/** The devices on the page, by the names of their links. */
const links = async () =>
  within(await page())
    .queryAllByRole("link")
    .map((a) => a.textContent ?? "");
const segment = (name: string) =>
  within(screen.getByRole("group", { name: "Filter" })).getByRole("button", { name });
const back = () => screen.getByRole("button", { name: "Zurück zur Sammlung" });
/** The chevron of a device page, which names the list it leads to (SG-HEAD-04). */
const toList = () => screen.getByRole("button", { name: "Zurück zu Geräte" });

describe("US-QS-32 · US-EQU-01 the list 'Geräte' is a page of its own, not a sheet (SG-NAV-04)", () => {
  it("US-QS-32 · SG-HEAD-04 the page has the title 'Geräte', every record and the way back to the Sammlung", async () => {
    changeServer([PRICED, SOIL, PUMP]);
    const user = userEvent.setup();
    showEquipment(LIST);
    const list = await page();
    expect(within(list).getByRole("heading", { level: 1, name: "Geräte" })).toBeTruthy();
    expect(await links()).toHaveLength(3);
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(back());
    expect(where()).toBe(TAB);
  });

  it("US-QS-32 · SG-NAV-05 a device opens above the list, and Back returns to the list with its filter", async () => {
    changeServer([PRICED, SOIL, PUMP]);
    const user = userEvent.setup();
    showEquipment(UNPRICED);
    await user.click(within(await page()).getByRole("link", { name: /Pumpe/ }));
    await screen.findByRole("region", { name: "Pumpe" });
    expect(where()).toBe("/collection/device/u2");
    await user.click(toList());
    await page();
    expect(where()).toBe(UNPRICED);
  });

  it("US-EQU-01 · P-09 without a device the page says so and opens 'Neues Gerät' over itself", async () => {
    changeServer([]);
    const user = userEvent.setup();
    showEquipment(LIST);
    const list = await page();
    expect(list.textContent).toContain("Noch kein Gerät erfasst.");
    expect(screen.queryByRole("group", { name: "Filter" })).toBeNull();
    // An empty list has no heading and no "+": the action of its empty section is the only one (SG-LIST-02, SG-LIST-08).
    expect(within(list).queryByRole("heading", { level: 2 })).toBeNull();
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Gerät erfassen" })).toHaveLength(1),
    );
    await user.click(within(list).getByRole("button", { name: "Gerät erfassen" }));
    expect(await screen.findByRole("dialog", { name: "Neues Gerät" })).toBeTruthy();
    expect(where()).toBe(`${LIST}?sheet=new`);
  });
});

describe("US-QS-32 · SG-HEAD-05 the bar and the count of the page 'Geräte' (issue 3070)", () => {
  it("US-QS-32 · SG-HEAD-05 the one add action is the '+' of the page's bar, and it opens 'Neues Gerät'", async () => {
    changeServer([PRICED, SOIL]);
    const user = userEvent.setup();
    showEquipment(LIST);
    await page();
    expect(added()).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Gerät erfassen" }));
    expect(await screen.findByRole("dialog", { name: "Neues Gerät" })).toBeTruthy();
    expect(where()).toBe(`${LIST}?sheet=new`);
  });

  it("US-QS-32 · SG-STATE-02 while the list loads, its bar already holds the title, the way back and the inactive '+'", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    showEquipment(LIST);
    expect(screen.getByRole("heading", { level: 1, name: "Geräte" })).toBeTruthy();
    expect(back()).toBeTruthy();
    expect(added()).toHaveLength(1);
    expect(added()[0]).toHaveProperty("disabled", true);
  });

  it("US-QS-32 · SG-STATE-02 a failed load keeps the bar as it was, under one main heading", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
    showEquipment(LIST);
    await screen.findByRole("button", { name: "Erneut versuchen" }, { timeout: 5000 });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(back()).toBeTruthy();
    expect(added()[0]).toHaveProperty("disabled", true);
  });

  it("US-QS-32 · SG-LIST-08 the count heads the list; with the price filter its segments carry the counts", async () => {
    changeServer([PRICED]);
    showEquipment(LIST);
    const list = await page();
    expect(
      await within(list).findByRole("heading", { level: 2, name: "Alle · 1\u00a0Gerät" }),
    ).toBeTruthy();
    cleanup();
    changeServer([PRICED, PUMP]);
    showEquipment(LIST);
    await page();
    expect(await screen.findByRole("group", { name: "Filter" })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });
});

describe("US-EQU-09 'Ohne Preis' is the filtered state of the page 'Geräte'", () => {
  it("US-EQU-09 the row '2 Geräte ohne Preis' opens the page with exactly those records", async () => {
    changeServer([PRICED, SOIL, PUMP]);
    const user = userEvent.setup();
    showEquipment(COSTS);
    await user.click(await unpricedRow());
    expect(where()).toBe(UNPRICED);
    const shown = await links();
    expect(shown).toHaveLength(2);
    expect(shown.join(" ")).toContain("Erde");
    expect(shown.join(" ")).toContain("Pumpe");
    expect(shown.join(" ")).not.toContain("Stecklingslampe");
    expect(segment("Ohne Preis (2)").getAttribute("aria-pressed")).toBe("true");
  });

  it("US-EQU-09 one record without a price is the same page with one record", async () => {
    changeServer([PRICED, PUMP]);
    showEquipment(UNPRICED);
    const shown = await links();
    expect(shown).toHaveLength(1);
    expect(shown[0]).toContain("Pumpe");
  });

  it("US-EQU-09 · SG-NAV-05 changing the filter replaces the entry, so one Back leads where the keeper came from", async () => {
    changeServer([PRICED, SOIL, PUMP]);
    const user = userEvent.setup();
    showEquipment(COSTS);
    await user.click(await unpricedRow());
    await page();
    await user.click(segment("Alle (3)"));
    expect(where()).toBe(LIST);
    expect(await links()).toHaveLength(3);
    await user.click(segment("Ohne Preis (2)"));
    expect(where()).toBe(UNPRICED);
    await user.click(back());
    await waitFor(() => expect(where()).toBe(COSTS));
    expect(await screen.findByRole("dialog", { name: "Kosten" })).toBeTruthy();
  });

  it("US-QS-32 · SG-SEARCH-03 no filter stands above the list while every record has a price", async () => {
    changeServer([PRICED]);
    showEquipment(LIST);
    expect(await links()).toHaveLength(1);
    expect(screen.queryByRole("group", { name: "Filter" })).toBeNull();
  });

  it("US-EQU-09 · US-QS-32 entering the price on the device page and going back ends on a line, not a blank", async () => {
    changeServer([PRICED, PUMP]);
    const user = userEvent.setup();
    showEquipment(COSTS);
    await user.click(await unpricedRow());
    await user.click(within(await page()).getByRole("link", { name: /Pumpe/ }));
    await screen.findByRole("region", { name: "Pumpe" });
    expect(where()).toBe("/collection/device/u2");
    await user.click(screen.getByRole("button", { name: "Bearbeiten" }));
    const form = await screen.findByRole("dialog", { name: "Gerät bearbeiten" });
    await user.type(within(form).getByLabelText("Preis (optional)"), "25");
    await user.click(within(form).getByRole("button", { name: "Gerät sichern" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(toList());
    expect(where()).toBe(UNPRICED);
    const list = await page();
    await waitFor(() => expect(list.textContent).toContain("Alle Geräte haben einen Preis."));
    expect(await links()).toHaveLength(0);
    await user.click(within(list).getByRole("button", { name: "Fertig" }));
    await waitFor(() => expect(where()).toBe(COSTS));
    const costs = await screen.findByRole("dialog", { name: "Kosten" });
    expect(within(costs).queryByRole("link", { name: /ohne Preis$/ })).toBeNull();
  });
});
