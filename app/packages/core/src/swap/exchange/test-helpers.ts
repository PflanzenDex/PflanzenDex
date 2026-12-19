import type {
  SwapAnswerOutcome,
  ExchangeStore,
  FriendOffer,
  OfferedSpecimen,
  OfferFacts,
  RequestOutcome,
  StoredSwapSide,
  UndoOutcome,
  WishHints,
} from "./types";

/** In-memory exchange for tests only; the real one lives in `db`. `released` is what the database would release per viewer. */
export class InMemoryExchange implements ExchangeStore {
  readonly requests: {
    userId: string;
    offerId: string;
    counter: string | null;
    text: string | null;
    visibleFrom: string;
  }[] = [];
  readonly sides: Record<string, StoredSwapSide[]> = {};
  /** Both sides of every request made here, with the account that holds each side (as the database keeps them). */
  rows: { accountId: string; side: StoredSwapSide }[] = [];
  outcome: RequestOutcome = "requested";
  answerOutcome: SwapAnswerOutcome = "ok";
  readonly answers: {
    userId: string;
    swapId: string;
    action: string;
    reason: string | null;
    proposal: string | null;
  }[] = [];
  orphaned = 0;

  constructor(private readonly released: Readonly<Record<string, readonly FriendOffer[]>>) {}

  async friendOffers(userId: string): Promise<readonly FriendOffer[]> {
    return this.released[userId] ?? [];
  }

  async request(
    userId: string,
    offerId: string,
    counter: { readonly specimenId: string | null; readonly text: string | null },
    visibleFrom: string,
  ) {
    const { specimenId, text } = counter;
    this.requests.push({ userId, offerId, counter: specimenId, text, visibleFrom });
    if (this.outcome !== "requested") return { outcome: this.outcome, swapId: null };
    const swapId = `s-${this.requests.length}`;
    const giver = this.ownerOf(offerId);
    const side = (role: "giver" | "recipient", otherId: string) =>
      swapSide({
        swapId,
        role,
        otherId,
        offerId,
        status: "requested",
        requestedAt: visibleFrom,
        visibleFrom,
      });
    this.rows.push({ accountId: giver, side: side("giver", userId) });
    this.rows.push({ accountId: userId, side: side("recipient", giver) });
    return { outcome: "requested" as const, swapId };
  }

  /** The owner of an offer, as the friends' offers released to any viewer name it; "unknown" if none does. */
  private ownerOf(offerId: string): string {
    const offer = Object.values(this.released)
      .flat()
      .find((o) => o.offerId === offerId);
    return offer?.ownerId ?? "unknown";
  }

  async undoRequest(userId: string, offerId: string, now: string): Promise<UndoOutcome> {
    const mine = this.rows.find(
      (r) =>
        r.accountId === userId &&
        r.side.role === "recipient" &&
        r.side.offerId === offerId &&
        r.side.status === "requested",
    );
    if (!mine) return "not_found";
    if (Date.parse(mine.side.visibleFrom) <= Date.parse(now)) return "window_closed";
    this.rows = this.rows.filter((r) => r.side.swapId !== mine.side.swapId);
    return "undone";
  }

  async answer(
    userId: string,
    swapId: string,
    change: { action: string; reason: string | null; proposal: string | null },
  ) {
    this.answers.push({ userId, swapId, ...change });
    return {
      outcome: this.answerOutcome,
      status: this.answerOutcome === "ok" ? ("accepted" as const) : null,
    };
  }

  provenance: Record<string, Record<string, { from: string | null; date: string }>> = {};

  async provenanceFor(userId: string, ids: readonly string[]) {
    const mine = this.provenance[userId] ?? {};
    return new Map(ids.flatMap((id) => (mine[id] ? [[id, mine[id]] as const] : [])));
  }

  async cancelOrphaned(): Promise<number> {
    this.orphaned += 1;
    return 0;
  }

  async list(userId: string): Promise<readonly StoredSwapSide[]> {
    return [
      ...(this.sides[userId] ?? []),
      ...this.rows.filter((r) => r.accountId === userId).map((r) => r.side),
    ];
  }

  /** The offered specimens per user and swap ID (the giver's side), as the database would answer. */
  readonly names: Record<string, Map<string, OfferedSpecimen>> = {};
  async offeredNames(userId: string): Promise<ReadonlyMap<string, OfferedSpecimen>> {
    return this.names[userId] ?? new Map();
  }
}

export const friendOffer = (extra: Partial<FriendOffer> = {}): FriendOffer => ({
  ownerId: "ben",
  ownerName: "Ben",
  offerId: "00000000-0000-4000-8000-0000000000a1",
  specimenId: "00000000-0000-4000-8000-0000000000b1",
  type: "cutting",
  mode: "swap",
  wish: null,
  note: null,
  offeredAt: "2026-10-08T10:00:00.000Z",
  photosShared: false,
  ...extra,
});

export class StubFacts implements OfferFacts {
  readonly asked: string[] = [];
  constructor(
    private readonly rows: Readonly<
      Record<string, { name: string; speciesLatin: string | null; speciesGerman: string | null }>
    >,
  ) {}
  async describe(ownerId: string, ids: readonly string[]) {
    this.asked.push(ownerId);
    return ids.flatMap((id) => (this.rows[id] ? [{ id, ...this.rows[id] }] : []));
  }
}

export class StubWishHints implements WishHints {
  constructor(
    private readonly names: Readonly<Record<string, readonly string[]>> = {},
    private readonly reasoning: Readonly<Record<string, Readonly<Record<string, string>>>> = {},
  ) {}
  async onWishlist(userId: string, latinNames: readonly string[]) {
    const own = new Set(this.names[userId] ?? []);
    return new Set(latinNames.filter((n) => own.has(n)));
  }
  async reasoningOf(userId: string, latinNames: readonly string[]) {
    const own = this.reasoning[userId] ?? {};
    return new Map(latinNames.flatMap((n) => (own[n] ? [[n, own[n] as string] as const] : [])));
  }
}

/** One side of a swap for tests: Anna's offer `o1` requested by `ben`; override what the test needs. */
export const swapSide = (extra: Partial<StoredSwapSide> = {}): StoredSwapSide => ({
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
  visibleFrom: "2026-10-09T10:00:00.000Z",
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
