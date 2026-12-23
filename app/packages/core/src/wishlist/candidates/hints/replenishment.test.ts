import { beforeEach, describe, expect, it } from "vitest";
import { REPLENISH_BUFFER, wishCandidates } from "../../index";
import { InMemoryWishes, ZoneStockStub } from "../../test-helpers";

const stock = (c2: number, c3: number, c4: number) => [
  { zoneId: "z2", name: "Lampe 2", count: c2 },
  { zoneId: "z3", name: "Lampe 3", count: c3 },
  { zoneId: "z4", name: "Lampe 4", count: c4 },
];

let wishes: InMemoryWishes;
const replenishment = async () =>
  (await wishCandidates({ wishes, stock: new ZoneStockStub({ anna: stock(5, 1, 3) }) }, "anna"))
    .replenishment;
/** The warning with the zone numbers that have an undecided catalog species (US-ENT-07). */
const replenishmentWith = async (discoverable: readonly number[]) =>
  (
    await wishCandidates(
      {
        wishes,
        stock: new ZoneStockStub({ anna: stock(5, 1, 3) }, {}, {}, { anna: discoverable }),
      },
      "anna",
    )
  ).replenishment;
const open = (zone: string | null, n: number, prefix = zone ?? "x") => {
  for (let i = 0; i < n; i += 1)
    wishes.seed("anna", { id: `${prefix}${i}`, name: `${prefix}-${i}`, targetZoneId: zone });
};

beforeEach(() => {
  wishes = new InMemoryWishes();
});

describe("US-WUN-02 warning before the list is empty", () => {
  it("US-WUN-02 the buffer is 2 open candidates per zone 2 to 4 (starting value)", () => {
    expect(REPLENISH_BUFFER).toBe(2);
  });

  it("US-WUN-02 warns for every zone below the buffer, naming zone and count", async () => {
    open("z2", 2);
    open("z3", 1);
    const r = await replenishment();
    expect(r.buffer).toBe(2);
    expect(r.zones.map((z) => [z.zoneId, z.open, z.text])).toEqual([
      ["z3", 1, "Zone 3 braucht Nachschub (1\u00a0offener Kandidat)."],
      ["z4", 0, "Zone 4 braucht Nachschub (0\u00a0offene Kandidaten)."],
    ]);
    // The next action names the zones once: "Ziel-Zone 3 oder 4", never "Ziel-Zone Zone 3 oder Zone 4".
    expect(r.nextAction).toBe(
      "Erfasse einen Wunsch mit Ziel-Zone 3 oder 4 (Formular „Wunsch erfassen“).",
    );
  });

  it("US-QS-32 the count and its word never break apart: a no-break space joins them in the warning", async () => {
    open("z3", 1);
    const r = await replenishment();
    const text = r.zones.find((z) => z.zoneId === "z3")?.text ?? "";
    expect(text).toContain("(1\u00a0offener Kandidat)");
    expect(text).not.toMatch(/\d (offen|Kandidat)/);
  });

  it("US-WUN-02 no warning when every zone has the buffer", async () => {
    open("z2", 2);
    open("z3", 3);
    open("z4", 2);
    const r = await replenishment();
    expect(r.zones).toEqual([]);
    expect(r.nextAction).toBeNull();
  });

  it("US-WUN-02 wishes without a zone 2 to 4 do not count towards any zone (FR-WUN-03)", async () => {
    open(null, 3);
    open("zone-1-cutting-light", 3, "cut");
    const r = await replenishment();
    expect(r.zones.map((z) => z.open)).toEqual([0, 0, 0]);
  });

  it("US-WUN-02 bought and discarded wishes do not count as open (FR-WUN-02)", async () => {
    open("z2", 1);
    wishes.seed("anna", { id: "b", name: "Bought", targetZoneId: "z2", status: "bought" });
    wishes.seed("anna", { id: "d", name: "Dropped", targetZoneId: "z2", status: "discarded" });
    const r = await replenishment();
    expect(r.zones.find((z) => z.zoneId === "z2")?.open).toBe(1);
  });

  it("US-ENT-07 offers Discover when a warned zone has an undecided species; the zone numbers and the next action stay (P-09)", async () => {
    const r = await replenishmentWith([3]);
    expect(r.nextAction).toContain("Wunsch erfassen");
    expect(r.actions).toEqual({ discover: true, suggestions: false });
    expect(r.discoverZone).toBe(3);
    expect(r.zones.map((z) => z.zoneNumber)).toEqual([2, 3, 4]);
  });

  it("US-ENT-07 Discover is offered for a warned zone by its zone number, and Fetch suggestions still does not exist (P-09)", async () => {
    open("z2", 2);
    open("z4", 2);
    const r = await replenishmentWith([3]);
    expect(r.zones.map((z) => z.zoneNumber)).toEqual([3]);
    expect(r.actions).toEqual({ discover: true, suggestions: false });
    expect(r.discoverZone).toBe(3);
  });

  it("US-ENT-07 Discover stays off when only a zone with enough candidates has an undecided species (P-08)", async () => {
    open("z2", 2);
    open("z4", 2);
    const r = await replenishmentWith([2]);
    expect(r.zones.map((z) => z.zoneNumber)).toEqual([3]);
    expect(r.actions).toEqual({ discover: false, suggestions: false });
    expect(r.discoverZone).toBeNull();
    expect(r.nextAction).toContain("Wunsch erfassen");
  });

  it("US-WUN-02 Discover stays off when the source has no discoverable port: nothing is known to be findable (P-08)", async () => {
    const stub = new ZoneStockStub({ anna: stock(5, 1, 3) });
    const source = { stock: (userId: string) => stub.stock(userId) };
    const r = (await wishCandidates({ wishes, stock: source }, "anna")).replenishment;
    expect(r.zones.map((z) => z.zoneNumber)).toEqual([2, 3, 4]);
    expect(r.actions).toEqual({ discover: false, suggestions: false });
    expect(r.discoverZone).toBeNull();
    expect(r.nextAction).toContain("Wunsch erfassen");
  });

  it("US-ENT-07 Discover stays off when the account has no zone with an undecided species (empty list)", async () => {
    const r = await replenishmentWith([]);
    expect(r.zones).toHaveLength(3);
    expect(r.actions).toEqual({ discover: false, suggestions: false });
    expect(r.discoverZone).toBeNull();
  });

  it("US-ENT-07 Discover stays off when no zone is warned, even if species are undecided (P-09)", async () => {
    open("z2", 2);
    open("z3", 2);
    open("z4", 2);
    const r = await replenishmentWith([2, 3, 4]);
    expect(r.zones).toEqual([]);
    expect(r.actions).toEqual({ discover: false, suggestions: false });
    expect(r.discoverZone).toBeNull();
    expect(r.nextAction).toBeNull();
  });

  it("US-WUN-02 US-ENT-07 Entdecken is decided per zone: discoverZone is the first warned zone, in zone order, with an undecided species", async () => {
    // Zone 2 is warned but has no undecided species; zones 3 and 4 have (the port lists them in any order).
    const r = await replenishmentWith([4, 3]);
    expect(r.zones.map((z) => z.zoneNumber)).toEqual([2, 3, 4]);
    expect(r.discoverZone).toBe(3);
    expect(r.actions.discover).toBe(true);
  });

  it("US-WUN-02 US-ENT-07 discoverZone is the lowest zone number, not the emptiest zone", async () => {
    open("z3", 1);
    const r = await replenishmentWith([3, 4]);
    expect(r.zones.map((z) => [z.zoneNumber, z.open])).toEqual([
      [2, 0],
      [3, 1],
      [4, 0],
    ]);
    expect(r.discoverZone).toBe(3);
  });

  it("US-WUN-02 US-ENT-07 discoverZone is null when only a zone that is not warned has an undecided species", async () => {
    open("z2", 2);
    open("z3", 2);
    const r = await replenishmentWith([2, 3]);
    expect(r.zones.map((z) => z.zoneNumber)).toEqual([4]);
    expect(r.discoverZone).toBeNull();
    expect(r.actions.discover).toBe(false);
  });

  it("US-WUN-02 US-ENT-07 Entdecken is hidden when no warned zone has an undecided species", async () => {
    const r = await replenishmentWith([]);
    expect(r.discoverZone).toBeNull();
    expect(r.actions).toEqual({ discover: false, suggestions: false });
  });
});

