import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import {
  MAX_RESTORED,
  specimenReattachLocation,
  specimenRestoreLocations,
  specimenSetLightZone,
  specimenSetLocation,
} from "../index";
import { InMemorySpecimens } from "../shared/test-helpers";
import { ReattachStub } from "./reattach-stub";

const SPECIES = "11111111-1111-4111-8111-111111111111";
const LOC_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LOC_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const LOC_BEN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const anna = { userId: "anna" };

let specimens: InMemorySpecimens;
let stub: ReattachStub;
let idem: InMemoryIdempotencyStore;
let counter = 0;

const locate = (
  specimenId: unknown,
  locationId: unknown,
  opt: { context?: { userId: string | null }; key?: string } = {},
) =>
  execute(
    specimenSetLocation({ specimens }),
    { idempotency: idem },
    {
      context: opt.context ?? anna,
      input: { specimenId, locationId },
      idempotencyKey: opt.key ?? `k${++counter}`,
    },
  );

const create = async (
  userId: string,
  name: string,
  extra: { locationId?: string | null; status?: "plant" | "cutting" } = {},
) => {
  const r = await specimens.create(userId, {
    speciesId: SPECIES,
    name,
    marker: null,
    locationId: extra.locationId ?? null,
    caughtAt: "2026-09-01",
    status: extra.status ?? "plant",
  });
  if (typeof r === "string") throw new Error(r);
  return r;
};

beforeEach(() => {
  const known = { anna: [LOC_A, LOC_B], ben: [LOC_BEN] };
  specimens = new InMemorySpecimens(known);
  stub = new ReattachStub(specimens, known);
  idem = new InMemoryIdempotencyStore();
});

describe("US-PHA-03 set the location of a specimen", () => {
  it("US-PHA-03: a specimen without a location gets the chosen one, everything else stays", async () => {
    const z = await create("anna", "Bogenhanf");
    const r = await locate(z.id, LOC_A);
    expect(r.ok && r.value).toEqual({ ...z, locationId: LOC_A });
  });

  it("US-PHA-03: a cutting can be placed too, it stays a cutting (US-BES-04)", async () => {
    const z = await create("anna", "Steckling", { status: "cutting" });
    const r = await locate(z.id, LOC_B);
    expect(r.ok && r.value).toMatchObject({ status: "cutting", locationId: LOC_B });
  });

  it("US-PHA-03: setting the same location again is a no-op and succeeds with a new key (idempotent, US-QS-03)", async () => {
    const z = await create("anna", "Bogenhanf", { locationId: LOC_A });
    const first = await locate(z.id, LOC_A);
    const second = await locate(z.id, LOC_A);
    expect(first.ok && second.ok && second.value).toEqual(first.ok && first.value);
    expect(specimens.rows.filter((row) => row.locationId === LOC_A)).toHaveLength(1);
  });

  it("US-PHA-03: the same key twice writes once and answers the same", async () => {
    const z = await create("anna", "Bogenhanf");
    const first = await locate(z.id, LOC_A, { key: "same" });
    const writes = specimens.writes;
    const again = await locate(z.id, LOC_A, { key: "same" });
    expect(again).toEqual(first);
    expect(specimens.writes).toBe(writes);
  });

  it("US-PHA-03: an archived specimen stays unchanged and reports specimen.archived (US-BES-07)", async () => {
    const z = await create("anna", "Alt");
    await specimens.archive("anna", z.id, "eingegangen", "2026-10-01");
    const before = specimens.writes;
    const r = await locate(z.id, LOC_A);
    expect(!r.ok && r.error.code).toBe("specimen.archived");
    expect(specimens.writes).toBe(before);
  });

  it("US-PHA-03: a foreign specimen looks like an unknown one (P-04)", async () => {
    const foreign = await create("ben", "Bens Pflanze", { locationId: LOC_BEN });
    const r = await locate(foreign.id, LOC_A);
    expect(!r.ok && r.error.code).toBe("specimen.not_found");
    expect((await specimens.find("ben", foreign.id))?.locationId).toBe(LOC_BEN);
  });

  it("US-PHA-03: a location of another account is refused and nothing is written (P-04)", async () => {
    const z = await create("anna", "Bogenhanf");
    const before = specimens.writes;
    const r = await locate(z.id, LOC_BEN);
    expect(!r.ok && r.error.code).toBe("location.not_found");
    expect(specimens.writes).toBe(before);
    expect((await specimens.find("anna", z.id))?.locationId).toBeNull();
  });

  it("US-PHA-03: free text instead of IDs writes nothing and reports input.invalid with both fields", async () => {
    const r = await locate("Bogenhanf", "Fensterbank");
    expect(r).toMatchObject({
      ok: false,
      error: {
        code: "input.invalid",
        details: [
          { field: "specimenId", code: "input.invalid" },
          { field: "locationId", code: "input.invalid" },
        ],
      },
    });
    expect(specimens.writes).toBe(0);
  });

  it("US-PHA-03: without sign-in nothing happens", async () => {
    const z = await create("anna", "Bogenhanf");
    const r = await locate(z.id, LOC_A, { context: { userId: null } });
    expect(!r.ok && r.error.code).toBe("access.not_signed_in");
  });
});

