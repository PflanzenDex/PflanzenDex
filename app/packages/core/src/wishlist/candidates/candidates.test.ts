import { beforeEach, describe, expect, it } from "vitest";
import { wishCandidates } from "../index";
import { InMemoryWishes, ZoneStockStub } from "../test-helpers";

const Z2 = "z2";
const Z3 = "z3";
const Z4 = "z4";
const stockAnna = (c2: number, c3: number, c4: number) => [
  { zoneId: Z2, name: "Lampe 2", count: c2 },
  { zoneId: Z3, name: "Lampe 3", count: c3 },
  { zoneId: Z4, name: "Lampe 4", count: c4 },
];

let wishes: InMemoryWishes;
let stock: ZoneStockStub;
const candidates = (userId = "anna") => wishCandidates({ wishes, stock }, userId);
const names = async (userId = "anna") => (await candidates(userId)).candidates.map((c) => c.name);

beforeEach(() => {
  wishes = new InMemoryWishes();
  stock = new ZoneStockStub({ anna: stockAnna(5, 1, 3), ben: stockAnna(0, 0, 0) });
});

describe("US-WUN-01 candidates sorted by the stock of the target zone", () => {
  it("US-WUN-01 sorts ascending by the specimen count of the target zone", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z2 });
    wishes.seed("anna", { id: "b", name: "Bryophyllum", targetZoneId: Z3 });
    wishes.seed("anna", { id: "c", name: "Cereus", targetZoneId: Z4 });
    expect(await names()).toEqual(["Bryophyllum", "Cereus", "Aloe"]);
  });

  it("US-WUN-01 an unknown target zone comes last, even behind the fullest zone", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: null });
    wishes.seed("anna", { id: "b", name: "Bryophyllum", targetZoneId: Z2 });
    expect(await names()).toEqual(["Bryophyllum", "Aloe"]);
  });

  it("US-WUN-01 a zone that is not among zones 2 to 4 does not count and says so, not 'unknown' (FR-WUN-03)", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: "zone-1-cutting-light" });
    wishes.seed("anna", { id: "b", name: "Bryophyllum", targetZoneId: Z4 });
    wishes.seed("anna", { id: "c", name: "Cereus" });
    const list = await candidates();
    expect(list.candidates.map((c) => [c.name, c.zone, c.stock])).toEqual([
      ["Bryophyllum", { id: Z4, name: "Lampe 4" }, 3],
      ["Aloe", null, null],
      ["Cereus", null, null],
    ]);
    const [, outside, unknown] = list.candidates;
    expect(outside?.priority.kind).toBe("zone_outside");
    expect(outside?.zoneText).toBe("Ziel-Zone liegt außerhalb der Zonen 2 bis 4");
    expect(outside?.priority.text).toContain("zählt");
    expect(unknown?.priority.kind).toBe("zone_unknown");
    expect(unknown?.zoneText).toBe("Ziel-Zone unbekannt");
  });

  it("US-WUN-01 on equal stock the order of the zones, then the name, decides (stable)", async () => {
    stock = new ZoneStockStub({ anna: stockAnna(2, 2, 2) });
    wishes.seed("anna", { id: "1", name: "Zebra", targetZoneId: Z2 });
    wishes.seed("anna", { id: "2", name: "Äpfel", targetZoneId: Z3 });
    wishes.seed("anna", { id: "3", name: "Aloe", targetZoneId: Z3 });
    expect(await names()).toEqual(["Zebra", "Aloe", "Äpfel"]);
  });

  it("US-WUN-01 only open wishes (status wishlist) are candidates (FR-WUN-02)", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z3 });
    wishes.seed("anna", { id: "b", name: "Bought", targetZoneId: Z3, status: "bought" });
    wishes.seed("anna", { id: "c", name: "Dropped", targetZoneId: Z3, status: "discarded" });
    expect(await names()).toEqual(["Aloe"]);
  });
});

