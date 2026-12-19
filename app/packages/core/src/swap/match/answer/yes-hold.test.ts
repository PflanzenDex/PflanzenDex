import { describe, expect, it } from "vitest";
import { execute } from "../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { swapHistory, swapOverview, swapRequest } from "../../exchange";
import type { ExchangeDependencies, FriendOffer } from "../../exchange";
import {
  InMemoryExchange,
  StubFacts,
  StubWishHints,
  friendOffer,
} from "../../exchange/test-helpers";
import { ownOffersAsked } from "../../match/both-ways";
import { StubPhases } from "../../offer/test-helpers";
import { matchDeck, matchYes, matchYesUndo } from "../index";
import { InMemoryMatchAnswers } from "./test-helpers";

const id = (n: number) => `00000000-0000-4000-8000-0000000000${n.toString(16).padStart(2, "0")}`;
const A = id(101);
const B = id(102);
const TZ = "Europe/Berlin";
const T0 = Date.parse("2026-10-17T10:00:00.000Z");
/** A clock that stands `ms` after T0; the tests control time this way (the core takes time as a parameter). */
const at = (ms: number) => () => new Date(T0 + ms);
const YES_AT_T0 = "2026-10-17T10:00:08.000Z";

const OFFERS: FriendOffer[] = [
  friendOffer({ offerId: A, specimenId: id(1), offeredAt: "2026-10-01T10:00:00.000Z" }),
  friendOffer({ offerId: B, specimenId: id(2), offeredAt: "2026-10-02T10:00:00.000Z" }),
];

function setup() {
  const facts = new StubFacts({
    [id(1)]: { name: "x", speciesLatin: "Aloe vera", speciesGerman: "Echte Aloe" },
    [id(2)]: { name: "x", speciesLatin: "Echeveria elegans", speciesGerman: null },
  });
  const swaps = new InMemoryExchange({ anna: OFFERS, cleo: OFFERS });
  const deps: ExchangeDependencies = {
    swaps,
    facts,
    treatments: {
      openAndLastDone: async () => ({ open: new Map(), lastDone: new Map() }),
    } as unknown as ExchangeDependencies["treatments"],
    phases: new StubPhases({}),
    mine: { latinNamesOf: async () => [] },
    wishes: new StubWishHints({ anna: ["Aloe vera"] }),
  };
  return { deps, swaps, answers: new InMemoryMatchAnswers() };
}

const store = () => ({ idempotency: new InMemoryIdempotencyStore() });
const yes = (s: ReturnType<typeof setup>, at_: () => Date, offerId = A, user = "anna") =>
  execute(matchYes(s.deps, s.answers, at_), store(), {
    context: { userId: user },
    input: { offerId, counterSpecimenId: null },
    idempotencyKey: `y-${offerId}-${user}`,
  });
const undo = (
  s: ReturnType<typeof setup>,
  at_: () => Date,
  offerId = A,
  user = "anna",
  idem = store(),
  key = `u-${offerId}-${user}`,
) =>
  execute(matchYesUndo(s.deps, at_), idem, {
    context: { userId: user },
    input: { offerId },
    idempotencyKey: key,
  });
const giverSees = async (s: ReturnType<typeof setup>, now: () => Date) =>
  (await swapOverview(s.deps, "ben", now())).received;

