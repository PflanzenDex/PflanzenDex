import { describe, expect, it } from "vitest";
import { MCP_TOOLS } from "../..";

// US-KI-12, US-POK-13: the tool answers with the app's own cards, so what a card carries is what the tool releases (KI-R10).
describe("US-KI-12 US-POK-13 the tool list_pokedex_cards names the GBIF species key of a card", () => {
  it("US-POK-13 the description says that natureRarity.gbifKey is the number of the GBIF species page and null when unknown", () => {
    const tool = MCP_TOOLS.find((t) => t.name === "list_pokedex_cards");
    expect(tool?.description).toContain("natureRarity.gbifKey");
    expect(tool?.description).toContain("GBIF species key");
    expect(tool?.description).toContain("null means unknown");
  });
});