describe("US-WUN-01 what a candidate shows", () => {
  it("US-WUN-01 shows photo with source, 'German (name)', zone with stock, difficulty and reasoning", async () => {
    wishes.seed("anna", {
      id: "a",
      name: "Haworthia fasciata",
      german: "Zebra-Haworthie",
      targetZoneId: Z3,
      difficulty: 2,
      reasoning: "Bleibt klein und mag helles Licht.",
      imageUrl: "https://example.test/h.jpg",
      imageSource: "Wikimedia Commons",
    });
    const [c] = (await candidates()).candidates;
    expect(c).toMatchObject({
      title: "Zebra-Haworthie (Haworthia fasciata)",
      zone: { id: Z3, name: "Lampe 3" },
      stock: 1,
      zoneText: "Zone 3 · 1 Pflanze",
      difficulty: 2,
      reasoning: "Bleibt klein und mag helles Licht.",
      image: {
        url: "https://example.test/h.jpg",
        source: "Wikimedia Commons",
        license: null,
        stored: false,
      },
    });
  });

  it("US-WUN-01 without a German name the title is the plain name, without a photo there is none (P-08)", async () => {
    wishes.seed("anna", { id: "a", name: "Haworthia fasciata", targetZoneId: Z3 });
    const [c] = (await candidates()).candidates;
    expect(c).toMatchObject({
      title: "Haworthia fasciata",
      german: null,
      difficulty: null,
      reasoning: null,
      image: null,
    });
  });

  it("US-WUN-01 the stock text says '0 Pflanzen' for an empty zone and names an unknown zone as unknown", async () => {
    stock = new ZoneStockStub({ anna: stockAnna(0, 4, 4) });
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z2 });
    wishes.seed("anna", { id: "b", name: "Bryophyllum" });
    const list = (await candidates()).candidates;
    expect(list.map((c) => c.zoneText)).toEqual(["Zone 2 · 0 Pflanzen", "Ziel-Zone unbekannt"]);
  });

  it("US-WUN-01 explains why: the thinnest zone is named, other zones point to where room is left", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z2 });
    wishes.seed("anna", { id: "b", name: "Bryophyllum", targetZoneId: Z3 });
    wishes.seed("anna", { id: "c", name: "Cereus" });
    const [thin, other, unknown] = (await candidates()).candidates;
    expect(thin?.name).toBe("Bryophyllum");
    expect(thin?.priority).toMatchObject({ kind: "thinnest" });
    expect(thin?.priority.text).toContain("am meisten Platz");
    expect(other?.priority.kind).toBe("other");
    expect(other?.priority.text).toContain("Zone 3");
    expect(unknown?.priority.kind).toBe("zone_unknown");
    expect(unknown?.priority.text).toContain("zählt");
  });

  it("US-WUN-01 equally full zones are no 'thinnest' zone: the reason says so instead of inventing one", async () => {
    stock = new ZoneStockStub({ anna: stockAnna(2, 2, 2) });
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z2 });
    const [c] = (await candidates()).candidates;
    expect(c?.priority.kind).toBe("tie");
    expect(c?.priority.text).toContain("gleich");
  });
});

describe("US-QS-32 one name per wish (F-0067)", () => {
  it("US-QS-32 a German name equal to the scientific name is no German name: the title is the name once", async () => {
    wishes.seed("anna", {
      id: "m",
      name: "Monstera adansonii",
      german: "Monstera adansonii",
      targetZoneId: Z3,
    });
    const [c] = (await candidates()).candidates;
    expect(c).toMatchObject({ title: "Monstera adansonii", german: "Monstera adansonii" });
  });

  it("US-QS-32 the duplicate and unfit hints name the wish once too", async () => {
    wishes.seed("anna", {
      id: "m",
      name: "Monstera adansonii",
      german: "Monstera adansonii",
      targetZoneId: null,
    });
    const list = await candidates();
    expect(list.unfit.map((u) => u.title)).toEqual(["Monstera adansonii"]);
  });
});

