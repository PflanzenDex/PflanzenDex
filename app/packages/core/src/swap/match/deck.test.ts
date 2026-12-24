import { describe, expect, it } from "vitest";
import { StubPhases } from "../offer/test-helpers";
import {
  InMemoryExchange,
  StubFacts,
  StubWishHints,
  friendOffer,
  swapSide,
} from "../exchange/test-helpers";
import type { ExchangeDependencies, FriendOffer, SwapSide } from "../exchange";
import { execute } from "../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { matchDeck, matchYes } from "./index";
import type { CatalogPicture, CatalogPictures } from "./pictures";
import { InMemoryMatchAnswers } from "./answer/test-helpers";

const id = (n: number) => `00000000-0000-4000-8000-0000000000${n.toString(16).padStart(2, "0")}`;
const sp = (latin: string | null) => ({
  name: "x",
  speciesLatin: latin,
  speciesGerman: latin ? "Deutsch" : null,
});

function setup(
  offers: FriendOffer[],
  wished = ["Aloe vera", "Echeveria elegans"],
  reasoning: Record<string, string> = {},
) {
  const facts = new StubFacts({
    [id(1)]: sp("Aloe vera"),
    [id(2)]: sp("Echeveria elegans"),
    [id(3)]: sp("Haworthia fasciata"),
    [id(4)]: sp(null),
  });
  const deps: ExchangeDependencies = {
    swaps: new InMemoryExchange({ anna: offers }),
    facts,
    treatments: {
      openAndLastDone: async () => ({ open: new Map(), lastDone: new Map() }),
    } as unknown as ExchangeDependencies["treatments"],
    phases: new StubPhases({}),
    mine: { latinNamesOf: async () => [] },
    wishes: new StubWishHints({ anna: wished }, { anna: reasoning }),
  };
  return deps;
}
const deck = (deps: ExchangeDependencies, user = "anna") =>
  matchDeck(deps, { answers: new InMemoryMatchAnswers(), clock: () => new Date() }, user, {
    timeZone: "Europe/Berlin",
  });
const offer = (n: number, extra: Partial<FriendOffer> = {}) =>
  friendOffer({ offerId: id(n + 100), specimenId: id(n), ...extra });

describe("US-TAU-01 match deck", () => {
  it("shows an open friend offer whose species is on my wishlist, with a visible reason (US-TAU-04)", async () => {
    const r = await deck(setup([offer(1)]));
    expect(r.ok && r.value.cards).toHaveLength(1);
    expect(r.ok && r.value.cards[0]).toMatchObject({
      speciesLatin: "Aloe vera",
      speciesGerman: "Deutsch",
      ownerName: "Ben",
      type: "cutting",
      mode: "swap",
      reasons: [{ kind: "wishlist", species: "Aloe vera", reasoning: null }],
    });
  });

  it("US-TAU-04 the reason names the wish and carries my own reasoning exactly as written, never rewritten", async () => {
    const text = "  Bleibt klein, passt aufs Fensterbrett!\nUnbedingt ein Steckling.  ";
    const r = await deck(setup([offer(1), offer(2)], undefined, { "Aloe vera": text }));
    const reasons = r.ok ? r.value.cards.map((c) => c.reasons) : [];
    expect(reasons).toEqual([
      [{ kind: "wishlist", species: "Aloe vera", reasoning: text }],
      [{ kind: "wishlist", species: "Echeveria elegans", reasoning: null }],
    ]);
  });

  it("US-TAU-04 FR-TAU-04 P-08 the reason is the species of the wish and nothing else: no genus fallback, unknown species never match", async () => {
    // Haworthia fasciata is not wished; Aloe vera is. A wish on the genus or an unknown species creates no card.
    const r = await deck(setup([offer(3), offer(4)], ["Haworthia", "Aloe"]));
    expect(r.ok && r.value.cards).toEqual([]);
  });

  it("leaves out offers that match no wish and offers of an unknown species (P-08)", async () => {
    const r = await deck(setup([offer(1), offer(3), offer(4)]));
    expect(r.ok && r.value.cards.map((c) => c.speciesLatin)).toEqual(["Aloe vera"]);
  });

  it("shows nothing to a viewer for whom the database released nothing (P-05)", async () => {
    const r = await deck(setup([offer(1)]), "stranger");
    expect(r.ok && r.value.cards).toEqual([]);
  });

  it("orders by oldest offer, giver name, species, and is stable for the same data (FR-TAU-05)", async () => {
    const offers = [
      offer(2, { offeredAt: "2026-10-02T10:00:00.000Z", ownerName: "Ben" }),
      offer(1, { offeredAt: "2026-10-02T10:00:00.000Z", ownerName: "Ben" }),
      offer(2, { offerId: id(150), offeredAt: "2026-10-02T10:00:00.000Z", ownerName: "Anja" }),
      offer(1, { offerId: id(151), offeredAt: "2026-10-05T10:00:00.000Z", ownerName: "Anja" }),
    ];
    const first = await deck(setup(offers));
    const again = await deck(setup([...offers].reverse()));
    const view = (r: typeof first) =>
      r.ok ? r.value.cards.map((c) => `${c.ownerName}/${c.speciesLatin}`) : [];
    expect(view(first)).toEqual([
      "Anja/Echeveria elegans",
      "Ben/Aloe vera",
      "Ben/Echeveria elegans",
      "Anja/Aloe vera",
    ]);
    expect(view(again)).toEqual(view(first));
  });

  it("carries no score, percentage or rank (FR-TAU-06)", async () => {
    const r = await deck(setup([offer(1)]));
    expect(JSON.stringify(r)).not.toMatch(/score|percent|rank|stars/i);
  });

  it("refuses an invalid time zone", async () => {
    const r = await matchDeck(
      setup([offer(1)]),
      { answers: new InMemoryMatchAnswers(), clock: () => new Date() },
      "anna",
      { timeZone: "nope" },
    );
    expect(!r.ok && r.error.code).toBe("input.invalid");
  });
});

