import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../kernel/operation";
import type { Operation } from "../kernel/operation";
import { InMemoryIdempotencyStore } from "../kernel/test-helpers";
import { lightZoneCreate, lightZoneDefault, lightZoneUpdate } from "./index";
import type { LightZone } from "./index";
import { InMemoryLight } from "./test-helpers";

// US-LIC-06 (owner answer Q-103): a light zone can be marked as daylight; the mark is a plain attribute of the zone.
let store: InMemoryLight;
let idem: InMemoryIdempotencyStore;
let counter = 0;
const anna = { userId: "anna" };
const ben = { userId: "ben" };

const call = <E, A>(op: Operation<E, A>, input: unknown, context = anna) =>
  execute(op, { idempotency: idem }, { context, input, idempotencyKey: `k${++counter}` });

const create = () => lightZoneCreate(store.zoneAdapter());
const update = () => lightZoneUpdate(store.zoneAdapter());

const made = async (input: Record<string, unknown>, context = anna): Promise<LightZone> => {
  const r = await call(create(), { luxCeiling: 15000, ...input }, context);
  if (!r.ok) throw new Error("Create failed");
  return r.value;
};

beforeEach(() => {
  store = new InMemoryLight();
  idem = new InMemoryIdempotencyStore();
});

describe("US-LIC-06 mark a light zone as daylight", () => {
  it("US-LIC-06 a zone created without the mark is no daylight zone", async () => {
    expect(await made({ name: "Regal" })).toMatchObject({ daylight: false });
  });

  it("US-LIC-06 a zone created with the mark carries it", async () => {
    expect(await made({ name: "Fensterbank", daylight: true })).toMatchObject({ daylight: true });
    expect(store.zones[0]?.daylight).toBe(true);
  });

  it("US-LIC-06 an update turns the mark on and off and changes no other value of the zone", async () => {
    const zone = await made({ name: "Fenster", ppfd: 300, sortOrder: 4 });
    const values = { id: zone.id, name: "Fenster", luxCeiling: 15000, ppfd: 300, sortOrder: 4 };
    const on = await call(update(), { ...values, daylight: true });
    expect(on.ok && on.value).toEqual({ ...zone, daylight: true });
    const off = await call(update(), { ...values, daylight: false });
    expect(off.ok && off.value).toEqual({ ...zone, daylight: false });
  });

  it("US-LIC-06 a request without the value keeps the stored mark of an existing zone", async () => {
    const zone = await made({ name: "Fenster", daylight: true });
    const r = await call(update(), { id: zone.id, name: "Fenster 2", luxCeiling: 12000 });
    expect(r.ok && r.value).toMatchObject({ name: "Fenster 2", luxCeiling: 12000, daylight: true });
    const again = await call(update(), {
      id: zone.id,
      name: "Fenster 2",
      luxCeiling: 12000,
      daylight: null,
    });
    expect(again.ok && again.value).toMatchObject({ daylight: true });
  });

  it.each([["yes"], [1], [0], ["true"], [{}], [[]]])(
    "US-LIC-06 a mark of %j is not yes or no: the create is refused and writes nothing",
    async (daylight) => {
      const r = await call(create(), { name: "Fenster", luxCeiling: 15000, daylight });
      expect(!r.ok && r.error.code).toBe("input.invalid");
      expect(!r.ok && r.error.details?.map((d) => d.field)).toEqual(["daylight"]);
      expect(store.zones).toHaveLength(0);
    },
  );

  it("US-LIC-06 an update with a mark that is not yes or no is refused and changes nothing", async () => {
    const zone = await made({ name: "Fenster", daylight: true });
    const r = await call(update(), {
      id: zone.id,
      name: "Fenster",
      luxCeiling: 15000,
      daylight: "nein",
    });
    expect(!r.ok && r.error.details?.map((d) => d.field)).toEqual(["daylight"]);
    expect(store.zones[0]?.daylight).toBe(true);
  });

  it("US-LIC-06 P-04 another account changes no mark: the answer is light_zone.not_found and the zone stays", async () => {
    const zone = await made({ name: "Fenster", daylight: true });
    const r = await call(
      update(),
      { id: zone.id, name: "Fenster", luxCeiling: 15000, daylight: false },
      ben,
    );
    expect(!r.ok && r.error.code).toBe("light_zone.not_found");
    expect(store.listZones("anna")[0]?.daylight).toBe(true);
    expect(store.listZones("ben")).toEqual([]);
  });

  it("US-LIC-06 a zone that moves up behind a new zone keeps its mark (the order follows the lux ceiling)", async () => {
    await made({ name: "Zone 1", luxCeiling: 1500, sortOrder: 1 });
    const bright = await made({ name: "Balkon", luxCeiling: 100000, daylight: true, sortOrder: 2 });
    await made({ name: "Dazwischen", luxCeiling: 50000, sortOrder: null });
    const own = store.listZones("anna");
    expect(own.map((z) => z.name)).toEqual(["Zone 1", "Dazwischen", "Balkon"]);
    expect(own.find((z) => z.id === bright.id)?.daylight).toBe(true);
  });

  it("US-LIC-06 the default zones are no daylight zones", async () => {
    const r = await call(lightZoneDefault(store.zoneAdapter()), {});
    expect(r.ok && r.value.map((z) => z.daylight)).toEqual([false, false, false, false]);
  });
});