const ZONE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ZONE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ZONE_BEN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

let zoned: InMemorySpecimens;

const setZone = (
  specimenId: unknown,
  lightZoneId: unknown,
  opt: { context?: { userId: string | null }; key?: string } = {},
) =>
  execute(
    specimenSetLightZone({ specimens: zoned }),
    { idempotency: idem },
    {
      context: opt.context ?? anna,
      input: { specimenId, lightZoneId },
      idempotencyKey: opt.key ?? `k${++counter}`,
    },
  );

const createZoned = async (userId: string, name: string, status: "plant" | "cutting" = "plant") => {
  const r = await zoned.create(userId, {
    speciesId: SPECIES,
    name,
    marker: null,
    locationId: null,
    caughtAt: "2026-09-01",
    status,
  });
  if (typeof r === "string") throw new Error(r);
  return r;
};

beforeEach(() => {
  zoned = new InMemorySpecimens({}, { anna: [ZONE_A, ZONE_B], ben: [ZONE_BEN] });
  idem = new InMemoryIdempotencyStore();
});

describe("US-LIC-02 / US-BES-04 own light zone of a specimen", () => {
  it("US-LIC-02: Given a specimen without a zone, when I choose one of my zones, then the specimen carries it and nothing else changes", async () => {
    const z = await createZoned("anna", "Bogenhanf");
    const r = await setZone(z.id, ZONE_A);
    expect(r.ok && r.value).toEqual({ ...z, lightZoneId: ZONE_A });
  });

  it("US-LIC-02: Given a specimen with its own zone, when I clear it with null, then the zone is derived again", async () => {
    const z = await createZoned("anna", "Bogenhanf");
    await setZone(z.id, ZONE_A);
    const r = await setZone(z.id, null);
    expect(r.ok && r.value.lightZoneId).toBeNull();
  });

  it("US-BES-04: a cutting may carry the field", async () => {
    const z = await createZoned("anna", "Ableger", "cutting");
    const r = await setZone(z.id, ZONE_B);
    expect(r.ok && r.value.lightZoneId).toBe(ZONE_B);
  });

  it("US-QS-03: the same Idempotency-Key writes once, the same zone again changes nothing", async () => {
    const z = await createZoned("anna", "Bogenhanf");
    await setZone(z.id, ZONE_A, { key: "same" });
    const writes = zoned.writes;
    await setZone(z.id, ZONE_A, { key: "same" });
    expect(zoned.writes).toBe(writes);
    const again = await setZone(z.id, ZONE_A);
    expect(again.ok && again.value.lightZoneId).toBe(ZONE_A);
  });

  it("QG-D1, P-04: a zone of another account is refused as light_zone.not_found and nothing is written", async () => {
    const z = await createZoned("anna", "Bogenhanf");
    const r = await setZone(z.id, ZONE_BEN);
    expect(!r.ok && r.error.code).toBe("light_zone.not_found");
    expect((await zoned.find("anna", z.id))?.lightZoneId ?? null).toBeNull();
  });

  it("QG-D1, P-04: a foreign specimen looks like an unknown one", async () => {
    const foreign = await createZoned("ben", "Bens Pflanze");
    const r = await setZone(foreign.id, ZONE_A);
    expect(!r.ok && r.error.code).toBe("specimen.not_found");
    expect((await zoned.find("ben", foreign.id))?.lightZoneId ?? null).toBeNull();
  });

  it("US-BES-07: an archived specimen stays unchanged", async () => {
    const z = await createZoned("anna", "Bogenhanf");
    await zoned.archive("anna", z.id, "eingegangen", "2026-10-01");
    const r = await setZone(z.id, ZONE_A);
    expect(!r.ok && r.error.code).toBe("specimen.archived");
  });

  it("P-03: a malformed ID is refused before anything is written", async () => {
    const z = await createZoned("anna", "Bogenhanf");
    const r = await setZone(z.id, "not-an-id");
    expect(!r.ok && r.error.code).toBe("input.invalid");
  });

  it("P-03: without a signed-in account nothing is written", async () => {
    const z = await createZoned("anna", "Bogenhanf");
    const r = await setZone(z.id, ZONE_A, { context: { userId: null } });
    expect(r.ok).toBe(false);
    expect((await zoned.find("anna", z.id))?.lightZoneId ?? null).toBeNull();
  });
});

