// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  changeServer,
  row,
  showEquipment,
  type Row,
} from "../../device-page/change-server/change-server.test-helpers";
import { plain } from "@/shared/testing/plain-text";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The row "Kosten" of the equipment as a keeper reads it, once the data has loaded. */
async function costsRow(rows: readonly Row[]) {
  changeServer(rows);
  showEquipment("/collection?view=equipment");
  const button = await screen.findByRole("button", { name: /^Kosten/ });
  return plain(button.textContent).replace(/\s+/g, " ").trim();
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