describe("US-TAU-05 fits both ways", () => {
  const mine = {
    offerId: "o1",
    specimenId: id(9),
    speciesLatin: "Echeveria elegans",
    speciesGerman: "Echeverie",
  };
  const read = async (deps: ExchangeDependencies, open: unknown[] = [mine]) => {
    const r = await matchDeck(
      deps,
      {
        answers: new InMemoryMatchAnswers(),
        clock: () => new Date(),
        mine: { open: async () => open as never },
      },
      "anna",
      { timeZone: "Europe/Berlin" },
    );
    return r.ok ? r.value.cards : [];
  };
  const withRequest = (extra = {}) => {
    const deps = setup([offer(1), offer(2, { ownerId: "cleo", ownerName: "Cleo" })]);
    (deps.swaps as InMemoryExchange).sides["anna"] = [swapSide(extra)];
    return deps;
  };

  it("US-TAU-05 the card of a giver who has an open request on my offer says it fits both ways and names my offer", async () => {
    const cards = await read(withRequest());
    const both = (c: (typeof cards)[number]) => c.reasons.filter((r) => r.kind === "both_ways");
    expect(both(cards[0] as never)).toEqual([
      {
        kind: "both_ways",
        giverName: "Ben",
        offerId: "o1",
        specimenId: id(9),
        speciesLatin: "Echeveria elegans",
        speciesGerman: "Echeverie",
      },
    ]);
    // Another giver, who did not ask for anything, gets no chip and nothing is said about their wishes (P-05).
    expect(both(cards[1] as never)).toEqual([]);
  });

  it("US-TAU-05 FR-TAU-06 the chip is a fact, not an order: the same cards in the same order with or without it", async () => {
    const without = await read(withRequest(), []);
    const with_ = await read(withRequest());
    expect(with_.map((c) => c.offerId)).toEqual(without.map((c) => c.offerId));
  });

  it("US-TAU-05 only an open request counts: a decided one, a request I made myself or an offer that is not open does not", async () => {
    expect((await read(withRequest({ status: "declined" })))[0]?.reasons).toHaveLength(1);
    expect((await read(withRequest({ role: "recipient" })))[0]?.reasons).toHaveLength(1);
    expect((await read(withRequest(), [{ ...mine, offerId: "o2" }]))[0]?.reasons).toHaveLength(1);
  });

  const readWith = async (
    deps: ExchangeDependencies,
    wanted: Record<string, string[]>,
    asked: string[][] = [],
  ) => {
    const r = await matchDeck(
      deps,
      {
        answers: new InMemoryMatchAnswers(),
        clock: () => new Date(),
        mine: { open: async () => [mine] as never },
        friendWishes: {
          wantedBy: async (_user, names) => {
            asked.push([...names]);
            return new Map(
              Object.entries(wanted).map(([k, v]) => [
                k,
                new Set(v.filter((n) => names.includes(n))),
              ]),
            );
          },
        },
      },
      "anna",
      { timeZone: "Europe/Berlin" },
    );
    return r.ok ? r.value.cards : [];
  };
  const bothOf = (c: unknown) =>
    (c as { reasons: { kind: string }[] }).reasons.filter((r) => r.kind === "both_ways");

  it("US-TAU-05 DM-TAU-02 a giver who marked a wish for the species of my open offer shows the chip naming my offer", async () => {
    const asked: string[][] = [];
    const cards = await readWith(
      setup([offer(1), offer(2, { ownerId: "cleo", ownerName: "Cleo" })]),
      { ben: ["Echeveria elegans"] },
      asked,
    );
    expect(bothOf(cards[0])).toEqual([
      expect.objectContaining({
        giverName: "Ben",
        offerId: "o1",
        speciesLatin: "Echeveria elegans",
      }),
    ]);
    expect(bothOf(cards[1])).toEqual([]);
    // Only the species of my own open offers is asked, never a list (FR-WUN-07).
    expect(asked).toEqual([["Echeveria elegans"]]);
  });

  it("US-TAU-05 a giver without a marked wish gets no chip, and a request plus a marked wish name my offer once", async () => {
    expect(bothOf((await readWith(setup([offer(1)]), {}))[0])).toEqual([]);
    const deps = setup([offer(1)]);
    (deps.swaps as InMemoryExchange).sides["anna"] = [swapSide()];
    expect(bothOf((await readWith(deps, { ben: ["Echeveria elegans"] }))[0])).toHaveLength(1);
  });

  it("US-TAU-05 FR-TAU-06 a marked wish does not move the card in the deck", async () => {
    const offers = [offer(1), offer(2, { ownerId: "cleo", ownerName: "Cleo" })];
    const plain = await readWith(setup(offers), {});
    const marked = await readWith(setup(offers), { cleo: ["Echeveria elegans"] });
    expect(marked.map((c) => c.offerId)).toEqual(plain.map((c) => c.offerId));
  });

  it("US-TAU-05 without the own-offers port nothing is said", async () => {
    const r = await matchDeck(
      withRequest(),
      { answers: new InMemoryMatchAnswers(), clock: () => new Date() },
      "anna",
      {
        timeZone: "Europe/Berlin",
      },
    );
    expect(r.ok && r.value.cards[0]?.reasons).toHaveLength(1);
  });

  it("US-TAU-05 a Yes on such a card proposes my offer as the counter-offer, checked by the store", async () => {
    const deps = withRequest();
    const r = await execute(
      matchYes(deps, new InMemoryMatchAnswers(), () => new Date()),
      { idempotency: new InMemoryIdempotencyStore() },
      {
        context: { userId: "anna" },
        input: { offerId: id(101), counterSpecimenId: id(9) },
        idempotencyKey: "kc",
      },
    );
    expect(r.ok).toBe(true);
    expect((deps.swaps as InMemoryExchange).requests).toMatchObject([
      { userId: "anna", offerId: id(101), counter: id(9), text: null },
    ]);
  });
});