describe("US-LIC-05 give the location back to the plants that a delete released", () => {
  const reattach = (locationId: unknown, specimenIds: unknown, context = anna) =>
    execute(
      specimenReattachLocation({ specimens: stub }),
      { idempotency: idem },
      { context, input: { locationId, specimenIds }, idempotencyKey: `k${++counter}` },
    );

  /** An archived plant at LOC_A, released as the delete of LOC_A does it. */
  const released = async (name: string) => {
    const z = await create("anna", name, { locationId: LOC_A });
    await specimens.archive("anna", z.id, null, "2026-10-01");
    stub.releaseLocation("anna", LOC_A);
    return z;
  };

  it("US-LIC-05: an archived plant that lost its location gets the new one and stays archived", async () => {
    const z = await released("Alter Efeu");
    expect((await specimens.find("anna", z.id))?.locationId).toBeNull();
    const r = await reattach(LOC_B, [z.id]);
    expect(r.ok && r.value).toEqual({ reattached: [z.id] });
    expect(await specimens.find("anna", z.id)).toMatchObject({
      locationId: LOC_B,
      status: "archived",
    });
  });

  it("US-LIC-05: a plant that has a location since stays where it is, and is not named", async () => {
    const a = await released("Alter Efeu");
    const b = await create("anna", "Neue Hoya", { locationId: LOC_A });
    const r = await reattach(LOC_B, [a.id, b.id]);
    expect(r.ok && r.value).toEqual({ reattached: [a.id] });
    expect((await specimens.find("anna", b.id))?.locationId).toBe(LOC_A);
  });

  it("US-LIC-05: a location of another account is refused and nothing is written (P-04)", async () => {
    const z = await released("Alter Efeu");
    const before = specimens.writes;
    const r = await reattach(LOC_BEN, [z.id]);
    expect(!r.ok && r.error.code).toBe("location.not_found");
    expect(specimens.writes).toBe(before);
    expect((await specimens.find("anna", z.id))?.locationId).toBeNull();
  });

  it("US-LIC-05: a plant of another account is left alone (P-04)", async () => {
    const foreign = await create("ben", "Bens Pflanze");
    const r = await reattach(LOC_A, [foreign.id]);
    expect(r.ok && r.value).toEqual({ reattached: [] });
    expect((await specimens.find("ben", foreign.id))?.locationId).toBeNull();
  });

  it("US-LIC-05: an empty list or free text writes nothing and reports input.invalid", async () => {
    expect(await reattach(LOC_A, [])).toMatchObject({
      ok: false,
      error: { code: "input.invalid" },
    });
    expect(await reattach("Bad", ["Efeu"])).toMatchObject({
      ok: false,
      error: { code: "input.invalid" },
    });
    expect(specimens.writes).toBe(0);
  });
});

const restore = (
  assignments: unknown,
  opt: { context?: { userId: string | null }; key?: string } = {},
) =>
  execute(
    specimenRestoreLocations({ specimens }),
    { idempotency: idem },
    {
      context: opt.context ?? anna,
      input: { assignments },
      idempotencyKey: opt.key ?? `k${++counter}`,
    },
  );

const back = (specimenId: string, locationId: string | null) => ({ specimenId, locationId });
const locationOf = async (userId: string, id: string) =>
  (await specimens.find(userId, id))?.locationId;
