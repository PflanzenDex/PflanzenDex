import { beforeEach, describe, expect, it } from "vitest";
import { execute, ok, type SourceClient } from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import type { SpeciesFacts, TaxonCardRow } from "../../pokedex";
import {
  checkCommonsImage,
  WISH_LIMITS,
  wishNameKey,
  type DecisionStore,
  type DiscoverDecision,
  type WishRow,
  type WishStatus,
  type ZoneStock,
} from "../../wishlist";
import { bare, InMemoryWishes } from "../../wishlist/test-helpers";
import { InMemoryPostponements } from "../postponement/test-helpers";
import { discoverDecide, discoverDecisionDraftSchema, discoverUndo } from "./index";

// 2026-10-02 23:30 UTC: already 3 October in Berlin, still 2 October in New York (NFR-08)
const NOW = new Date("2026-10-02T23:30:00Z");
const row = (latinName: string, family = "Moraceae"): TaxonCardRow => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  family,
  order: "Rosales",
  summary: null,
  summaryLanguage: null,
  imageUrl: "https://upload.example/x.jpg",
  pageUrl: "https://de.wikipedia.org/wiki/X",
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});

/**
 * The decisions over the in-memory wishes (tests only; the adapter is `DecisionsPostgres` in `db`). The mark is the newest
 * wish that carries a Yes or No; a take-back clears every mark, as the database does with the wish that carried it.
 */
class InMemoryDecisions implements DecisionStore {
  constructor(private readonly wishes: InMemoryWishes) {}

  private marked(userId: string) {
    return this.wishes.rows.filter((r) => r.userId === userId && r.lastDecision).at(-1);
  }

  async decisionOf(userId: string, nameKey: string): Promise<DiscoverDecision | null> {
    const row = this.wishes.rows.find(
      (r) => r.userId === userId && (r.nameKey ?? wishNameKey(r.name)) === nameKey,
    );
    if (!row) return null;
    const last = this.marked(userId) === row;
    return {
      wish: bare(row),
      source: row.source === "discover" ? "discover" : "manual",
      decision: last ? (row.lastDecision ?? null) : null,
    };
  }

  async takeBackDecision(
    userId: string,
    take: { wishId: string; decision: "yes" | "no"; status: WishStatus },
  ): Promise<WishRow | "not_found" | "not_last" | "changed"> {
    const i = this.wishes.rows.findIndex((r) => r.userId === userId && r.id === take.wishId);
    const row = this.wishes.rows[i];
    if (!row) return "not_found";
    if (this.marked(userId) !== row) return "not_last";
    if (row.lastDecision !== take.decision || row.status !== take.status || row.specimenId !== null)
      return "changed";
    this.wishes.writes += 1;
    this.wishes.rows.splice(i, 1);
    for (const r of this.wishes.rows) if (r.userId === userId) r.lastDecision = null;
    return bare(row);
  }
}

let wishes: InMemoryWishes;
let postponements: InMemoryPostponements;
let idem: InMemoryIdempotencyStore;
let counter = 0;
/** The catalog facts, the catalog cards and the keeper's zones of a test; without them the card has no light zone (P-08). */
type World = {
  facts?: readonly SpeciesFacts[];
  cards?: readonly TaxonCardRow[];
  stock?: readonly ZoneStock[];
};
/** A picture credit of the catalog (US-POK-03): the Commons file page, a free license and the author. */
const CREDIT = {
  fileUrl: "https://commons.wikimedia.org/wiki/File:Aloe.jpg",
  license: "CC-BY-SA-4.0",
  author: "Anna Beispiel",
} as const;
/** The Aloe vera card with a picture credit; `change` sets the fields one test needs otherwise. */
const aloe = (change: Partial<TaxonCardRow> = {}): TaxonCardRow => ({
  ...row("Aloe vera", "Asphodelaceae"),
  imageCredit: CREDIT,
  ...change,
});
const decide = (
  input: Record<string, unknown>,
  userId: string | null = "anna",
  world: World = {},
) =>
  execute(
    discoverDecide({
      ownership: {
        specimens: { list: async () => [] },
        species: { find: async () => null, findMany: async () => [] },
      },
      tree: {
        tree: async () => world.cards ?? [row("Aloe vera", "Asphodelaceae"), row("Ficus lyrata")],
        facts: async () => world.facts ?? [],
        appRarity: async () => ({ participants: 0, owners: new Map() }),
      },
      wishes,
      postponements,
      stock: {
        stock: async () => world.stock ?? [{ zoneId: "z2", name: "Lampe 2", count: 0 }],
      },
      clock: () => NOW,
    }),
    { idempotency: idem },
    {
      context: { userId },
      input: { species: "Aloe vera", decision: "yes", timeZone: "Europe/Berlin", ...input },
      idempotencyKey: `k${++counter}`,
    },
  );

