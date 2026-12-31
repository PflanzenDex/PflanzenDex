import { beforeEach, describe, expect, it, vi } from "vitest";
import { friendCollection, friendView, sharedSpeciesCount, sharingPreview } from "../index";
import { InMemoryFacts, InMemoryPrivacy, InMemorySharing } from "../test-helpers";
import type { SharedVariegationEvent } from "../types";

// US-VAR-07, US-SOZ-04 (owner decision 2026-12-31): friends see the type and date of each event of a shared plant only.
const S1 = "s1";
const S2 = "s2";
const fact = (id: string, name: string) => ({
  id,
  speciesLatin: "Monstera deliciosa",
  speciesGerman: null,
  name,
  caughtAt: null,
  isCutting: false,
  variegated: true as const,
});
const facts = { [S1]: fact(S1, "Am Fenster"), [S2]: fact(S2, "Im Regal") };
// The port answers more than the type allows on purpose: the projection has to drop it (P-05).
const logged = [
  { type: "reverted_green_leaf", date: "2026-11-02", note: "secret", photo: "x.webp" },
  { type: "variegated_leaf", date: "2026-10-01", note: "secret", photo: null },
] as unknown as readonly SharedVariegationEvent[];

let sharing: InMemorySharing;
let privacy: InMemoryPrivacy;
const of = vi.fn(async () => new Map([[S1, logged]]));
const deps = () => ({ sharing, privacy, facts: new InMemoryFacts(facts), variegation: { of } });

beforeEach(async () => {
  of.mockClear();
  sharing = new InMemorySharing();
  privacy = new InMemoryPrivacy();
  sharing.friends.add("ben>anna");
  await sharing.setMany("anna", [S1, S2], true, false);
});

const EXPECTED = [
  { type: "reverted_green_leaf", date: "2026-11-02" },
  { type: "variegated_leaf", date: "2026-10-01" },
];

describe("US-VAR-07 what a friend sees of the variegation events (US-SOZ-04)", () => {
  it("US-VAR-07 gives type and date of each event and nothing else", async () => {
    const { specimens } = await friendView(deps(), "ben", "anna");
    expect(specimens[0]?.variegationEvents).toEqual(EXPECTED);
    expect(of).toHaveBeenCalledWith("anna", [S1, S2]);
  });

  it("US-VAR-07 a plant without events has no key", async () => {
    const { specimens } = await friendView(deps(), "ben", "anna");
    expect(specimens[1]).not.toHaveProperty("variegationEvents");
  });

  it("US-VAR-07 the preview shows the same as the friend gets (one projection)", async () => {
    const preview = await sharingPreview(deps(), "anna");
    expect(preview.specimens).toEqual((await friendView(deps(), "ben", "anna")).specimens);
  });

  it("US-VAR-07 a private plant is never asked for", async () => {
    await sharing.set("anna", S1, false, false);
    await friendView(deps(), "ben", "anna");
    expect(of).toHaveBeenCalledWith("anna", [S2]);
  });

  it("US-VAR-07 'Everything private', a stranger and nothing shared read no events (P-05)", async () => {
    expect(await friendView(deps(), "cleo", "anna")).toEqual({ specimens: [] });
    privacy.on.add("anna");
    expect(await friendView(deps(), "ben", "anna")).toEqual({ specimens: [] });
    expect(await sharingPreview(deps(), "anna")).toMatchObject({ specimens: [] });
    privacy.on.delete("anna");
    await sharing.setMany("anna", [S1, S2], false, false);
    expect(await friendView(deps(), "ben", "anna")).toEqual({ specimens: [] });
    expect(of).not.toHaveBeenCalled();
  });

  it("US-VAR-07 a plant whose entry is no cultivar shares no event (a catalog merge can do that)", async () => {
    const { variegated, ...merged } = fact(S1, "Am Fenster");
    expect(variegated).toBe(true);
    const changed = { ...facts, [S1]: merged };
    for (const r of [
      await friendView({ ...deps(), facts: new InMemoryFacts(changed) }, "ben", "anna"),
      await sharingPreview({ ...deps(), facts: new InMemoryFacts(changed) }, "anna"),
    ]) {
      expect(r.specimens[0]).not.toHaveProperty("variegationEvents");
      expect(r.specimens[0]).not.toHaveProperty("variegated");
    }
    expect(of).toHaveBeenCalledWith("anna", [S2]);
  });

  it("US-VAR-07 the mark that the entry is a cultivar never leaves the projection (P-05)", async () => {
    const { specimens } = await friendView(deps(), "ben", "anna");
    for (const s of specimens) expect(s).not.toHaveProperty("variegated");
  });

  it("US-VAR-07 the cards of the collection carry no events", async () => {
    const mine = { latinNamesOf: async () => [] };
    const { cards } = await friendCollection({ ...deps(), mine }, "ben", "anna");
    expect(JSON.stringify(cards)).not.toContain("reverted_green_leaf");
  });

  it("US-VAR-07 the count of shared species reads no events (NFR-12)", async () => {
    const mine = { latinNamesOf: async () => ["Monstera deliciosa"] };
    expect(await sharedSpeciesCount({ ...deps(), mine }, "ben", "anna")).toBe(1);
    expect(of).not.toHaveBeenCalled();
  });
});
