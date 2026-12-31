import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../kernel/operation";
import type { Operation } from "../kernel/operation";
import { InMemoryIdempotencyStore } from "../kernel/test-helpers";
import {
  lightZoneUpdate,
  lightZoneCreate,
  lightZoneDelete,
  lightZoneDefault,
  lightZoneUsersOf,
  ZONE_DEFAULT,
  zoneLabel,
  zoneNameAfterZone,
  locationUpdate,
  locationSetUp,
} from "./index";
import { InMemoryLight, fixedUsage } from "./test-helpers";

let store: InMemoryLight;
let idem: InMemoryIdempotencyStore;
let counter = 0;
const anna = { userId: "anna" };
const ben = { userId: "ben" };

const call = <E, A>(op: Operation<E, A>, input: unknown, context = anna) =>
  execute(op, { idempotency: idem }, { context, input, idempotencyKey: `k${++counter}` });

const create = () => lightZoneCreate(store.zoneAdapter());
const remove = (extra = fixedUsage([])) =>
  lightZoneDelete(store.zoneAdapter(), [store.locationUsage(), extra]);

beforeEach(() => {
  store = new InMemoryLight();
  idem = new InMemoryIdempotencyStore();
});

describe("US-LIC-05 create and change light zone", () => {
  it("creates a zone with name, lux ceiling, optional PPFD and order", async () => {
    const r = await call(create(), {
      name: " Regal oben ",
      luxCeiling: 15000,
      ppfd: 300,
      sortOrder: 2,
    });
    expect(r.ok && r.value).toMatchObject({
      name: "Regal oben",
      luxCeiling: 15000,
      ppfd: 300,
      sortOrder: 2,
    });
  });

  it("PPFD and order are optional; the order is then appended at the end", async () => {
    await call(create(), { name: "A", luxCeiling: 1500, sortOrder: 5 });
    const r = await call(create(), { name: "B", luxCeiling: 3000 });
    expect(r.ok && r.value).toMatchObject({ ppfd: null, sortOrder: 6 });
  });

  it.each([
    [{ name: "", luxCeiling: 100 }, "name"],
    [{ name: "A", luxCeiling: 0 }, "luxCeiling"],
    [{ name: "A", luxCeiling: 1.5 }, "luxCeiling"],
    [{ name: "A", luxCeiling: "viel" }, "luxCeiling"],
    [{ name: "A", luxCeiling: 100, ppfd: -3 }, "ppfd"],
    [{ name: "A", luxCeiling: 100, sortOrder: 1.2 }, "sortOrder"],
  ])("rejects %j and writes nothing (field %s)", async (input, field) => {
    const r = await call(create(), input);
    expect(!r.ok && r.error.details?.map((d) => d.field)).toEqual([field]);
    expect(store.zones).toHaveLength(0);
  });

  it("the name is unique per account, at other accounts it may occur again (P-04)", async () => {
    await call(create(), { name: "Lampe 2", luxCeiling: 15000 });
    const duplicate = await call(create(), { name: "lampe 2", luxCeiling: 1 });
    expect(!duplicate.ok && duplicate.error.code).toBe("light_zone.name_taken");
    expect((await call(create(), { name: "Lampe 2", luxCeiling: 1 }, ben)).ok).toBe(true);
  });

  it("changes values and renames without the id changing", async () => {
    const fresh = await call(create(), { name: "Lampe 2", luxCeiling: 15000 });
    if (!fresh.ok) throw new Error("Create failed");
    const r = await call(lightZoneUpdate(store.zoneAdapter()), {
      id: fresh.value.id,
      name: "Unterholz",
      luxCeiling: 12000,
      ppfd: 250,
    });
    expect(r.ok && r.value).toMatchObject({
      id: fresh.value.id,
      name: "Unterholz",
      luxCeiling: 12000,
      ppfd: 250,
    });
    expect(store.zones).toHaveLength(1);
  });

  it("a foreign or unknown zone cannot be changed", async () => {
    const fresh = await call(create(), { name: "Lampe 2", luxCeiling: 15000 });
    if (!fresh.ok) throw new Error("Create failed");
    const r = await call(
      lightZoneUpdate(store.zoneAdapter()),
      { id: fresh.value.id, name: "Mein", luxCeiling: 1 },
      ben,
    );
    expect(!r.ok && r.error.code).toBe("light_zone.not_found");
    expect(store.zones[0]?.name).toBe("Lampe 2");
  });
});

