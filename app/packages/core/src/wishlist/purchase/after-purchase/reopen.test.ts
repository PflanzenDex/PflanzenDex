import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { ERROR_TEXTS } from "../../../kernel";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import {
  wishBought,
  wishBuy,
  wishCandidates,
  wishDiscard,
  wishDiscarded,
  wishReopen,
} from "../../index";
import { InMemoryWishes, ZoneStockStub } from "../../test-helpers";

// US-WUN-03: a bought or discarded plant wish can become open again ("Wieder offen"), nothing is lost (P-10).
const DISCARDED = "00000000-0000-4000-8000-00000000d001";
const BOUGHT = "00000000-0000-4000-8000-00000000d002";
const LINKED = "00000000-0000-4000-8000-00000000d003";
const OPEN = "00000000-0000-4000-8000-00000000d004";
const BENS = "00000000-0000-4000-8000-00000000b001";
const UNKNOWN = "00000000-0000-4000-8000-00000000f001";
const SPECIMEN = "00000000-0000-4000-8000-0000000c0001";
const anna = { userId: "anna" };

let wishes: InMemoryWishes;
let idem: InMemoryIdempotencyStore;
let counter = 0;
const stock = new ZoneStockStub({});

type Context = { userId: string | null };
const reopen = (wishId: unknown, context: Context = anna, key = `k${++counter}`) =>
  execute(
    wishReopen({ wishes }),
    { idempotency: idem },
    { context, input: { wishId }, idempotencyKey: key },
  );
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? null : r.error?.code);
const row = (id: string) => wishes.rows.find((r) => r.id === id);

beforeEach(() => {
  wishes = new InMemoryWishes();
  idem = new InMemoryIdempotencyStore();
  wishes.seed("anna", {
    id: DISCARDED,
    name: "Haworthia",
    german: "Zebrapflanze",
    difficulty: 2,
    reasoning: "Bleibt klein.",
    status: "discarded",
  });
  wishes.seed("anna", { id: BOUGHT, name: "Cereus", status: "bought" });
  wishes.seed("anna", { id: LINKED, name: "Aloe vera", status: "bought", specimenId: SPECIMEN });
  wishes.seed("anna", { id: OPEN, name: "Ficus lyrata" });
  wishes.seed("ben", { id: BENS, name: "Bens Wunsch", status: "discarded" });
});

describe("US-WUN-03 a discarded wish becomes open again (Wieder offen)", () => {
  it("US-WUN-03 a discarded wish becomes open: it leaves 'Verworfen' and is back in the candidate list", async () => {
    const r = await reopen(DISCARDED);
    expect(r).toMatchObject({ ok: true, value: { changed: true, wish: { status: "wishlist" } } });
    expect((await wishDiscarded({ wishes }, "anna")).discarded).toEqual([]);
    const ids = (await wishCandidates({ wishes, stock }, "anna")).candidates.map((c) => c.id);
    expect(ids).toContain(DISCARDED);
  });

  it("US-WUN-03 the wish keeps all its other fields (P-10)", async () => {
    const before = { ...row(DISCARDED) };
    await reopen(DISCARDED);
    expect(row(DISCARDED)).toEqual({ ...before, status: "wishlist" });
  });

  it("US-WUN-03 the answer says what happened and where the wish is now (P-09, P-10)", async () => {
    const r = await reopen(DISCARDED);
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.hint.text).toBe(
      "„Zebrapflanze (Haworthia)“ ist wieder offen und steht auf der Wunschliste.",
    );
    expect(r.value.hint.nextAction.length).toBeGreaterThan(0);
  });

  it("US-WUN-03 the next action names the 'Wunsch verwerfen' button the keeper sees, not the removed 'Verwerfen'", async () => {
    const r = await reopen(DISCARDED);
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.hint.nextAction).toBe(
      "Öffne ihn dort und tippe auf „Gekauft“ oder „Wunsch verwerfen“, sobald du dich entschieden hast.",
    );
    expect(r.value.hint.nextAction).not.toContain("„Verwerfen“");
  });
});

describe("US-WUN-03 a bought wish without a specimen becomes open again", () => {
  it("US-WUN-03 a bought wish becomes open: it leaves 'Gekauft' and is back in the candidate list", async () => {
    const r = await reopen(BOUGHT);
    expect(r).toMatchObject({ ok: true, value: { changed: true, wish: { status: "wishlist" } } });
    expect((await wishBought({ wishes }, "anna")).bought.map((w) => w.id)).toEqual([LINKED]);
    const ids = (await wishCandidates({ wishes, stock }, "anna")).candidates.map((c) => c.id);
    expect(ids).toContain(BOUGHT);
  });

  it("US-WUN-03 a wish that was bought by mistake can be bought or discarded again", async () => {
    const buy = (wishId: string) =>
      execute(
        wishBuy({ wishes }),
        { idempotency: idem },
        { context: anna, input: { wishId }, idempotencyKey: `buy${++counter}` },
      );
    await reopen(BOUGHT);
    expect(await buy(BOUGHT)).toMatchObject({ ok: true, value: { changed: true } });
    await reopen(BOUGHT);
    const discard = await execute(
      wishDiscard({ wishes }),
      { idempotency: idem },
      { context: anna, input: { wishId: BOUGHT }, idempotencyKey: `discard${++counter}` },
    );
    expect(discard).toMatchObject({ ok: true, value: { changed: true } });
  });
});