describe("US-WUN-01 empty list and the next action (P-09)", () => {
  it("US-WUN-01 without open candidates the text is 'Keine offenen Kandidaten in der Wunschliste.'", async () => {
    const list = await candidates();
    expect(list.candidates).toEqual([]);
    expect(list.hint.text).toBe("Keine offenen Kandidaten in der Wunschliste.");
    expect(list.hint.nextAction).not.toBe("");
  });

  it("US-WUN-01 the next action never claims equal stock when the zones differ, and the grammar follows the count", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z3 });
    stock = new ZoneStockStub({ anna: stockAnna(5, 1, 0) });
    const { hint, candidates: list } = await candidates();
    expect(list[0]?.priority.kind).toBe("other");
    expect(list[0]?.priority.text).toContain("Hier steht schon 1 Pflanze");
    expect(hint.nextAction ?? "").not.toContain("gleich belegt");
    stock = new ZoneStockStub({ anna: stockAnna(2, 2, 2) });
    expect((await candidates()).hint.nextAction).toContain("gleich belegt");
  });

  it("US-WUN-01 a list with candidates names the first one to get and its zone", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z3 });
    const { hint } = await candidates();
    expect(hint.text).toContain("Aloe");
    expect(hint.text).toContain("Zone 3");
    // The one wish is in the thinnest zone: the row says so, the page repeats nothing (F-0162).
    expect(hint.nextAction).toBeNull();
  });

  it("US-QS-32 F-0162 the first row of the thinnest zone keeps its count; the room is said by its priority text", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z2 });
    wishes.seed("anna", { id: "b", name: "Bryophyllum", targetZoneId: Z3 });
    wishes.seed("anna", { id: "c", name: "Cereus", targetZoneId: Z3 });
    const [first, second, third] = (await candidates()).candidates;
    expect(first?.zoneText).toBe("Zone 3 · 1 Pflanze");
    expect(first?.priority.text).toContain("am meisten Platz");
    expect(second?.zoneText).toBe("Zone 3 · 1 Pflanze");
    expect(third?.zoneText).toBe("Zone 2 · 5 Pflanzen");
  });

  it("US-WUN-01 if no candidate has a usable zone, the hint asks for a target zone instead of ranking blindly", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe" });
    const { hint } = await candidates();
    expect(hint.text).toContain("Ziel-Lichtzone");
    expect(hint.nextAction).toBe("Lege einen Wunsch mit Ziel-Zone an.");
  });

  it("US-WUN-01 the zones with their stock come along for the form, also with count 0", async () => {
    stock = new ZoneStockStub({ anna: stockAnna(0, 1, 2) });
    expect((await candidates()).zones.map((z) => [z.name, z.count])).toEqual([
      ["Lampe 2", 0],
      ["Lampe 3", 1],
      ["Lampe 4", 2],
    ]);
  });

  it("US-WUN-01 an account without zones 2 to 4 has no usable zone: a wish with a zone is named as outside zones 2 to 4, no crash", async () => {
    stock = new ZoneStockStub({});
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z2 });
    const list = await candidates();
    expect(list.candidates.map((c) => c.priority.kind)).toEqual(["zone_outside"]);
    expect(list.zones).toEqual([]);
  });
});

describe("US-WUN-01 tenant isolation (P-04, P-05)", () => {
  it("US-WUN-01 never shows the wishes of another account and asks the stock for the caller only", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z3 });
    wishes.seed("ben", { id: "b", name: "Bens Geheimtipp", targetZoneId: Z3 });
    expect(await names("anna")).toEqual(["Aloe"]);
    expect(await names("ben")).toEqual(["Bens Geheimtipp"]);
    expect(await names("carla")).toEqual([]);
    expect(stock.calls).toEqual(["anna", "ben", "carla"]);
  });

  it("US-WUN-01 the stock of another account does not rank my wishes", async () => {
    // Ben has empty zones, Anna's zone 3 holds 1 specimen: Anna sees 1, not 0.
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z3 });
    expect((await candidates("anna")).candidates[0]?.stock).toBe(1);
  });
});