describe("US-LIC-05 · F-0187 · Q-123 the order of the zones follows their lux ceiling", () => {
  const defaults = async (context = anna) => {
    await call(lightZoneDefault(store.zoneAdapter()), {}, context);
  };
  const names = (userId = "anna") => store.listZones(userId).map((z) => z.name);
  const orders = (userId = "anna") => store.listZones(userId).map((z) => z.sortOrder);
  const make = (name: string, luxCeiling: number, extra: object = {}, context = anna) =>
    call(create(), { name, luxCeiling, ...extra }, context);

  it("US-LIC-05 · F-0187 a zone with 300 lux stands after the cutting light and before the zone with the next higher limit", async () => {
    await defaults();
    const r = await make("Probe Zone", 300);
    expect(r.ok).toBe(true);
    expect(names()).toEqual([
      "Zone 1 · Stecklingslicht",
      "Probe Zone",
      "Zone 2",
      "Zone 3",
      "Zone 4",
    ]);
    expect(new Set(orders()).size).toBe(5);
    expect(orders()).toEqual([...orders()].sort((a, b) => a - b));
  });

  it("US-LIC-05 · F-0187 a zone between two limits takes the place between them", async () => {
    await defaults();
    await make("Mittel", 20_000);
    expect(names()).toEqual(["Zone 1 · Stecklingslicht", "Zone 2", "Mittel", "Zone 3", "Zone 4"]);
  });

  it("US-LIC-05 · F-0187 the highest limit goes last, and a zone with the same limit stands after the existing one", async () => {
    await defaults();
    await make("Sonne", 200_000);
    await make("Gleich", 15_000);
    expect(names()).toEqual([
      "Zone 1 · Stecklingslicht",
      "Zone 2",
      "Gleich",
      "Zone 3",
      "Zone 4",
      "Sonne",
    ]);
  });

  it("US-LIC-05 · F-0187 the first zone, the cutting light, stays first by its own rule, also under a lower limit", async () => {
    await defaults();
    await make("Dunkel", 100);
    expect(names()[0]).toBe("Zone 1 · Stecklingslicht");
    expect(names()[1]).toBe("Dunkel");
    expect(store.listZones("anna")[0]?.sortOrder).toBe(1);
  });

  it("US-LIC-05 · F-0187 the other zones keep their id, their values and their rank among themselves", async () => {
    await defaults();
    const before = store.listZones("anna");
    await make("Probe Zone", 300);
    for (const z of before) {
      const now = store.listZones("anna").find((n) => n.id === z.id);
      expect(now).toMatchObject({ name: z.name, luxCeiling: z.luxCeiling, ppfd: z.ppfd });
    }
    expect(store.listZones("anna")[0]?.sortOrder).toBe(1);
  });

  it("US-LIC-05 · F-0187 an order the caller gives (the undo of a delete) is kept as given, and nothing else moves", async () => {
    await defaults();
    await make("Weit hinten", 300, { sortOrder: 40 });
    expect(names().at(-1)).toBe("Weit hinten");
    expect(orders()).toEqual([1, 2, 3, 4, 40]);
  });

  it("US-LIC-05 · F-0187 the first zone of an account is placed as before: it has no other zone to follow", async () => {
    const r = await make("Allein", 300);
    expect(r.ok && r.value.sortOrder).toBe(1);
  });

  it("US-LIC-05 · F-0187 when the numbers run out the zone is appended and the create still succeeds", async () => {
    await make("A", 1_000, { sortOrder: 1 });
    await make("B", 50_000, { sortOrder: 998 });
    await make("C", 60_000, { sortOrder: 999 });
    const r = await make("Probe", 20_000);
    expect(r.ok).toBe(true);
    expect(names().at(-1)).toBe("Probe");
    expect(orders().slice(0, 3)).toEqual([1, 998, 999]);
  });

  it("US-LIC-05 · F-0187 · P-04 another account keeps its own order", async () => {
    await defaults();
    await defaults(ben);
    await make("Probe Zone", 300);
    expect(names("ben")).toEqual(["Zone 1 · Stecklingslicht", "Zone 2", "Zone 3", "Zone 4"]);
    expect(orders("ben")).toEqual([1, 2, 3, 4]);
  });

  it("US-LIC-05 · F-0187 a name that is taken is refused before any other zone moves", async () => {
    await defaults();
    const r = await make("zone 2", 300);
    expect(!r.ok && r.error.code).toBe("light_zone.name_taken");
    expect(orders()).toEqual([1, 2, 3, 4]);
  });

  describe("changing the limit of a zone", () => {
    const change = (name: string, luxCeiling: number, extra: object = {}) => {
      const z = store.zones.find((n) => n.name === name);
      if (!z) throw new Error(`No zone ${name}`);
      return call(lightZoneUpdate(store.zoneAdapter()), {
        id: z.id,
        name: z.name,
        luxCeiling,
        ppfd: z.ppfd,
        sortOrder: null,
        ...extra,
      });
    };

    it("US-LIC-05 · F-0187 a zone with a limit above the others moves behind them", async () => {
      await defaults();
      const r = await change("Zone 2", 200_000);
      expect(r.ok).toBe(true);
      expect(names()).toEqual(["Zone 1 · Stecklingslicht", "Zone 3", "Zone 4", "Zone 2"]);
      expect(orders()).toEqual([...orders()].sort((a, b) => a - b));
      expect(new Set(orders()).size).toBe(4);
    });

    it("US-LIC-05 · F-0187 a zone with a lower limit moves forward, up to the place behind the cutting light", async () => {
      await defaults();
      await change("Zone 4", 200);
      expect(names()).toEqual(["Zone 1 · Stecklingslicht", "Zone 4", "Zone 2", "Zone 3"]);
      expect(new Set(orders()).size).toBe(4);
    });

    it("US-LIC-05 · F-0187 a change that keeps the limit or the rank writes no new order", async () => {
      await defaults();
      const before = store.listZones("anna").map((z) => z.sortOrder);
      await change("Zone 3", 100_000, { name: "Zone 3 neu" });
      await change("Zone 3 neu", 105_000);
      expect(store.listZones("anna").map((z) => z.sortOrder)).toEqual(before);
      expect(names()[2]).toBe("Zone 3 neu");
    });

    it("US-LIC-05 · F-0187 the cutting light stays first, also with the highest limit", async () => {
      await defaults();
      await change("Zone 1 · Stecklingslicht", 500_000);
      expect(names()[0]).toBe("Zone 1 · Stecklingslicht");
    });

    it("US-LIC-05 · F-0187 an order the caller gives wins over the limit", async () => {
      await defaults();
      await change("Zone 4", 200, { sortOrder: 9 });
      expect(names().at(-1)).toBe("Zone 4");
      expect(orders().at(-1)).toBe(9);
    });

    it("US-LIC-05 · F-0187 · P-04 a foreign zone cannot be moved, and nothing in either account changes", async () => {
      await defaults();
      await defaults(ben);
      const z = store.zones.find((n) => n.userId === "ben" && n.name === "Zone 4");
      const r = await call(lightZoneUpdate(store.zoneAdapter()), {
        id: z?.id,
        name: "Zone 4",
        luxCeiling: 200,
        sortOrder: null,
      });
      expect(r.ok).toBe(false);
      expect(orders("ben")).toEqual([1, 2, 3, 4]);
      expect(orders("anna")).toEqual([1, 2, 3, 4]);
    });
  });
});