describe("US-TAU-07 an empty deck names the reason, from the keeper's own numbers", () => {
  const withCounts = (friends: number, wishes: number) => ({
    answers: new InMemoryMatchAnswers(),
    clock: () => new Date(),
    counts: { friends: async () => friends, wishes: async () => wishes },
  });
  const empty = async (offers: FriendOffer[], friends: number, wishes: number) => {
    const r = await matchDeck(setup(offers, ["Aloe vera"]), withCounts(friends, wishes), "anna", {
      timeZone: "Europe/Berlin",
    });
    return r.ok ? r.value.empty : "error";
  };

  it("US-TAU-07 names the first missing step: no friends, then no wishes, then no offers, then no match", async () => {
    expect(await empty([], 0, 0)).toBe("no_friends");
    expect(await empty([], 2, 0)).toBe("no_wishes");
    expect(await empty([], 2, 3)).toBe("no_offers");
    expect(await empty([offer(3)], 2, 3)).toBe("no_match");
  });

  it("US-TAU-07 there is no reason while a card exists, and none without counts (P-08: nothing is guessed)", async () => {
    expect(await empty([offer(1)], 2, 3)).toBeNull();
    const r = await matchDeck(
      setup([]),
      { answers: new InMemoryMatchAnswers(), clock: () => new Date() },
      "anna",
      {
        timeZone: "Europe/Berlin",
      },
    );
    expect(r.ok && r.value.empty).toBeNull();
  });
});

