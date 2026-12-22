// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  changeServer,
  row,
  showEquipment,
  where,
} from "../../device-page/change-server/change-server.test-helpers";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const COSTS = "/collection?view=equipment&sheet=costs";
const UNPRICED = "/collection?view=equipment&sheet=items&tab=unpriced";

const PRICED = row({ id: "p1", name: "Stecklingslampe", priceEur: 59 });
const SOIL = row({ id: "u1", type: "Substrate", name: "Erde", status: null });
const PUMP = row({ id: "u2", type: "Pump", name: "Pumpe" });

/** The row that leads to the list, inside the sheet "Kosten": the tile behind it names the gap too. */
const unpricedRow = async () =>
  within(await screen.findByRole("dialog", { name: "Kosten" })).findByRole("button", {
    name: /ohne Preis$/,
  });

/** The links of the devices in the layer `title`, by their names. */
const linksIn = async (title: string) =>
  within(await screen.findByRole("dialog", { name: title }))
    .queryAllByRole("link")
    .map((a) => a.textContent ?? "");

describe("US-EQU-09 the records without a price", () => {
  it("US-EQU-09 the row '2 Geräte ohne Preis' opens the list with exactly those records", async () => {
    changeServer([PRICED, SOIL, PUMP]);
    const user = userEvent.setup();
    showEquipment(COSTS);
    await user.click(await unpricedRow());
    expect(where()).toBe(UNPRICED);
    const links = await linksIn("Ohne Preis");
    expect(links).toHaveLength(2);
    expect(links.join(" ")).toContain("Erde");
    expect(links.join(" ")).toContain("Pumpe");
    expect(links.join(" ")).not.toContain("Stecklingslampe");
  });

  it("US-EQU-09 one record without a price is the same list with one record", async () => {
    changeServer([PRICED, PUMP]);
    showEquipment(UNPRICED);
    const links = await linksIn("Ohne Preis");
    expect(links).toHaveLength(1);
    expect(links[0]).toContain("Pumpe");
  });

  it("US-EQU-09 the list 'Geräte' of the tile still shows every record", async () => {
    changeServer([PRICED, SOIL, PUMP]);
    showEquipment("/collection?view=equipment&sheet=items");
    expect(await linksIn("Geräte")).toHaveLength(3);
  });

  it("US-EQU-09 · US-QS-32 entering the price on the device page and going back ends on a line, not a blank", async () => {
    changeServer([PRICED, PUMP]);
    const user = userEvent.setup();
    showEquipment(COSTS);
    await user.click(await unpricedRow());
    await user.click(
      within(await screen.findByRole("dialog", { name: "Ohne Preis" })).getByRole("link", {
        name: /Pumpe/,
      }),
    );
    await screen.findByRole("region", { name: "Pumpe" });
    expect(where()).toBe("/collection/device/u2");
    await user.click(screen.getByRole("button", { name: "Bearbeiten" }));
    const form = await screen.findByRole("dialog", { name: "Gerät bearbeiten" });
    await user.type(within(form).getByLabelText("Preis (optional)"), "25");
    await user.click(within(form).getByRole("button", { name: "Gerät sichern" }));
    await waitFor(() => expect(where()).toBe("/collection/device/u2"));
    await user.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(where()).toBe(UNPRICED);
    const list = await screen.findByRole("dialog", { name: "Ohne Preis" });
    await waitFor(() => expect(list.textContent).toContain("Alle Geräte haben einen Preis."));
    expect(within(list).queryAllByRole("link")).toHaveLength(0);
    await user.click(within(list).getByRole("button", { name: "Fertig" }));
    await waitFor(() => expect(where()).toBe(COSTS));
    const costs = await screen.findByRole("dialog", { name: "Kosten" });
    expect(within(costs).queryByRole("button", { name: /ohne Preis$/ })).toBeNull();
  });
});