/** `discover.undo`: takes back the last Yes or No for the species (US-ENT-04). */
const takeBack = (input: Record<string, unknown>, userId: string | null = "anna", key?: string) =>
  execute(
    discoverUndo({ decisions: new InMemoryDecisions(wishes) }),
    { idempotency: idem },
    {
      context: { userId },
      input: { species: "Aloe vera", ...input },
      idempotencyKey: key ?? `k${++counter}`,
    },
  );

beforeEach(() => {
  wishes = new InMemoryWishes({ anna: ["z2"] });
  postponements = new InMemoryPostponements();
  idem = new InMemoryIdempotencyStore();
});

/** The Commons answer for the file: the license name as Commons writes it (`LicenseShortName`), the way the local copy reads it. */
const commonsAnswer = (license: string): SourceClient => ({
  get: async (request) =>
    ok({
      kind: "found" as const,
      data: {
        query: {
          pages: {
            "1": {
              imageinfo: [
                {
                  url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Aloe.jpg",
                  descriptionurl: CREDIT.fileUrl,
                  extmetadata: {
                    LicenseShortName: { value: license },
                    Artist: { value: "Anna Beispiel" },
                  },
                },
              ],
            },
          },
        },
      },
      provenance: { source: request.source, url: "u", retrievedAt: "2026-10-09T10:00:00Z" },
      cached: false,
    }),
});

describe("US-ENT-04 a Discover wish and a local Commons copy write the same license name", () => {
  it.each([
    ["CC-BY-SA-4.0", "CC BY-SA 4.0"],
    ["CC-BY-4.0", "CC BY 4.0"],
    ["CC-BY-SA-3.0-DE", "CC BY-SA 3.0 de"],
    ["CC0-1.0", "CC0"],
    ["PD", "Public domain"],
  ] as const)("US-ENT-04 the license %s is written %s on both paths", async (id, commonsName) => {
    await decide({}, "anna", { cards: [aloe({ imageCredit: { ...CREDIT, license: id } })] });
    const copy = await checkCommonsImage(commonsAnswer(commonsName), CREDIT.fileUrl);
    expect(copy).toMatchObject({ ok: true, value: { license: commonsName } });
    expect(wishes.rows[0]?.license).toBe(commonsName);
  });
});