describe("US-TAU-03 Yes on a card creates exactly one request", () => {
  const A = id(101);
  const run = (
    deps: ExchangeDependencies,
    input: unknown,
    user: string | null = "anna",
    key = "k1",
  ) =>
    execute(
      matchYes(deps, new InMemoryMatchAnswers(), () => new Date()),
      { idempotency: new InMemoryIdempotencyStore() },
      { context: { userId: user }, input, idempotencyKey: key },
    );

  it("creates one request through the exchange store, with an open return", async () => {
    const deps = setup([offer(1)]);
    const r = await run(deps, { offerId: A });
    expect(r).toMatchObject({ ok: true, value: { outcome: "requested", swapId: "s-1" } });
    expect((deps.swaps as InMemoryExchange).requests).toMatchObject([
      { userId: "anna", offerId: A, counter: null, text: null },
    ]);
  });

  it("an offer that is already requested is reported, not an error and not a second request", async () => {
    const deps = setup([offer(1)]);
    (deps.swaps as InMemoryExchange).outcome = "already_requested";
    expect(await run(deps, { offerId: A })).toEqual({
      ok: true,
      value: { outcome: "already_requested", swapId: null, visibleFrom: null },
    });
  });

  it.each([
    ["offer_unknown", "offer.not_found"],
    ["own_offer", "swap.own_offer"],
    ["not_open", "offer.not_active"],
  ] as const)("the outcome %s is the visible error %s (P-10)", async (outcome, code) => {
    const deps = setup([offer(1)]);
    (deps.swaps as InMemoryExchange).outcome = outcome;
    const r = await run(deps, { offerId: A });
    expect(!r.ok && r.error.code).toBe(code);
  });

  it("refuses a bad id and needs sign-in before asking the store", async () => {
    const deps = setup([offer(1)]);
    expect((await run(deps, { offerId: "x" })).ok).toBe(false);
    expect((await run(deps, { offerId: A }, null)).ok).toBe(false);
    expect((deps.swaps as InMemoryExchange).requests).toMatchObject([]);
  });

  it("the same Idempotency-Key replays the first answer without a second request", async () => {
    const deps = setup([offer(1)]);
    const idem = { idempotency: new InMemoryIdempotencyStore() };
    const call = () =>
      execute(
        matchYes(deps, new InMemoryMatchAnswers(), () => new Date()),
        idem,
        {
          context: { userId: "anna" },
          input: { offerId: A },
          idempotencyKey: "k9",
        },
      );
    await call();
    await call();
    expect((deps.swaps as InMemoryExchange).requests).toHaveLength(1);
  });
});