// FR-WUN-06: only open wishes hold a name, so a reopen whose name an open wish holds again is refused with the
// stable code `wish.reopen_name_taken` (its own text, not the one of a create), and nothing is written.
const HOLDER = "00000000-0000-4000-8000-00000000d006";
const HOLDER_FOLDED = "00000000-0000-4000-8000-00000000d007";
describe("FR-WUN-06 US-WUN-03 reopening a name that an open wish holds (wish.reopen_name_taken)", () => {
  it("FR-WUN-06 US-WUN-03 a discarded wish whose name an open wish holds is wish.reopen_name_taken and changes nothing", async () => {
    wishes.seed("anna", { id: HOLDER, name: "Haworthia", status: "wishlist" });
    const writes = wishes.writes;
    expect(code(await reopen(DISCARDED))).toBe("wish.reopen_name_taken");
    expect(row(DISCARDED)).toMatchObject({ status: "discarded" });
    expect(row(HOLDER)).toMatchObject({ status: "wishlist" });
    expect(wishes.writes).toBe(writes);
  });

  it("FR-WUN-06 US-WUN-03 a bought wish whose name an open wish holds in another letter case is wish.reopen_name_taken", async () => {
    wishes.seed("anna", { id: HOLDER_FOLDED, name: "CEREUS", status: "wishlist" });
    expect(code(await reopen(BOUGHT))).toBe("wish.reopen_name_taken");
    expect(row(BOUGHT)).toMatchObject({ status: "bought" });
  });

  it("FR-WUN-06 P-04 US-WUN-03 an open wish of another account does not block the reopen", async () => {
    wishes.seed("ben", { id: HOLDER, name: "Haworthia", status: "wishlist" });
    expect(await reopen(DISCARDED)).toMatchObject({
      ok: true,
      value: { changed: true, wish: { status: "wishlist" } },
    });
  });

  it("FR-WUN-06 US-WUN-03 the refusal carries the German text of wish.reopen_name_taken", () => {
    expect(ERROR_TEXTS["wish.reopen_name_taken"]).toBe(
      "Ein offener Wunsch heißt schon so. Benenne ihn erst um oder verwirf ihn, dann kannst du diesen wieder öffnen.",
    );
  });
});

describe("US-WUN-03 a bought wish with a specimen stays bought (wish.has_specimen)", () => {
  it("US-WUN-03 a wish linked to a specimen is refused with wish.has_specimen and nothing changes", async () => {
    const writes = wishes.writes;
    expect(code(await reopen(LINKED))).toBe("wish.has_specimen");
    expect(row(LINKED)).toMatchObject({ status: "bought", specimenId: SPECIMEN });
    expect(wishes.writes).toBe(writes);
  });

  it("US-WUN-03 the refusal has a German text that says the wish stays bought and the plant stays", () => {
    expect(ERROR_TEXTS["wish.has_specimen"]).toBe(
      "Aus diesem Wunsch ist schon eine Pflanze geworden. Er bleibt gekauft, und die Pflanze bleibt in deiner Sammlung; es wurde nichts geändert.",
    );
  });
});

describe("US-WUN-03 an open wish: nothing to do, idempotent", () => {
  it("US-WUN-03 an open wish answers changed false with 'already open', no error, nothing written", async () => {
    const writes = wishes.writes;
    const r = await reopen(OPEN);
    expect(r).toMatchObject({ ok: true, value: { changed: false, wish: { status: "wishlist" } } });
    if (!r.ok) throw new Error(r.error.code);
    expect(r.value.hint.text).toBe(
      "„Ficus lyrata“ ist schon offen; es wurde nichts geändert. Du findest ihn auf der Wunschliste.",
    );
    expect(wishes.writes).toBe(writes);
  });

  it("US-WUN-03 reopening twice with new keys writes once (idempotent)", async () => {
    await reopen(DISCARDED);
    const writes = wishes.writes;
    expect(await reopen(DISCARDED)).toMatchObject({ ok: true, value: { changed: false } });
    expect(wishes.writes).toBe(writes);
  });

  it("US-WUN-03 the same Idempotency-Key replays the first answer and writes nothing again", async () => {
    const first = await reopen(DISCARDED, anna, "same");
    const writes = wishes.writes;
    expect(await reopen(DISCARDED, anna, "same")).toEqual(first);
    expect(wishes.writes).toBe(writes);
  });
});

describe("US-WUN-03 who may reopen (P-04)", () => {
  it("US-WUN-03 a wish of another account looks like an unknown one: wish.not_found, it stays discarded", async () => {
    expect(code(await reopen(BENS, anna))).toBe("wish.not_found");
    expect(row(BENS)?.status).toBe("discarded");
  });

  it("US-WUN-03 an unknown id is wish.not_found, a malformed id input.invalid", async () => {
    expect(code(await reopen(UNKNOWN))).toBe("wish.not_found");
    expect(code(await reopen("x"))).toBe("input.invalid");
  });

  it("US-WUN-03 without sign-in nothing is reopened", async () => {
    expect(code(await reopen(DISCARDED, { userId: null }))).toBe("access.not_signed_in");
    expect(row(DISCARDED)?.status).toBe("discarded");
  });
});