describe("US-LIC-05 delete light zone: no silent deletion (P-10)", () => {
  const zone = async () => {
    const r = await call(create(), { name: "Lampe 3", luxCeiling: 100000 });
    if (!r.ok) throw new Error("Create failed");
    return r.value;
  };

  it("deletes an unused zone", async () => {
    const z = await zone();
    const r = await call(remove(), { id: z.id });
    expect(r.ok).toBe(true);
    expect(store.zones).toHaveLength(0);
  });

  it("rejects if locations use the zone, and names them", async () => {
    const z = await zone();
    await call(locationSetUp(store.locationAdapter()), {
      name: "Regal",
      lightZoneId: z.id,
      kind: "indoor",
    });
    const r = await call(remove(), { id: z.id });
    expect(!r.ok && r.error.code).toBe("light_zone.in_use");
    expect(!r.ok && r.error.data).toEqual([
      { kind: "location", id: expect.any(String), name: "Regal" },
    ]);
    expect(store.zones).toHaveLength(1);
  });

  it("rejects if specimens or species use the zone, and names all (mechanism via the port)", async () => {
    const z = await zone();
    const user = [
      { kind: "specimen", id: "e1", name: "Monstera Nr. 1" },
      { kind: "species", id: "a1", name: "Echinopsis" },
    ] as const;
    const r = await call(remove(fixedUsage(user)), { id: z.id });
    expect(!r.ok && r.error.code).toBe("light_zone.in_use");
    expect(!r.ok && r.error.data).toEqual(user);
    expect(store.zones).toHaveLength(1);
  });

  it("also reports the adapter's fallback (newly arisen usage) as in_use", async () => {
    const z = await zone();
    const adapter = { ...store.zoneAdapter(), remove: async () => "in_use" as const };
    const r = await call(lightZoneDelete(adapter, []), { id: z.id });
    expect(!r.ok && r.error.code).toBe("light_zone.in_use");
  });

  it("an unknown zone: not found", async () => {
    const r = await call(remove(), { id: "00000000-0000-4000-8000-0000000000ff" });
    expect(!r.ok && r.error.code).toBe("light_zone.not_found");
  });
});