describe("US-TAU-02 a Yes is the request at once and can be taken back for 8 s", () => {
  it("answers with the request and the instant from which the giver sees it (8 s after the Yes)", async () => {
    const s = setup();
    const r = await yes(s, at(0));
    expect(r.ok && r.value).toEqual({
      outcome: "requested",
      swapId: "s-1",
      visibleFrom: YES_AT_T0,
    });
  });

  it("refuses to take back a Yes after the window: swap.undo_window_closed, nothing is deleted", async () => {
    const s = setup();
    await yes(s, at(0));
    const r = await undo(s, at(8000));
    expect(!r.ok && r.error.code).toBe("swap.undo_window_closed");
    const overview = await swapOverview(s.deps, "anna", at(8000)());
    expect(overview.sent).toHaveLength(1);
    expect((await giverSees(s, at(8000))).map((x) => x.swapId)).toEqual(["s-1"]);
  });

  it("takes back a Yes inside the window; the offer is a deck card again (US-TAU-03)", async () => {
    const s = setup();
    await yes(s, at(0));
    const r = await undo(s, at(3000));
    expect(r.ok && r.value).toEqual({ undone: true });
    const deck = await matchDeck(s.deps, { answers: s.answers, clock: at(3000) }, "anna", {
      timeZone: TZ,
    });
    if (!deck.ok) throw new Error("deck");
    expect(deck.value.cards.map((c) => c.offerId)).toContain(A);
    expect(deck.value.requested).toBe(0);
  });

  it("a missing request or a foreign one is swap.not_found, and another keeper cannot take my Yes back", async () => {
    const s = setup();
    await yes(s, at(0));
    const other = await undo(s, at(3000), A, "cleo");
    expect(!other.ok && other.error.code).toBe("swap.not_found");
    const never = await undo(s, at(3000), B, "anna");
    expect(!never.ok && never.error.code).toBe("swap.not_found");
    const overview = await swapOverview(s.deps, "anna", at(3000)());
    expect(overview.sent).toHaveLength(1);
  });

  it("replays the first undo for the same Idempotency-Key; a second undo without it is swap.not_found", async () => {
    const s = setup();
    await yes(s, at(0));
    const idem = store();
    const first = await undo(s, at(3000), A, "anna", idem, "same-key");
    const replay = await undo(s, at(4000), A, "anna", idem, "same-key");
    expect(replay).toEqual(first);
    const again = await undo(s, at(4000), A, "anna", store(), "new-key");
    expect(!again.ok && again.error.code).toBe("swap.not_found");
  });

  it("a Yes replayed with the same Idempotency-Key creates one request", async () => {
    const s = setup();
    const idem = store();
    const input = { offerId: A, counterSpecimenId: null };
    const a = await execute(matchYes(s.deps, s.answers, at(0)), idem, {
      context: { userId: "anna" },
      input,
      idempotencyKey: "same",
    });
    const b = await execute(matchYes(s.deps, s.answers, at(500)), idem, {
      context: { userId: "anna" },
      input,
      idempotencyKey: "same",
    });
    expect(b).toEqual(a);
    expect(s.swaps.requests).toHaveLength(1);
  });
});

describe("US-TAU-03 the giver sees a Yes only from its visible time, never an undone one", () => {
  it("the giver's list is empty before visibleFrom and shows the request from it on, at the visible time", async () => {
    const s = setup();
    await yes(s, at(0));
    expect(await giverSees(s, at(7999))).toEqual([]);
    const seen = await giverSees(s, at(8000));
    expect(seen).toHaveLength(1);
    expect(seen[0]?.requestedAt).toBe(YES_AT_T0);
    expect(seen[0]).not.toHaveProperty("visibleFrom");
  });

  it("an undone Yes is not in the giver's list, history or count of asks (US-SOZ-12)", async () => {
    const s = setup();
    await yes(s, at(0));
    await undo(s, at(3000));
    expect(await giverSees(s, at(8000))).toEqual([]);
    expect((await swapHistory(s.deps, "ben", at(8000)())).entries).toEqual([]);
    const mine = {
      open: async () => [
        { offerId: A, specimenId: id(1), speciesLatin: null, speciesGerman: null },
      ],
    };
    expect(await ownOffersAsked(s.deps, mine, "ben", { clock: at(8000) })).toEqual(new Map());
    expect(await s.deps.swaps.list("ben")).toEqual([]);
  });

  it("the giver's count of asks for my offer grows only from visibleFrom (fits both ways, US-TAU-05)", async () => {
    const s = setup();
    await yes(s, at(0));
    const mine = {
      open: async () => [
        { offerId: A, specimenId: id(1), speciesLatin: null, speciesGerman: null },
      ],
    };
    expect((await ownOffersAsked(s.deps, mine, "ben", { clock: at(7999) })).size).toBe(0);
    expect((await ownOffersAsked(s.deps, mine, "ben", { clock: at(8000) })).size).toBe(1);
  });

  it("the requester sees its own Yes at once, before the giver does", async () => {
    const s = setup();
    await yes(s, at(0));
    expect((await swapOverview(s.deps, "anna", at(0)())).sent).toHaveLength(1);
  });
});

describe("US-SOZ-12 an exchange request is shown to the giver at once", () => {
  it("swapRequest's request is visible to the giver at the moment it is made", async () => {
    const s = setup();
    const r = await execute(swapRequest(s.deps, at(0)), store(), {
      context: { userId: "anna" },
      input: { offerId: A, counterSpecimenId: null, counterText: null },
      idempotencyKey: "req-1",
    });
    expect(r.ok).toBe(true);
    expect(s.swaps.requests[0]?.visibleFrom).toBe("2026-10-17T10:00:00.000Z");
    expect(await giverSees(s, at(0))).toHaveLength(1);
  });
});