describe("US-TAU-03 an open request of mine takes the offer out of the deck", () => {
  const A = id(101);
  const B = id(102);
  /** My side of a request on offer A as the database releases it to me: the recipient's row (DM-SOZ-03). */
  const mine = (extra: Partial<SwapSide> = {}) =>
    swapSide({ swapId: "s-mine", role: "recipient", otherId: "ben", offerId: A, ...extra });
  const sides = (deps: ExchangeDependencies) => deps.swaps as InMemoryExchange;
  const cardIds = async (deps: ExchangeDependencies, user = "anna") => {
    const r = await deck(deps, user);
    return r.ok ? r.value.cards.map((c) => c.offerId) : [];
  };

  it("US-TAU-03 an offer on which I have an open request is no card: the deck leaves it out, it stays under Requests", async () => {
    const deps = setup([offer(1), offer(2)]);
    sides(deps).sides["anna"] = [mine()];
    expect(await cardIds(deps)).toEqual([B]);
  });

  it.each(["requested", "accepted"] as const)(
    "US-TAU-03 an open request in the state %s counts, as the database counts it for 'already requested'",
    async (status) => {
      const deps = setup([offer(1)]);
      sides(deps).sides["anna"] = [mine({ status })];
      expect(await cardIds(deps)).toEqual([]);
    },
  );

  it.each(["declined", "canceled", "withdrawn"] as const)(
    "US-TAU-03 a request that is %s no longer counts: the offer is open again and a card again",
    async (status) => {
      const deps = setup([offer(1)]);
      sides(deps).sides["anna"] = [mine({ status })];
      expect(await cardIds(deps)).toEqual([A]);
    },
  );

  it("US-TAU-03 only my own request as the recipient counts: a request I received as the giver does not hide the offer", async () => {
    const deps = setup([offer(1)]);
    sides(deps).sides["anna"] = [mine({ role: "giver" })];
    expect(await cardIds(deps)).toEqual([A]);
  });

  it("US-TAU-03 after Yes the next deck load no longer contains the offer", async () => {
    const deps = setup([offer(1), offer(2)]);
    expect(await cardIds(deps)).toEqual([A, B]);
    const yes = await execute(
      matchYes(deps, new InMemoryMatchAnswers(), () => new Date()),
      { idempotency: new InMemoryIdempotencyStore() },
      { context: { userId: "anna" }, input: { offerId: A }, idempotencyKey: "yes-1" },
    );
    expect(yes).toMatchObject({ ok: true, value: { outcome: "requested", swapId: "s-1" } });
    // The store writes my side of the request in the same step (DM-SOZ-03); the next read of the deck sees it.
    sides(deps).sides["anna"] = [mine({ status: "requested" })];
    expect(await cardIds(deps)).toEqual([B]);
  });

  it("US-TAU-03 P-04 another keeper's request does not hide the offer from me", async () => {
    // Cleo asked for the same offer: her side is in her own list, and my deck reads only my sides.
    const deps = setup([offer(1)]);
    sides(deps).sides["cleo"] = [mine({ swapId: "s-cleo" })];
    expect(await cardIds(deps)).toEqual([A]);
  });

  it("US-TAU-03 an offer I answered Later and then requested is no card: the Later list shows it as requested", async () => {
    const deps = setup([offer(1)]);
    const answers = new InMemoryMatchAnswers();
    await answers.save("anna", {
      offerId: A,
      answer: "later",
      answeredOn: "2026-10-09",
      speciesLatin: "Aloe vera",
      speciesGerman: "Deutsch",
      giverName: "Ben",
    });
    sides(deps).sides["anna"] = [mine({ status: "requested" })];
    const r = await matchDeck(
      deps,
      { answers, clock: () => new Date("2026-10-30T10:00:00Z") },
      "anna",
      { timeZone: "Europe/Berlin" },
    );
    expect(r.ok && r.value.cards).toEqual([]);
    expect(r.ok && r.value.entries).toEqual([
      expect.objectContaining({ offerId: A, answer: "later", state: "requested", card: null }),
    ]);
  });

  it("US-TAU-07 names all_requested when every offer that matches my wishlist has my open request", async () => {
    const deps = setup([offer(1)]);
    sides(deps).sides["anna"] = [mine({ status: "requested" })];
    const r = await matchDeck(
      deps,
      {
        answers: new InMemoryMatchAnswers(),
        clock: () => new Date(),
        counts: { friends: async () => 2, wishes: async () => 3 },
      },
      "anna",
      { timeZone: "Europe/Berlin" },
    );
    expect(r.ok && r.value.empty).toBe("all_requested");
  });

  it("US-TAU-07 names all_answered when no card is left because my No or Later holds the rest", async () => {
    const deps = setup([offer(1), offer(2)]);
    const answers = new InMemoryMatchAnswers();
    const same = {
      answeredOn: "2026-10-09",
      speciesLatin: null,
      speciesGerman: null,
      giverName: "Ben",
    };
    await answers.save("anna", { offerId: A, answer: "no", ...same });
    await answers.save("anna", { offerId: B, answer: "later", ...same });
    const r = await matchDeck(
      deps,
      {
        answers,
        clock: () => new Date("2026-10-09T10:00:00Z"),
        counts: { friends: async () => 2, wishes: async () => 3 },
      },
      "anna",
      { timeZone: "Europe/Berlin" },
    );
    expect(r.ok && r.value.cards).toEqual([]);
    expect(r.ok && r.value.empty).toBe("all_answered");
  });

  it("US-TAU-07 a mix of my requests and my answers names all_answered: the lists hold the rest", async () => {
    const deps = setup([offer(1), offer(2)]);
    sides(deps).sides["anna"] = [mine({ status: "requested" })];
    const answers = new InMemoryMatchAnswers();
    await answers.save("anna", {
      offerId: B,
      answer: "no",
      answeredOn: "2026-10-09",
      speciesLatin: null,
      speciesGerman: null,
      giverName: "Ben",
    });
    const r = await matchDeck(
      deps,
      {
        answers,
        clock: () => new Date("2026-10-09T10:00:00Z"),
        counts: { friends: async () => 2, wishes: async () => 3 },
      },
      "anna",
      { timeZone: "Europe/Berlin" },
    );
    expect(r.ok && r.value.empty).toBe("all_answered");
  });
});