describe("US-LIC-05 read who uses a zone before the delete (issue 1917)", () => {
  const zoneOf = async (user = anna) => {
    const r = await call(create(), { name: "Lampe 3", luxCeiling: 100000 }, user);
    if (!r.ok) throw new Error("Create failed");
    return r.value;
  };
  const read = (userId: string, id: string, extra = fixedUsage([])) =>
    lightZoneUsersOf(store.zoneAdapter(), [store.locationUsage(), extra], userId, id);

  it("names the locations and the plants of every source that use the zone", async () => {
    const z = await zoneOf();
    await call(locationSetUp(store.locationAdapter()), {
      name: "Regal",
      lightZoneId: z.id,
      kind: "indoor",
    });
    const plant = { kind: "specimen", id: "e1", name: "Monstera Nr. 1" } as const;
    const r = await read("anna", z.id, fixedUsage([plant]));
    expect(r.ok && r.value).toEqual([
      { kind: "location", id: expect.any(String), name: "Regal" },
      plant,
    ]);
  });

  it("an unused zone has no users, and the read changes nothing", async () => {
    const z = await zoneOf();
    const r = await read("anna", z.id);
    expect(r.ok && r.value).toEqual([]);
    expect(store.zones).toHaveLength(1);
  });

  it("another account gets not_found for a foreign zone, exactly like for an unknown id (P-04)", async () => {
    const z = await zoneOf();
    const plant = { kind: "specimen", id: "e1", name: "Monstera Nr. 1" } as const;
    const foreign = await read("ben", z.id, fixedUsage([plant]));
    const unknown = await read("anna", "00000000-0000-4000-8000-0000000000ff");
    expect(!foreign.ok && foreign.error.code).toBe("light_zone.not_found");
    expect(!unknown.ok && unknown.error.code).toBe("light_zone.not_found");
    expect(foreign).toEqual(unknown);
  });

  it("the read agrees with the refusal of the delete: a zone with users is in use, a free one is not", async () => {
    const z = await zoneOf();
    const plant = { kind: "specimen", id: "e1", name: "Monstera Nr. 1" } as const;
    const users = await read("anna", z.id, fixedUsage([plant]));
    const refused = await call(remove(fixedUsage([plant])), { id: z.id });
    expect(users.ok && users.value).toEqual(!refused.ok ? refused.error.data : null);
  });
});

