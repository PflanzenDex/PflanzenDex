import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../kernel/operation";
import { ERROR_TEXTS } from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { wishCandidates, wishSetZone } from "../index";
import { InMemoryWishes, ZoneStockStub } from "../test-helpers";

// US-WUN-01 / US-QS-32: the target light zone of an open wish can be changed or cleared on the wish page.
const ZONE_2 = "00000000-0000-4000-8000-0000000200a1";
const ZONE_3 = "00000000-0000-4000-8000-0000000300a1";
const BENS_ZONE = "00000000-0000-4000-8000-0000000300b1";
const OPEN = "00000000-0000-4000-8000-00000000e001";
const BOUGHT = "00000000-0000-4000-8000-00000000e002";
const DISCARDED = "00000000-0000-4000-8000-00000000e003";
const BENS = "00000000-0000-4000-8000-00000000b001";
const UNKNOWN = "00000000-0000-4000-8000-00000000f001";
const anna = { userId: "anna" };

let wishes: InMemoryWishes;
let idem: InMemoryIdempotencyStore;
let counter = 0;
const stock = new ZoneStockStub({
  anna: [
    { zoneId: ZONE_2, name: "Zone 2", count: 2 },
    { zoneId: ZONE_3, name: "Zone 3", count: 0 },
  ],
});

type Context = { userId: string | null };
const setZone = (
  wishId: unknown,
  targetZoneId: unknown,
  context: Context = anna,
  key = `k${++counter}`,
) =>
  execute(
    wishSetZone({ wishes }),
    { idempotency: idem },
    { context, input: { wishId, targetZoneId }, idempotencyKey: key },
  );
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? null : r.error?.code);
const row = (id: string) => wishes.rows.find((r) => r.id === id);

beforeEach(() => {
  wishes = new InMemoryWishes({ anna: [ZONE_2, ZONE_3], ben: [BENS_ZONE] });
  idem = new InMemoryIdempotencyStore();
  wishes.seed("anna", {
    id: OPEN,
    name: "Haworthia",
    german: "Zebrapflanze",
    difficulty: 2,
    reasoning: "Bleibt klein.",
    targetZoneId: ZONE_2,
  });
  wishes.seed("anna", { id: BOUGHT, name: "Cereus", status: "bought", targetZoneId: ZONE_2 });
  wishes.seed("anna", { id: DISCARDED, name: "Ficus", status: "discarded", targetZoneId: ZONE_2 });
  wishes.seed("ben", { id: BENS, name: "Bens Wunsch", targetZoneId: BENS_ZONE });
});

describe("US-WUN-01 the target zone of an open wish changes", () => {
  it("US-WUN-01 a new zone is saved: the answer carries the wish with the new zone, changed true", async () => {
    const r = await setZone(OPEN, ZONE_3);
    expect(r).toMatchObject({
      ok: true,
      value: { changed: true, wish: { id: OPEN, targetZoneId: ZONE_3, status: "wishlist" } },
    });
    expect(row(OPEN)?.targetZoneId).toBe(ZONE_3);
  });

  it("US-WUN-01 null clears the zone: the zone of the wish is unknown again (P-08)", async () => {
    const r = await setZone(OPEN, null);
    expect(r).toMatchObject({ ok: true, value: { changed: true, wish: { targetZoneId: null } } });
    expect(row(OPEN)?.targetZoneId).toBeNull();
  });

  it("US-WUN-01 the wish keeps all its other fields (P-10)", async () => {
    const before = { ...row(OPEN) };
    await setZone(OPEN, ZONE_3);
    expect(row(OPEN)).toEqual({ ...before, targetZoneId: ZONE_3 });
  });

  it("US-WUN-01 the answer says what changed and what comes next (P-09, P-10)", async () => {
    const r = await setZone(OPEN, ZONE_3);
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.hint.text).toBe(
      "„Zebrapflanze (Haworthia)“ hat jetzt eine neue Ziel-Lichtzone.",
    );
    expect(r.value.hint.nextAction.length).toBeGreaterThan(0);
    const cleared = await setZone(OPEN, null);
    if (!cleared.ok) throw new Error(cleared.error.code);
    expect(cleared.value.hint.text).toBe(
      "„Zebrapflanze (Haworthia)“ hat jetzt keine Ziel-Lichtzone mehr; sie ist unbekannt.",
    );
  });

  it("US-WUN-01 the candidate list ranks the wish with its new zone, and as unknown after clearing", async () => {
    const zoneOf = async () =>
      (await wishCandidates({ wishes, stock }, "anna")).candidates.find((c) => c.id === OPEN)?.zone;
    expect(await zoneOf()).toMatchObject({ id: ZONE_2 });
    await setZone(OPEN, ZONE_3);
    expect(await zoneOf()).toMatchObject({ id: ZONE_3 });
    await setZone(OPEN, null);
    expect(await zoneOf()).toBeNull();
  });
});