describe("US-WUN-02 the buffer is the account's setting", () => {
  const withBuffer = (buffer: number | undefined) =>
    wishCandidates(
      {
        wishes,
        stock: new ZoneStockStub(
          { anna: stock(5, 1, 3) },
          {},
          buffer === undefined ? {} : { anna: buffer },
        ),
      },
      "anna",
    );

  it("without a stored value the default of 2 applies", async () => {
    open("z2", 2);
    open("z3", 2);
    open("z4", 2);
    expect((await withBuffer(undefined)).replenishment).toMatchObject({ buffer: 2, zones: [] });
  });

  it("a higher buffer warns for more zones, at once", async () => {
    open("z2", 2);
    open("z3", 2);
    open("z4", 2);
    const r = (await withBuffer(3)).replenishment;
    expect(r.buffer).toBe(3);
    expect(r.zones.map((z) => z.name)).toEqual(["Lampe 2", "Lampe 3", "Lampe 4"]);
  });

  it("a lower buffer warns for fewer zones; 0 switches the warning off", async () => {
    open("z2", 1);
    expect((await withBuffer(1)).replenishment.zones.map((z) => z.name)).toEqual([
      "Lampe 3",
      "Lampe 4",
    ]);
    const off = (await withBuffer(0)).replenishment;
    expect(off).toMatchObject({ buffer: 0, zones: [], nextAction: null });
  });

  it("the buffer of another account never applies (P-04)", async () => {
    const stub = new ZoneStockStub({ anna: stock(5, 1, 3) }, {}, { ben: 9 });
    const r = await wishCandidates({ wishes, stock: stub }, "anna");
    expect(r.replenishment.buffer).toBe(2);
  });
});
