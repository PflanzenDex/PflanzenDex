import { describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import type { ManualUnlock, ManualUnlockStore } from "../unlock/open";
import {
  DEFAULT_KEEPER_STYLE,
  onboardingSetStyle,
  onboardingUndoStyleMany,
  readKeeperStyle,
  type KeeperStyleChoice,
  type KeeperStyleStore,
} from "./index";

class Styles implements KeeperStyleStore {
  readonly rows = new Map<string, KeeperStyleChoice>();
  async find(userId: string) {
    return this.rows.get(userId) ?? null;
  }
  async set(userId: string, style: "few" | "many", chosenOn: string) {
    const row = { style, chosenOn };
    this.rows.set(userId, row);
    return row;
  }
}

class Unlocks implements ManualUnlockStore {
  readonly rows = new Map<string, (ManualUnlock & { source?: string })[]>();
  async list(userId: string) {
    return this.rows.get(userId) ?? [];
  }
  async add(userId: string, id: string, unlockedOn: string, source = "tap") {
    const own = this.rows.get(userId) ?? [];
    const kept = own.find((r) => r.id === id);
    if (kept) return kept;
    const row = { id, unlockedOn, source };
    this.rows.set(userId, [...own, row]);
    return row;
  }
  async remove(userId: string, ids: readonly string[], source: "style_many") {
    const own = this.rows.get(userId) ?? [];
    const gone = own.filter((r) => ids.includes(r.id) && r.source === source);
    this.rows.set(
      userId,
      own.filter((r) => !gone.includes(r)),
    );
    return gone.map((r) => r.id);
  }
}

const setup = () => {
  const styles = new Styles();
  const unlocks = new Unlocks();
  const idempotency = new InMemoryIdempotencyStore();
  const locked: string[] = ["wishlist", "discover"];
  const op = onboardingSetStyle({
    styles,
    unlocks,
    // Mirrors the real source: under `many` nothing is locked.
    lockedFunctions: async (userId) =>
      (await readKeeperStyle(styles, userId)) === "few" ? locked : [],
  });
  const undoOp = onboardingUndoStyleMany({ styles, unlocks });
  let n = 0;
  const run = (userId: string, input: unknown) =>
    execute(op, { idempotency }, { context: { userId }, input, idempotencyKey: `k${++n}` });
  const undo = (userId: string, input: unknown, key = `u${++n}`) =>
    execute(undoOp, { idempotency }, { context: { userId }, input, idempotencyKey: key });
  return { styles, unlocks, run, undo };
};

const input = (style: unknown) => ({ style, on: "2026-10-18", timeZone: "Europe/Berlin" });

describe("US-ONB-03 keeper style", () => {
  it("US-ONB-03 an account without a stored choice counts as few (new accounts start with few)", async () => {
    expect(await readKeeperStyle(new Styles(), "anna")).toBe(DEFAULT_KEEPER_STYLE);
    expect(DEFAULT_KEEPER_STYLE).toBe("few");
  });

  it("US-ONB-03 stores the choice with the local date, and the style can be changed at any time", async () => {
    const { styles, run } = setup();
    expect(await run("anna", input("few"))).toMatchObject({
      ok: true,
      value: { style: "few", chosenOn: "2026-10-18" },
    });
    await run("anna", input("many"));
    expect(await readKeeperStyle(styles, "anna")).toBe("many");
  });

  it("US-ONB-03 from few to many the locked functions open with the switch date", async () => {
    const { unlocks, run } = setup();
    await run("anna", input("many"));
    expect(await unlocks.list("anna")).toEqual([
      { id: "wishlist", unlockedOn: "2026-10-18", source: "style_many" },
      { id: "discover", unlockedOn: "2026-10-18", source: "style_many" },
    ]);
  });

  it("US-ONB-03 from many back to few nothing that was opened is taken away (P-10)", async () => {
    const { unlocks, run } = setup();
    await run("anna", input("many"));
    await run("anna", { ...input("few"), on: "2026-11-01" });
    expect(await unlocks.list("anna")).toHaveLength(2);
    expect((await unlocks.list("anna"))[0]?.unlockedOn).toBe("2026-10-18");
  });

  it("US-ONB-03 choosing few records no unlock", async () => {
    const { unlocks, run } = setup();
    await run("anna", input("few"));
    expect(await unlocks.list("anna")).toEqual([]);
  });

  it("US-ONB-03 an unknown style is refused with a stable code and nothing is written", async () => {
    const { styles, unlocks, run } = setup();
    for (const bad of ["level3", "", null, 1]) {
      expect(await run("anna", input(bad))).toMatchObject({
        ok: false,
        error: { code: "input.invalid" },
      });
    }
    expect(await styles.find("anna")).toBeNull();
    expect(await unlocks.list("anna")).toEqual([]);
  });

  it("US-ONB-03 the choice of one account never touches another (P-04)", async () => {
    const { styles, run } = setup();
    await run("anna", input("many"));
    expect(await styles.find("ben")).toBeNull();
  });
});

describe("US-ONB-03 · F-0313 the switch to many tells what it opened", () => {
  it("US-ONB-03 · F-0313 from few to many the answer lists the functions this switch opened", async () => {
    const { run } = setup();
    expect(await run("anna", input("many"))).toMatchObject({
      ok: true,
      value: { style: "many", opened: ["wishlist", "discover"] },
    });
  });

  it("US-ONB-03 · F-0313 every other answer lists nothing: few, a repeated many, and a many that finds nothing locked", async () => {
    const { run } = setup();
    expect(await run("anna", input("few"))).toMatchObject({ ok: true, value: { opened: [] } });
    await run("anna", input("many"));
    expect(await run("anna", input("many"))).toMatchObject({ ok: true, value: { opened: [] } });
    expect(await run("anna", input("few"))).toMatchObject({ ok: true, value: { opened: [] } });
  });
});

const UNDO_ON = { on: "2026-10-18" };

describe("US-ONB-03 · F-0313 · SG-FEED-03 the undo of the switch to many", () => {
  it("US-ONB-03 · F-0313 the undo removes exactly the functions that switch opened and stores few again", async () => {
    const { styles, unlocks, run, undo } = setup();
    await run("anna", input("many"));
    expect(await undo("anna", { ids: ["wishlist", "discover"], ...UNDO_ON })).toMatchObject({
      ok: true,
      value: { style: "few", chosenOn: "2026-10-18", removed: ["wishlist", "discover"] },
    });
    expect(await unlocks.list("anna")).toEqual([]);
    expect(await readKeeperStyle(styles, "anna")).toBe("few");
  });

  it("US-ONB-03 · F-0313 · P-10 the undo never removes a function the keeper opened by tap, nor an id it was not given", async () => {
    const { unlocks, run, undo } = setup();
    await unlocks.add("anna", "wishlist", "2026-10-01", "tap");
    await run("anna", input("many"));
    await unlocks.add("anna", "anniversaries", "2026-10-02", "style_many");
    const answer = await undo("anna", { ids: ["wishlist", "discover"], ...UNDO_ON });
    expect(answer).toMatchObject({ ok: true, value: { removed: ["discover"] } });
    expect((await unlocks.list("anna")).map((r) => r.id)).toEqual(["wishlist", "anniversaries"]);
  });

  it("US-ONB-03 · F-0313 while the style is few the undo is refused with a stable code and nothing is written", async () => {
    const { styles, unlocks, run, undo } = setup();
    await run("anna", input("many"));
    await run("anna", { ...input("few"), on: "2026-10-19" });
    expect(await undo("anna", { ids: ["wishlist"], ...UNDO_ON })).toMatchObject({
      ok: false,
      error: { code: "onboarding.style_not_many" },
    });
    expect(await unlocks.list("anna")).toHaveLength(2);
    expect(await styles.find("anna")).toEqual({ style: "few", chosenOn: "2026-10-19" });
  });

  it("US-ONB-03 · F-0313 an account that never chose counts as few: the undo is refused", async () => {
    const { undo } = setup();
    expect(await undo("anna", { ids: ["wishlist"], ...UNDO_ON })).toMatchObject({
      ok: false,
      error: { code: "onboarding.style_not_many" },
    });
  });

  it("US-ONB-03 · F-0313 invalid input is refused before anything is written", async () => {
    const { styles, unlocks, run, undo } = setup();
    await run("anna", input("many"));
    for (const bad of [
      { ids: [], ...UNDO_ON },
      { ids: ["teleport"], ...UNDO_ON },
      { ids: "wishlist", ...UNDO_ON },
      { ids: [3], ...UNDO_ON },
      { ...UNDO_ON },
      { ids: ["wishlist"], on: "2026-02-30" },
      { ids: ["wishlist"] },
    ])
      expect(await undo("anna", bad)).toMatchObject({
        ok: false,
        error: { code: "input.invalid" },
      });
    expect(await unlocks.list("anna")).toHaveLength(2);
    expect(await readKeeperStyle(styles, "anna")).toBe("many");
  });

  it("US-ONB-03 · F-0313 a call without an idempotency key writes nothing, the same key does not write twice", async () => {
    const { unlocks, run, undo } = setup();
    await run("anna", input("many"));
    const body = { ids: ["wishlist", "discover"], ...UNDO_ON };
    expect(
      await execute(
        onboardingUndoStyleMany({ styles: new Styles(), unlocks }),
        { idempotency: new InMemoryIdempotencyStore() },
        { context: { userId: "anna" }, input: body, idempotencyKey: undefined },
      ),
    ).toMatchObject({ ok: false, error: { code: "idempotency.key_missing" } });
    expect(await unlocks.list("anna")).toHaveLength(2);
    const first = await undo("anna", body, "same");
    await run("anna", input("many"));
    expect(await undo("anna", body, "same")).toEqual(first);
    // The replay answered from the stored result: the functions the second switch opened are still open.
    expect(await unlocks.list("anna")).toHaveLength(2);
  });

  it("US-ONB-03 · F-0313 · P-04 the undo of one account never touches another", async () => {
    const { styles, unlocks, run, undo } = setup();
    await run("anna", input("many"));
    await run("ben", input("many"));
    await undo("anna", { ids: ["wishlist", "discover"], ...UNDO_ON });
    expect(await unlocks.list("ben")).toHaveLength(2);
    expect(await readKeeperStyle(styles, "ben")).toBe("many");
  });
});
