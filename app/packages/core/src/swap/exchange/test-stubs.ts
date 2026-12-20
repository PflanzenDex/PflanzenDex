import type { OfferFacts, WishHints } from "./types";

/** Offer facts for tests: the species and name of a shared specimen per ID, as the owner reads it. */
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

/** Wishlist hints for tests: the species on each user's wishlist and the reasoning written for them. */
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