describe("US-WUN-04 the candidate says whether the image is stored locally, with its license", () => {
  it("a stored copy is flagged with source and license; the address stays the origin", async () => {
    const wishes = new InMemoryWishes({});
    wishes.seed("anna", {
      id: "w1",
      name: "Haworthia",
      imageUrl: "https://commons.wikimedia.org/wiki/File:H.jpg",
      imageSource: "Anna, https://commons.wikimedia.org/wiki/File:H.jpg",
      license: "CC BY 4.0",
      imageObject: "img-1.webp",
    });
    const list = await wishCandidates({ wishes, stock: new ZoneStockStub({}) }, "anna");
    expect(list.candidates[0]?.image).toEqual({
      url: "https://commons.wikimedia.org/wiki/File:H.jpg",
      source: "Anna, https://commons.wikimedia.org/wiki/File:H.jpg",
      license: "CC BY 4.0",
      stored: true,
    });
  });

  it("the stored flag never exposes the object name (P-05)", async () => {
    const wishes = new InMemoryWishes({});
    wishes.seed("anna", {
      id: "w1",
      name: "Haworthia",
      imageUrl: "https://commons.wikimedia.org/wiki/File:H.jpg",
      imageSource: "x",
      imageObject: "secret-name.webp",
    });
    const list = await wishCandidates({ wishes, stock: new ZoneStockStub({}) }, "anna");
    expect(JSON.stringify(list)).not.toContain("secret-name");
  });
});

describe("FR-WUN-03 hints for wishes without a fitting zone", () => {
  const outside = { anna: [{ zoneId: "zone-1", name: "Anzucht" }] };
  const withStub = () => {
    stock = new ZoneStockStub({ anna: stockAnna(5, 1, 3) }, outside);
  };

  it("a wish with the cutting light zone is listed with its name, the zone, a reason and the next action", async () => {
    withStub();
    wishes.seed("anna", { id: "a", name: "Aloe", german: "Aloe", targetZoneId: "zone-1" });
    const { unfit } = await candidates();
    expect(unfit).toHaveLength(1);
    // A German name equal to the scientific one is not doubled in the title (US-QS-32, F-0067).
    expect(unfit[0]).toMatchObject({
      id: "a",
      title: "Aloe",
      kind: "zone_outside",
      zone: "Anzucht",
    });
    expect(unfit[0]?.reason).toContain("Stecklingslicht");
    expect(unfit[0]?.nextAction).toContain("Zone prüfen");
    expect(unfit[0]?.nextAction).toContain("„Wunsch verwerfen“");
  });

  it("US-WUN-05 the next action names the 'Wunsch verwerfen' button the keeper sees, not the removed 'Verwerfen'", async () => {
    withStub();
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: "zone-1" });
    wishes.seed("anna", { id: "b", name: "Bryophyllum", targetZoneId: null });
    const { unfit } = await candidates();
    const text =
      "Zone prüfen: Öffne den Wunsch und wähle bei „Ziel-Lichtzone“ eine Zone 2 bis 4, oder tippe dort auf „Wunsch verwerfen“. Er bleibt dann unter „Verworfen“ gespeichert.";
    expect(unfit.map((u) => u.nextAction)).toEqual([text, text]);
    expect(unfit.every((u) => !u.nextAction.includes("„Verwerfen“"))).toBe(true);
  });

  it("a wish without a zone says so and invents none (P-08)", async () => {
    withStub();
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: null });
    const { unfit } = await candidates();
    expect(unfit[0]).toMatchObject({ kind: "zone_unknown", zone: null });
    expect(unfit[0]?.reason).toContain("keine Ziel-Zone");
  });

  it("a wish with a zone 2 to 4 is not listed; the list is empty without such wishes", async () => {
    withStub();
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: Z3 });
    expect((await candidates()).unfit).toEqual([]);
  });

  it("only open wishes are listed, and nothing is removed from the candidates (P-10)", async () => {
    withStub();
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: "zone-1" });
    wishes.seed("anna", { id: "b", name: "Bryophyllum", targetZoneId: null, status: "bought" });
    const list = await candidates();
    expect(list.unfit.map((u) => u.id)).toEqual(["a"]);
    expect(list.candidates.map((c) => c.id)).toEqual(["a"]);
  });

  it("without a name for the zone the text still names the problem, never a made-up zone", async () => {
    wishes.seed("anna", { id: "a", name: "Aloe", targetZoneId: "zone-1" });
    const { unfit } = await candidates();
    expect(unfit[0]).toMatchObject({ kind: "zone_outside", zone: null });
  });

  it("another account's wishes and zones never show up (P-04)", async () => {
    withStub();
    wishes.seed("ben", { id: "x", name: "Fremd", targetZoneId: null });
    expect((await candidates()).unfit).toEqual([]);
  });
});