describe("US-ENT-04 decision lands in the wishlist", () => {
  it("US-ENT-04 Yes creates an open Discover wish with the card data and the shown reasons", async () => {
    const r = await decide({});
    expect(r).toEqual({ ok: true, value: { decision: "yes", saved: true } });
    expect(wishes.rows).toHaveLength(1);
    expect(wishes.rows[0]).toMatchObject({
      name: "Aloe vera",
      status: "wishlist",
      type: "plant",
      source: "discover",
      decidedAt: "2026-10-03",
      imageUrl: "https://upload.example/x.jpg",
      imageSource: "https://de.wikipedia.org/wiki/X",
      license: null,
    });
    expect(wishes.rows[0]?.reasoning).toContain("Neue Familie: Asphodelaceae");
  });

  it.each(["yes", "no"] as const)(
    "US-ENT-04 a %s writes the license of the card's picture in the Commons spelling, next to the picture and its file page",
    async (decision) => {
      await decide({ decision }, "anna", { cards: [aloe()] });
      expect(wishes.rows[0]).toMatchObject({
        imageUrl: "https://upload.example/x.jpg",
        imageSource: CREDIT.fileUrl,
        license: "CC BY-SA 4.0",
      });
    },
  );

  it("US-ENT-04 a card without a picture credit writes no license and keeps the picture (P-08)", async () => {
    await decide({}, "anna", { cards: [aloe({ imageCredit: null })] });
    expect(wishes.rows[0]).toMatchObject({
      imageUrl: "https://upload.example/x.jpg",
      imageSource: "https://de.wikipedia.org/wiki/X",
      license: null,
    });
  });

  it.each([
    ["has no picture address", { imageUrl: null }],
    ["has a picture address that is not https", { imageUrl: "http://upload.example/x.jpg" }],
  ])(
    "US-ENT-04 a card with a credit that %s takes no picture over and writes no license (P-08)",
    async (_case, change) => {
      await decide({}, "anna", { cards: [aloe(change)] });
      expect(wishes.rows[0]).toMatchObject({ imageUrl: null, imageSource: null, license: null });
    },
  );

  it("US-ENT-04 a card with a file page takes the picture over without a source link, and the file page is the source", async () => {
    await decide({}, "anna", { cards: [aloe({ pageUrl: null })] });
    expect(wishes.rows[0]).toMatchObject({
      imageUrl: "https://upload.example/x.jpg",
      imageSource: CREDIT.fileUrl,
      license: "CC BY-SA 4.0",
    });
  });

  it("US-ENT-04 a file page longer than the source column keeps the picture and names the card's source link (P-08)", async () => {
    const longPage = `https://commons.wikimedia.org/wiki/File:${"A".repeat(WISH_LIMITS.imageSource.max)}.jpg`;
    await decide({}, "anna", { cards: [aloe({ imageCredit: { ...CREDIT, fileUrl: longPage } })] });
    expect(wishes.rows[0]).toMatchObject({
      imageUrl: "https://upload.example/x.jpg",
      imageSource: "https://de.wikipedia.org/wiki/X",
      license: "CC BY-SA 4.0",
    });
  });

  it("US-ENT-04 a card without a credit and without a source link takes no picture over (P-08)", async () => {
    await decide({}, "anna", { cards: [aloe({ imageCredit: null, pageUrl: null })] });
    expect(wishes.rows[0]).toMatchObject({ imageUrl: null, imageSource: null, license: null });
  });

  it("US-ENT-04 No creates the same wish as discarded", async () => {
    await decide({ decision: "no" });
    expect(wishes.rows[0]).toMatchObject({
      name: "Aloe vera",
      status: "discarded",
      source: "discover",
    });
  });

  it("US-ENT-12 Later writes no wish and stores one postponement of the species", async () => {
    const r = await decide({ decision: "later" });
    expect(r).toEqual({ ok: true, value: { decision: "later", saved: true } });
    expect(wishes.writes).toBe(0);
    expect(await postponements.postponed("anna")).toEqual([
      expect.objectContaining({ name: "Aloe vera", times: 1, postponedAt: NOW }),
    ]);
  });

  it("US-ENT-12 a second Later on the same species counts one more time and keeps one record", async () => {
    await decide({ decision: "later" });
    await decide({ decision: "later" });
    expect(await postponements.postponed("anna")).toEqual([
      expect.objectContaining({ name: "Aloe vera", times: 2 }),
    ]);
  });

  it("US-ENT-12 Later for a species that is not suggested is refused with discover.not_suggested", async () => {
    const r = await decide({ species: "Ficus unknown", decision: "later" });
    expect(!r.ok && r.error.code).toBe("discover.not_suggested");
    expect(await postponements.postponed("anna")).toEqual([]);
  });

  it("US-ENT-12 Later for a species that has a wish writes no postponement", async () => {
    await decide({});
    const r = await decide({ decision: "later" });
    expect(r).toEqual({ ok: true, value: { decision: "later", saved: false } });
    expect(await postponements.postponed("anna")).toEqual([]);
  });

  it("US-ENT-12 the content check of a discover_decision draft refuses later and accepts yes and no", () => {
    const base = { species: "Ficus carica", timeZone: "Europe/Berlin" };
    expect(discoverDecisionDraftSchema({ ...base, decision: "later" }).ok).toBe(false);
    expect(discoverDecisionDraftSchema({ ...base, decision: "yes" }).ok).toBe(true);
    expect(discoverDecisionDraftSchema({ ...base, decision: "no" }).ok).toBe(true);
  });

  // The deck of a zone (US-ENT-07) holds only species of that zone, so a Yes there must name the keeper's own zone.
  it.each([
    [2, "z2"],
    [3, "z3"],
  ])(
    "US-QS-32 F-0172 a Yes saves the wish with the keeper's zone of the species' light zone %i",
    async (lightZone, targetZoneId) => {
      wishes = new InMemoryWishes({ anna: ["z2", "z3"] });
      const facts = [
        { speciesId: "a1", latinName: "Aloe vera", germanName: null, difficulty: null, lightZone },
      ];
      const r = await decide({}, "anna", {
        facts,
        stock: [
          { zoneId: "z2", name: "Lampe 2", count: 0 },
          { zoneId: "z3", name: "Lampe 3", count: 0 },
        ],
      });
      expect(r).toEqual({ ok: true, value: { decision: "yes", saved: true } });
      expect(wishes.rows[0]).toMatchObject({ name: "Aloe vera", targetZoneId });
    },
  );

  it("US-ENT-04 takes the date in the zone of the keeper (NFR-08)", async () => {
    await decide({ timeZone: "America/New_York" });
    expect(wishes.rows[0]?.decidedAt).toBe("2026-10-02");
  });

  it("US-ENT-04 is idempotent: a species that has a wish already gets no second one", async () => {
    await decide({});
    const again = await decide({ decision: "no" });
    expect(again).toEqual({ ok: true, value: { decision: "no", saved: false } });
    expect(wishes.rows).toHaveLength(1);
    expect(wishes.rows[0]?.status).toBe("wishlist");
  });

  it("US-ENT-04 refuses a species that is not suggested and writes nothing", async () => {
    const r = await decide({ species: "Unbekannt rara" });
    expect(!r.ok && r.error.code).toBe("discover.not_suggested");
    expect(wishes.writes).toBe(0);
  });

  it("US-ENT-04 refuses unknown decisions, a missing time zone and a signed-out call", async () => {
    expect((await decide({ decision: "maybe" })).ok).toBe(false);
    expect((await decide({ timeZone: "Mars/Olympus" })).ok).toBe(false);
    const out = await decide({}, null);
    expect(!out.ok && out.error.code).toBe("access.not_signed_in");
    expect(wishes.writes).toBe(0);
  });

  it("US-ENT-04 keeps the decision private to the account (P-04, FR-ENT-08)", async () => {
    await decide({});
    expect(wishes.rows.every((w) => (w as { userId: string }).userId === "anna")).toBe(true);
    expect(await wishes.open("ben")).toEqual([]);
  });
});

