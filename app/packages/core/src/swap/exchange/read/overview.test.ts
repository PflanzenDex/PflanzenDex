import { describe, expect, it } from "vitest";
import { swapOverview } from "../../index";
import { InMemoryExchange } from "../test-helpers";
import type { StoredSwapSide } from "../types";

const side = (extra: Partial<StoredSwapSide> = {}): StoredSwapSide => ({
  visibleFrom: "2026-10-01T10:00:00.000Z",
  counterChangedAt: null,
  swapId: "s1",
  role: "giver",
  otherId: "ben",
  otherName: "Ben",
  offerId: "o1",
  specimenName: null,
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  type: "cutting",
  mode: "swap",
  counterName: null,
  counterText: null,
  status: "requested",
  requestedAt: "2026-10-09T10:00:00.000Z",
  reason: null,
  cause: null,
  proposal: false,
  decidedAt: null,
  confirmedGiver: false,
  confirmedRecipient: false,
  givenSpecimenId: null,
  receivedSpecimenId: null,
  handedOverAt: null,
  ...extra,
});

const NOW = new Date("2026-10-17T10:00:00.000Z");
describe("US-SOZ-10 both sides see the state", () => {
  it("splits my swaps into requests I received (giver) and requests I sent (recipient), newest first", async () => {
    const swaps = new InMemoryExchange({});
    swaps.sides["anna"] = [
      side({ swapId: "a", role: "giver" }),
      side({ swapId: "b", role: "recipient", status: "accepted" }),
      side({ swapId: "c", role: "giver", status: "declined", cause: "already_given" }),
    ];
    const r = await swapOverview({ swaps }, "anna", NOW);
    expect(r.received.map((s) => s.swapId)).toEqual(["a", "c"]);
    expect(r.sent.map((s) => s.swapId)).toEqual(["b"]);
  });

  it("checks the friendships first, so a swap behind an ended friendship shows as canceled (lazy check)", async () => {
    const swaps = new InMemoryExchange({});
    await swapOverview({ swaps }, "anna", NOW);
    expect(swaps.orphaned).toBe(1);
  });

  it("another account's swaps are not part of the answer (P-04)", async () => {
    const swaps = new InMemoryExchange({});
    swaps.sides["ben"] = [side()];
    const r = await swapOverview({ swaps }, "anna", NOW);
    expect([r.received, r.sent]).toEqual([[], []]);
  });
});

describe("US-SOZ-10 the giver sees the date of a changed counter-offer", () => {
  // 23:30 UTC on 16 October is already 17 October in Berlin (CEST, UTC+2) and still 16 October in UTC.
  const changed = "2026-10-16T23:30:00.000Z";

  it("names the local calendar date of the change in the viewer's time zone, on the giver's side only", async () => {
    const swaps = new InMemoryExchange({});
    swaps.sides["anna"] = [
      side({ swapId: "a", role: "giver", counterChangedAt: changed }),
      side({ swapId: "b", role: "recipient", counterChangedAt: changed }),
    ];
    const r = await swapOverview({ swaps }, "anna", NOW, "Europe/Berlin");
    expect(r.received[0]?.counterChangedOn).toBe("2026-10-17");
    expect(r.sent[0]).not.toHaveProperty("counterChangedOn");
  });

  it("is null when the counter-offer was never changed in sight of the giver", async () => {
    const swaps = new InMemoryExchange({});
    swaps.sides["anna"] = [side({ swapId: "a", role: "giver" })];
    const r = await swapOverview({ swaps }, "anna", NOW, "Europe/Berlin");
    expect(r.received[0]?.counterChangedOn).toBeNull();
  });

  it("is absent without a time zone, and the internal instants never leave the core (P-05)", async () => {
    const swaps = new InMemoryExchange({});
    swaps.sides["anna"] = [side({ swapId: "a", role: "giver", counterChangedAt: changed })];
    const r = await swapOverview({ swaps }, "anna", NOW);
    expect(r.received[0]).not.toHaveProperty("counterChangedOn");
    expect(r.received[0]).not.toHaveProperty("counterChangedAt");
    expect(r.received[0]).not.toHaveProperty("visibleFrom");
  });
});
