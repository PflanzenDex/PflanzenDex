// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  changeServer,
  row,
  showEquipment,
  where,
  type Row,
} from "../../device-page/change-server/change-server.test-helpers";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { plain } from "@/shared/testing/plain-text";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The row "Kosten" of the equipment as a keeper reads it, once the data has loaded. */
async function costsRow(rows: readonly Row[]) {
  changeServer(rows);
  showEquipment("/collection?view=equipment");
  const link = await screen.findByRole("link", { name: /^Kosten/ });
  return plain(link.textContent).replace(/\s+/g, " ").trim();
}

const priced = (id: string, priceEur: number) => row({ id, name: id, type: "Other", priceEur });
const unpriced = (id: string) => row({ id, name: id, type: "Other" });

describe("US-EQU-09 the tile 'Kosten'", () => {
  it("US-EQU-09 reads the sum and, under it, how many records have no price", async () => {
    expect(
      await costsRow([priced("a", 500), priced("b", 19.08), unpriced("c"), unpriced("d")]),
    ).toBe("Kosten 519,08 € 2 ohne Preis");
  });

  it("US-EQU-09 reads the plain sum when every price is known", async () => {
    expect(await costsRow([priced("a", 500), priced("b", 19.08)])).toBe("Kosten 519,08 €");
  });

  it("US-EQU-09 reads 'unbekannt' alone when no price is known (P-08)", async () => {
    expect(await costsRow([unpriced("a"), unpriced("b")])).toBe("Kosten unbekannt");
  });
});

describe("US-QS-32 · SG-NAV-04 every row of the equipment opens a page of its own", () => {
  it.each([
    ["Kosten", "/collection/costs"],
    ["Bedarf", "/collection/needs"],
    ["Lampen und Zonen", "/collection/lamps"],
    ["Sensoren", "/collection/sensors"],
    ["Geräte-Wünsche", "/collection/equipment-wishes"],
    ["Substrat", "/collection/substrate"],
  ])(
    "US-QS-32 · SG-NAV-04 '%s' is a link to %s, a page with one h1 and the chevron; Back returns to the rows and focus to the row",
    async (title, path) => {
      changeServer([priced("a", 5)]);
      const user = userEvent.setup();
      showEquipment("/collection?view=equipment", <RouteFocus titleOf={() => "PflanzenDéx"} />);
      const startsWithTitle = (name: string) => name.startsWith(title);
      const row = await screen.findByRole("link", { name: startsWithTitle });
      expect(row.getAttribute("href")).toBe(path);
      await user.click(row);
      const page = await screen.findByRole("region", { name: title });
      expect(where()).toBe(path);
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(within(page).getByRole("heading", { level: 1, name: title })).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
      await user.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
      await waitFor(() => expect(where()).toBe("/collection?view=equipment"));
      const back = await screen.findByRole("link", { name: startsWithTitle });
      await waitFor(() => expect(document.activeElement).toBe(back));
    },
  );
});