describe("US-TAU-02 the summary counts my open requests from the server", () => {
  const A = id(101);
  const B = id(102);
  const C = id(103);
  /** My side of a request as the database releases it to me: the recipient's row (DM-SOZ-03). */
  const mine = (offerId: string, extra: Partial<SwapSide> = {}) =>
    swapSide({ swapId: `s-${offerId}`, role: "recipient", otherId: "ben", offerId, ...extra });
  const requestedOf = async (deps: ExchangeDependencies, user = "anna") => {
    const r = await deck(deps, user);
    return r.ok ? r.value.requested : -1;
  };

  it("US-TAU-02 the deck counts my open requests on matching offers", async () => {
    // Offer C is for Haworthia fasciata, which is not on my wishlist: my request on it is no match and is not counted.
    const deps = setup([offer(1), offer(2), offer(3)]);
    (deps.swaps as InMemoryExchange).sides["anna"] = [mine(A), mine(C)];
    expect(await requestedOf(deps)).toBe(1);
    const r = await deck(deps);
    expect(r.ok && r.value.cards.map((c) => c.offerId)).toEqual([B]);
  });

  it("US-TAU-02 a declined, withdrawn or canceled request of mine is no open request and is not counted", async () => {
    const deps = setup([offer(1), offer(2)]);
    (deps.swaps as InMemoryExchange).sides["anna"] = [
      mine(A, { status: "declined" }),
      mine(B, { status: "withdrawn" }),
    ];
    expect(await requestedOf(deps)).toBe(0);
    (deps.swaps as InMemoryExchange).sides["anna"] = [mine(A, { status: "canceled" })];
    expect(await requestedOf(deps)).toBe(0);
  });

  it("US-TAU-02 an accepted request is still open and counts; a request I received as the giver does not", async () => {
    const deps = setup([offer(1), offer(2)]);
    (deps.swaps as InMemoryExchange).sides["anna"] = [
      mine(A, { status: "accepted" }),
      mine(B, { role: "giver" }),
    ];
    expect(await requestedOf(deps)).toBe(1);
  });

  it("US-TAU-02 P-05 P-04 the count holds only my own requests: another keeper's request on the same offer is not counted", async () => {
    const deps = setup([offer(1)]);
    (deps.swaps as InMemoryExchange).sides["cleo"] = [mine(A, { swapId: "s-cleo" })];
    expect(await requestedOf(deps)).toBe(0);
    expect(await requestedOf(deps, "cleo")).toBe(0);
  });
});