describe("US-WUN-01 the same zone: nothing to do, idempotent", () => {
  it("US-WUN-01 the zone it has already answers changed false, no error, nothing written", async () => {
    const writes = wishes.writes;
    const r = await setZone(OPEN, ZONE_2);
    expect(r).toMatchObject({
      ok: true,
      value: { changed: false, wish: { targetZoneId: ZONE_2 } },
    });
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.hint.text).toBe(
      "„Zebrapflanze (Haworthia)“ hat diese Ziel-Lichtzone schon; es wurde nichts geändert.",
    );
    expect(wishes.writes).toBe(writes);
  });

  it("US-WUN-01 the same Idempotency-Key replays the first answer and writes nothing again", async () => {
    const first = await setZone(OPEN, ZONE_3, anna, "same");
    const writes = wishes.writes;
    expect(await setZone(OPEN, ZONE_3, anna, "same")).toEqual(first);
    expect(wishes.writes).toBe(writes);
  });
});

describe("US-WUN-01 a bought or discarded wish keeps its zone (wish.not_open_for_zone)", () => {
  it("US-WUN-01 a bought wish is refused with wish.not_open_for_zone and nothing changes", async () => {
    const writes = wishes.writes;
    expect(code(await setZone(BOUGHT, ZONE_3))).toBe("wish.not_open_for_zone");
    expect(row(BOUGHT)?.targetZoneId).toBe(ZONE_2);
    expect(wishes.writes).toBe(writes);
  });

  it("US-WUN-01 a discarded wish is refused with wish.not_open_for_zone and nothing changes", async () => {
    expect(code(await setZone(DISCARDED, null))).toBe("wish.not_open_for_zone");
    expect(row(DISCARDED)?.targetZoneId).toBe(ZONE_2);
  });

  it("US-WUN-01 the refusal has a German text that says nothing changed", () => {
    expect(ERROR_TEXTS["wish.not_open_for_zone"]).toBe(
      "Dieser Wunsch ist gekauft oder verworfen. Die Ziel-Lichtzone lässt sich nur bei einem offenen Wunsch ändern; es wurde nichts geändert.",
    );
  });
});

describe("US-WUN-01 a zone that is not the keeper's own is refused, never corrected (P-03)", () => {
  it("US-WUN-01 an unknown zone is light_zone.not_found and the wish keeps its zone", async () => {
    const writes = wishes.writes;
    expect(code(await setZone(OPEN, UNKNOWN))).toBe("light_zone.not_found");
    expect(row(OPEN)?.targetZoneId).toBe(ZONE_2);
    expect(wishes.writes).toBe(writes);
  });

  it("US-WUN-01 a zone of another account looks like an unknown one: light_zone.not_found", async () => {
    expect(code(await setZone(OPEN, BENS_ZONE))).toBe("light_zone.not_found");
    expect(row(OPEN)?.targetZoneId).toBe(ZONE_2);
  });

  it("US-WUN-01 a missing zone is input.invalid, not a silent clear; a malformed id is input.invalid", async () => {
    expect(
      code(
        await execute(
          wishSetZone({ wishes }),
          { idempotency: idem },
          { context: anna, input: { wishId: OPEN }, idempotencyKey: "missing" },
        ),
      ),
    ).toBe("input.invalid");
    expect(code(await setZone(OPEN, "x"))).toBe("input.invalid");
    expect(code(await setZone(OPEN, ""))).toBe("input.invalid");
    expect(row(OPEN)?.targetZoneId).toBe(ZONE_2);
  });
});

describe("US-WUN-01 who may change a zone (P-04)", () => {
  it("US-WUN-01 a wish of another account looks like an unknown one: wish.not_found, its zone stays", async () => {
    expect(code(await setZone(BENS, ZONE_3, anna))).toBe("wish.not_found");
    expect(code(await setZone(BENS, null, anna))).toBe("wish.not_found");
    expect(row(BENS)?.targetZoneId).toBe(BENS_ZONE);
  });

  it("US-WUN-01 the owner of the wish can change it, with their own zone only", async () => {
    const ben = { userId: "ben" };
    expect(await setZone(BENS, null, ben)).toMatchObject({ ok: true, value: { changed: true } });
    expect(code(await setZone(BENS, ZONE_2, ben))).toBe("light_zone.not_found");
  });

  it("US-WUN-01 an unknown wish id is wish.not_found, a malformed id input.invalid", async () => {
    expect(code(await setZone(UNKNOWN, ZONE_2))).toBe("wish.not_found");
    expect(code(await setZone("x", ZONE_2))).toBe("input.invalid");
  });

  it("US-WUN-01 without sign-in nothing is changed", async () => {
    expect(code(await setZone(OPEN, ZONE_3, { userId: null }))).toBe("access.not_signed_in");
    expect(row(OPEN)?.targetZoneId).toBe(ZONE_2);
  });
});