describe("US-LIC-05 default (FR-LIC-01)", () => {
  it("creates the four lamps of the specification for an account without zones", async () => {
    const r = await call(lightZoneDefault(store.zoneAdapter()), {});
    expect(r.ok && r.value.map((z) => [z.name, z.luxCeiling, z.ppfd, z.sortOrder])).toEqual([
      ["Zone 1 · Stecklingslicht", 1500, 36, 1],
      ["Zone 2", 15000, 300, 2],
      ["Zone 3", 100000, 1600, 3],
      ["Zone 4", 110000, 2000, 4],
    ]);
  });

  it("rejects if the account already has zones, and changes nothing", async () => {
    await call(create(), { name: "Eigene", luxCeiling: 5000 });
    const r = await call(lightZoneDefault(store.zoneAdapter()), {});
    expect(!r.ok && r.error.code).toBe("light_zone.not_empty");
    expect(store.zones).toHaveLength(1);
  });
});

describe("US-LIC-05 renaming changes no assignment (id instead of text)", () => {
  it("location stays assigned to the same zone after the zone is renamed", async () => {
    const z = await call(create(), { name: "Lampe 2", luxCeiling: 15000 });
    if (!z.ok) throw new Error("Create failed");
    const s = await call(locationSetUp(store.locationAdapter()), {
      name: "Regal",
      lightZoneId: z.value.id,
      kind: "indoor",
    });
    await call(lightZoneUpdate(store.zoneAdapter()), {
      id: z.value.id,
      name: "Unterholz",
      luxCeiling: 15000,
    });
    expect(s.ok && store.locations[0]?.lightZoneId).toBe(z.value.id);
    expect(store.locations[0]).toMatchObject({ name: "Regal", lightZoneId: z.value.id });
  });

  it("US-KI-15 P-10 issue 3406 an update of named fields writes those only, whatever else its input says", async () => {
    const z = await call(create(), { name: "Lampe 2", luxCeiling: 15000, ppfd: 300 });
    const s = await call(locationSetUp(store.locationAdapter()), {
      name: "Regal",
      kind: "outdoor",
    });
    if (!z.ok || !s.ok) throw new Error("Create failed");
    const only = new Set(["name"]);
    const zone = await call(lightZoneUpdate(store.zoneAdapter(), only), {
      id: z.value.id,
      name: "Neu",
      luxCeiling: 5,
      ppfd: null,
      daylight: true,
    });
    expect(zone.ok && zone.value).toMatchObject({ ...z.value, name: "Neu" });
    const place = await call(locationUpdate(store.locationAdapter(), only), {
      id: s.value.id,
      name: "Bad",
      kind: "indoor",
      lightZoneId: z.value.id,
    });
    expect(place.ok && place.value).toMatchObject({ ...s.value, name: "Bad" });
  });

  it("Q-123 P-10 issue 3406 a zone that moves up gets its new order number and nothing else", async () => {
    for (const [name, luxCeiling] of [
      ["Eins", 10],
      ["Zwei", 20],
      ["Drei", 40],
    ] as const)
      await call(create(), { name, luxCeiling });
    const adapter = store.zoneAdapter();
    const writes: object[] = [];
    const watched = {
      ...adapter,
      update: async (...args: Parameters<typeof adapter.update>) => {
        writes.push(args[2]);
        return adapter.update(...args);
      },
    };
    await call(lightZoneCreate(watched), { name: "Mitte", luxCeiling: 30 });
    expect(writes).toEqual([{ sortOrder: 4 }]);
  });

  it("renaming a location leaves zone and kind untouched", async () => {
    const z = await call(create(), { name: "Lampe 2", luxCeiling: 15000 });
    if (!z.ok) throw new Error("Create failed");
    const s = await call(locationSetUp(store.locationAdapter()), {
      name: "Regal",
      lightZoneId: z.value.id,
      kind: "outdoor",
    });
    if (!s.ok) throw new Error("Create failed");
    const r = await call(locationUpdate(store.locationAdapter()), {
      id: s.value.id,
      name: "Balkonregal",
      lightZoneId: z.value.id,
      kind: "outdoor",
    });
    expect(r.ok && r.value).toMatchObject({
      id: s.value.id,
      name: "Balkonregal",
      lightZoneId: z.value.id,
      kind: "outdoor",
    });
  });
});