/** The catalog pictures of the test species; a name without a row has none (P-08). */
class StubPictures implements CatalogPictures {
  readonly asked: string[][] = [];
  constructor(private readonly rows: Readonly<Record<string, CatalogPicture>>) {}
  async of(latinNames: readonly string[]) {
    this.asked.push([...latinNames]);
    return new Map(latinNames.flatMap((n) => (this.rows[n] ? [[n, this.rows[n]] as const] : [])));
  }
}

describe("US-QS-32 the match card carries the catalog picture of its species", () => {
  const aloe: CatalogPicture = {
    imageUrl: "https://upload.wikimedia.org/aloe.jpg",
    imageSourceUrl: "https://de.wikipedia.org/wiki/Aloe_vera",
  };
  const decking = (deps: ExchangeDependencies, pictures?: StubPictures) =>
    matchDeck(
      deps,
      {
        answers: new InMemoryMatchAnswers(),
        clock: () => new Date(),
        ...(pictures === undefined ? {} : { pictures }),
      },
      "anna",
      { timeZone: "Europe/Berlin" },
    );

  it("US-QS-32 the card takes the picture and the Wikipedia page of its species from the catalog", async () => {
    const pictures = new StubPictures({ "Aloe vera": aloe });
    const r = await decking(setup([offer(1)]), pictures);
    expect(r.ok && r.value.cards[0]).toMatchObject({
      imageUrl: aloe.imageUrl,
      imageSourceUrl: aloe.imageSourceUrl,
    });
  });

  it("US-POK-03 the card takes the credit of the picture with it, so it never claims a license the file does not have", async () => {
    const imageCredit = {
      fileUrl: "https://commons.wikimedia.org/wiki/File:Aloe.jpg",
      license: "CC-BY-4.0",
      author: "Anna Beispiel",
    };
    const pictures = new StubPictures({ "Aloe vera": { ...aloe, imageCredit } });
    const r = await decking(setup([offer(1)]), pictures);
    expect(r.ok && r.value.cards[0]?.imageCredit).toEqual(imageCredit);
  });

  it("US-QS-32 P-08 a species without a catalog picture has no picture: both values are null, the card stays", async () => {
    const pictures = new StubPictures({ "Aloe vera": aloe });
    const r = await decking(setup([offer(1), offer(2)]), pictures);
    expect(
      r.ok && r.value.cards.map((c) => [c.speciesLatin, c.imageUrl, c.imageSourceUrl]),
    ).toEqual([
      ["Aloe vera", aloe.imageUrl, aloe.imageSourceUrl],
      ["Echeveria elegans", null, null],
    ]);
  });

  it("US-QS-32 without a catalog source every card has no picture (null), and the deck still answers", async () => {
    const r = await decking(setup([offer(1)]));
    expect(r.ok && r.value.cards[0]).toMatchObject({ imageUrl: null, imageSourceUrl: null });
  });

  it("US-QS-32 P-05 the catalog is asked only for the approved species of the cards, never for an unnamed offer", async () => {
    const pictures = new StubPictures({ "Aloe vera": aloe });
    await decking(setup([offer(1), offer(4)]), pictures);
    expect(pictures.asked.flat()).toEqual(["Aloe vera"]);
  });

  it("US-QS-32 P-10 a failing picture lookup does not fail the deck: the cards keep no picture and the failure is reported", async () => {
    const reported: string[] = [];
    const failing: CatalogPictures = {
      of: async () => {
        throw new Error("catalog unreachable");
      },
    };
    const r = await matchDeck(
      setup([offer(1)]),
      {
        answers: new InMemoryMatchAnswers(),
        clock: () => new Date(),
        pictures: failing,
        report: (message) => reported.push(message),
      },
      "anna",
      { timeZone: "Europe/Berlin" },
    );
    expect(r.ok && r.value.cards).toHaveLength(1);
    expect(r.ok && r.value.cards[0]).toMatchObject({ imageUrl: null, imageSourceUrl: null });
    expect(reported).toEqual(["catalog pictures unavailable: the cards show no picture"]);
  });
});