describe("US-ENT-04 undo takes the last decision back", () => {
  it("US-ENT-04 undo of the last Yes removes the wish that decision created and answers undone", async () => {
    await decide({});
    expect(await takeBack({})).toEqual({ ok: true, value: { undone: true } });
    expect(wishes.rows).toEqual([]);
  });

  it("US-ENT-04 undo of the last No removes the discarded wish", async () => {
    await decide({ decision: "no" });
    expect(await takeBack({})).toEqual({ ok: true, value: { undone: true } });
    expect(wishes.rows).toEqual([]);
  });

  it("US-ENT-04 only the last Yes or No can be taken back: an earlier one is refused and nothing is removed", async () => {
    await decide({});
    await decide({ species: "Ficus lyrata", decision: "no" });
    const r = await takeBack({});
    expect(!r.ok && r.error.code).toBe("discover.undo_not_last");
    expect(wishes.rows.map((w) => w.name).sort()).toEqual(["Aloe vera", "Ficus lyrata"]);
  });

  it("US-ENT-04 a repeated undo with a new key writes nothing and answers undone false", async () => {
    await decide({});
    await takeBack({});
    const writes = wishes.writes;
    expect(await takeBack({})).toEqual({ ok: true, value: { undone: false } });
    expect(wishes.writes).toBe(writes);
  });

  it("US-ENT-04 the same Idempotency-Key does not undo twice, even when the species was decided again", async () => {
    await decide({});
    expect((await takeBack({}, "anna", "same")).ok).toBe(true);
    await decide({});
    expect(await takeBack({}, "anna", "same")).toEqual({ ok: true, value: { undone: true } });
    expect(wishes.rows).toHaveLength(1);
  });

  it("US-ENT-04 a Later and a repeated decision write nothing and leave the undo open", async () => {
    await decide({});
    await decide({ decision: "later" });
    await decide({ decision: "no" });
    expect(await takeBack({})).toEqual({ ok: true, value: { undone: true } });
  });

  it("US-ENT-04 a wish bought since the Yes stays and the undo is refused with discover.undo_changed", async () => {
    await decide({});
    await wishes.buy("anna", "w1");
    const r = await takeBack({});
    expect(!r.ok && r.error.code).toBe("discover.undo_changed");
    expect(wishes.rows[0]?.status).toBe("bought");
  });

  it("US-ENT-04 a wish discarded since the Yes stays and the undo is refused with discover.undo_changed", async () => {
    await decide({});
    await wishes.discard("anna", "w1");
    const r = await takeBack({});
    expect(!r.ok && r.error.code).toBe("discover.undo_changed");
    expect(wishes.rows[0]?.status).toBe("discarded");
  });

  it("US-WUN-03 a No that was set open again in the wishlist stays: the undo is refused with discover.undo_changed", async () => {
    await decide({ decision: "no" });
    expect(await wishes.reopen("anna", "w1")).toMatchObject({ changed: true });
    const r = await takeBack({});
    expect(!r.ok && r.error.code).toBe("discover.undo_changed");
    expect(wishes.rows[0]?.status).toBe("wishlist");
  });

  it("US-ENT-04 a manual wish of the same species is no Discover decision: refused with discover.not_a_decision and kept", async () => {
    wishes.seed("anna", { id: "m1", name: "Aloe vera" });
    const r = await takeBack({});
    expect(!r.ok && r.error.code).toBe("discover.not_a_decision");
    expect(wishes.rows.map((w) => w.id)).toEqual(["m1"]);
  });

  it("US-ENT-04 the undo touches no other wish: a manual wish stays next to the taken-back one", async () => {
    wishes.seed("anna", { id: "m1", name: "Ficus lyrata" });
    await decide({});
    await takeBack({});
    expect(wishes.rows.map((w) => w.id)).toEqual(["m1"]);
  });

  it("US-ENT-04 another account cannot take back my decision: it answers undone false and my wish stays (P-04)", async () => {
    await decide({});
    expect(await takeBack({}, "ben")).toEqual({ ok: true, value: { undone: false } });
    expect(wishes.rows).toHaveLength(1);
  });

  it("US-ENT-04 refuses an empty species and a signed-out call; nothing is written", async () => {
    await decide({});
    const writes = wishes.writes;
    const empty = await takeBack({ species: "" });
    expect(!empty.ok && empty.error.code).toBe("input.invalid");
    const out = await takeBack({}, null);
    expect(!out.ok && out.error.code).toBe("access.not_signed_in");
    expect(wishes.writes).toBe(writes);
  });
});