describe("US-QS-24 zone labels", () => {
  it("US-EQU-03 after the word Zone in a sentence the name is the label without its leading Zone", () => {
    expect(zoneNameAfterZone("Zone 3")).toBe("3");
    expect(zoneNameAfterZone("Lampe 2")).toBe("2");
    expect(zoneNameAfterZone("Lampe 1")).toBe("1 · Stecklingslicht");
    expect(zoneNameAfterZone("Regal")).toBe("Regal");
    expect(zoneNameAfterZone("Zone Fensterbank")).toBe("Fensterbank");
  });

  it("US-QS-24 default-style names read Zone n, the lowest one names its role", () => {
    expect(zoneLabel("Lampe 2")).toBe("Zone 2");
    expect(zoneLabel("Zone 3")).toBe("Zone 3");
    expect(zoneLabel("Lampe 1")).toBe("Zone 1 · Stecklingslicht");
    expect(zoneLabel("Zone 1 · Stecklingslicht")).toBe("Zone 1 · Stecklingslicht");
  });

  it("US-QS-24 a name the keeper chose stays as typed", () => {
    expect(zoneLabel("Regal")).toBe("Regal");
    expect(zoneLabel("Lampe 2 links")).toBe("Lampe 2 links");
  });

  it("US-QS-32 inside a line joined by ' · ' the cutting light reads with brackets: 'Zone 1 (Stecklingslicht)'", () => {
    expect(zoneLabel("Zone 1 · Stecklingslicht", { inLine: true })).toBe(
      "Zone 1 (Stecklingslicht)",
    );
    expect(zoneLabel("Lampe 1", { inLine: true })).toBe("Zone 1 (Stecklingslicht)");
    expect(zoneLabel("Zone 1", { inLine: true })).toBe("Zone 1 (Stecklingslicht)");
  });

  it("US-QS-32 the bracket form changes only the cutting light; the other default zones read the same", () => {
    expect(zoneLabel("Zone 2", { inLine: true })).toBe("Zone 2");
    expect(zoneLabel("Lampe 3", { inLine: true })).toBe("Zone 3");
    expect(zoneLabel("Zone 4", { inLine: false })).toBe("Zone 4");
  });

  it("US-QS-32 a name the keeper chose stays as typed, also inside a joined line", () => {
    expect(zoneLabel("Regal (Keller)", { inLine: true })).toBe("Regal (Keller)");
    expect(zoneLabel("Regal", { inLine: true })).toBe("Regal");
  });

  it("US-QS-32 without the option the cutting light keeps the plain form for a standalone label", () => {
    expect(zoneLabel("Zone 1 · Stecklingslicht")).toBe("Zone 1 · Stecklingslicht");
    expect(zoneLabel("Lampe 1")).toBe("Zone 1 · Stecklingslicht");
    expect(zoneLabel("Lampe 1", {})).toBe("Zone 1 · Stecklingslicht");
  });

  it("US-QS-24 the defaults for new accounts no longer say Lampe", () => {
    expect(ZONE_DEFAULT.map((z) => z.name)).toEqual([
      "Zone 1 · Stecklingslicht",
      "Zone 2",
      "Zone 3",
      "Zone 4",
    ]);
  });
});
