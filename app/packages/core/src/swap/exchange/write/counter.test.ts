import { describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { swapCounter } from "../../index";
import { InMemoryExchange } from "../test-helpers";

const S1 = "00000000-0000-4000-8000-0000000000e1";
const SPECIMEN = "00000000-0000-4000-8000-0000000000c1";

function setup() {
  const swaps = new InMemoryExchange({});
  const idem = new InMemoryIdempotencyStore();
  let n = 0;
  const run = (input: unknown, user: string | null = "anna", key = `k${++n}`) =>
    execute(
      swapCounter({ swaps }),
      { idempotency: idem },
      {
        context: { userId: user },
        input,
        idempotencyKey: key,
      },
    );
  return { swaps, run };
}

describe("US-SOZ-10 changing the counter-offer of an open request", () => {
  it("passes the specimen and the text to the store for the caller only and reports the change", async () => {
    const { swaps, run } = setup();
    const r = await run({ swapId: S1, counterSpecimenId: SPECIMEN, counterText: "Lieber Ableger" });
    expect(r.ok && r.value).toEqual({ swapId: S1, changed: true });
    expect(swaps.counterChanges).toEqual([
      { userId: "anna", swapId: S1, specimenId: SPECIMEN, text: "Lieber Ableger" },
    ]);
  });

  it("a change without a specimen and without a text opens the return again", async () => {
    const { swaps, run } = setup();
    swaps.counterChanged = false;
    const r = await run({ swapId: S1 });
    expect(r.ok && r.value).toEqual({ swapId: S1, changed: false });
    expect(swaps.counterChanges).toEqual([
      { userId: "anna", swapId: S1, specimenId: null, text: null },
    ]);
  });

  it.each([
    ["not_found", "swap.not_found"],
    ["not_allowed", "swap.not_allowed"],
    ["counter_closed", "swap.counter_closed"],
    ["friendship_ended", "swap.friendship_ended"],
    ["counter_not_allowed", "swap.counter_not_allowed"],
    ["counter_unknown", "specimen.not_found"],
    ["counter_not_shared", "swap.counter_not_shared"],
  ] as const)("US-SOZ-10 the outcome %s is the stable error %s", async (outcome, code) => {
    const { swaps, run } = setup();
    swaps.counterOutcome = outcome;
    const r = await run({ swapId: S1, counterText: "Neu" });
    expect(!r.ok && r.error.code).toBe(code);
  });

  it("US-SOZ-10 a change of a request that is no longer open is refused as swap.counter_closed", async () => {
    const { swaps, run } = setup();
    swaps.counterOutcome = "counter_closed";
    const r = await run({ swapId: S1, counterSpecimenId: SPECIMEN });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.code).toBe("swap.counter_closed");
  });

  it("US-SOZ-10 refuses bad input before asking the store: unknown id, bad specimen, empty or too long text", async () => {
    const { swaps, run } = setup();
    for (const input of [
      {},
      { swapId: "x" },
      { swapId: S1, counterSpecimenId: "nicht-uuid" },
      { swapId: S1, counterText: "" },
      { swapId: S1, counterText: "x".repeat(501) },
    ]) {
      const r = await run(input);
      expect(!r.ok && r.error.code, JSON.stringify(input)).toBe("input.invalid");
    }
    expect(swaps.counterChanges).toEqual([]);
  });

  it("US-SOZ-10 needs sign-in; the same Idempotency-Key changes once", async () => {
    const { swaps, run } = setup();
    expect((await run({ swapId: S1, counterText: "Neu" }, null)).ok).toBe(false);
    await run({ swapId: S1, counterText: "Neu" }, "anna", "same");
    await run({ swapId: S1, counterText: "Neu" }, "anna", "same");
    expect(swaps.counterChanges).toHaveLength(1);
  });
});