const UNKNOWN = "99999999-9999-4999-8999-999999999999";

describe("US-QS-32 put plants back where they stood (specimen.restore_locations)", () => {
  it("US-QS-32: each plant gets its own earlier location back, or none, and nothing else changes", async () => {
    const a = await create("anna", "Bogenhanf", { locationId: LOC_B });
    const b = await create("anna", "Hoya", { locationId: LOC_B, status: "cutting" });
    const r = await restore([back(a.id, LOC_A), back(b.id, null)]);
    expect(r.ok && r.value).toEqual({
      specimens: [
        { ...a, locationId: LOC_A },
        { ...b, locationId: null },
      ],
    });
    expect([await locationOf("anna", a.id), await locationOf("anna", b.id)]).toEqual([LOC_A, null]);
  });

  it.each([
    ["a plant archived meanwhile", "specimen.archived"],
    ["a plant of another account (P-04)", "specimen.not_found"],
    ["an unknown plant", "specimen.not_found"],
    ["a location of another account (P-04)", "location.not_found"],
    ["a location that is gone", "location.not_found"],
  ])("US-QS-32: %s restores none of the plants (%s)", async (label, code) => {
    const first = await create("anna", "Bogenhanf", { locationId: LOC_B });
    const second = await create("anna", "Hoya", { locationId: LOC_B });
    if (label.startsWith("a plant archived"))
      await specimens.archive("anna", second.id, "eingegangen", "2026-10-01");
    const foreign = await create("ben", "Bens Pflanze", { locationId: LOC_BEN });
    const bad: Record<string, ReturnType<typeof back>> = {
      "a plant archived meanwhile": back(second.id, LOC_A),
      "a plant of another account (P-04)": back(foreign.id, LOC_A),
      "an unknown plant": back(UNKNOWN, LOC_A),
      "a location of another account (P-04)": back(second.id, LOC_BEN),
      "a location that is gone": back(second.id, UNKNOWN),
    };
    const before = specimens.writes;
    const r = await restore([back(first.id, null), bad[label]]);
    expect(!r.ok && r.error.code).toBe(code);
    expect(specimens.writes).toBe(before);
    expect(await locationOf("anna", first.id)).toBe(LOC_B);
    expect(await locationOf("ben", foreign.id)).toBe(LOC_BEN);
  });

  it("US-QS-32: at most 100 plants and at least one, each plant once, else input.invalid and no write", async () => {
    const z = await create("anna", "Bogenhanf", { locationId: LOC_B });
    const many = (count: number) =>
      Array.from({ length: count }, (_, i) =>
        back(`${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`, null),
      );
    const bad: unknown[] = [
      [],
      many(MAX_RESTORED + 1),
      [back(z.id, LOC_A), back(z.id.toUpperCase(), null)],
      [{ specimenId: z.id }],
      [{ specimenId: z.id, locationId: "Fensterbank" }],
      [{ specimenId: "Bogenhanf", locationId: null }],
      [null],
      "alle",
      undefined,
    ];
    const before = specimens.writes;
    for (const assignments of bad)
      expect(await restore(assignments)).toMatchObject({
        ok: false,
        error: { code: "input.invalid", details: [{ field: "assignments" }] },
      });
    expect(specimens.writes).toBe(before);
    // A full list passes the check: the store then answers (here: the plants do not exist).
    const full = await restore(many(MAX_RESTORED));
    expect(!full.ok && full.error.code).toBe("specimen.not_found");
  });

  it("US-QS-32, US-QS-03: the same key twice writes once and answers the same", async () => {
    const z = await create("anna", "Bogenhanf", { locationId: LOC_B });
    const first = await restore([back(z.id, null)], { key: "undo" });
    const writes = specimens.writes;
    expect(await restore([back(z.id, null)], { key: "undo" })).toEqual(first);
    expect(specimens.writes).toBe(writes);
  });

  it("US-QS-32: without a sign-in nothing is written", async () => {
    const z = await create("anna", "Bogenhanf", { locationId: LOC_B });
    const r = await restore([back(z.id, null)], { context: { userId: null } });
    expect(!r.ok && r.error.code).toBe("access.not_signed_in");
    expect(await locationOf("anna", z.id)).toBe(LOC_B);
  });
});
