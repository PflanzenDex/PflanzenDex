// The collect sources of a candidate (TE-12, #2967, US-BES-12): the list page, category or Wikidata item that listed it, and
// the role of that source. A candidate is kept only when a houseplant source lists it (collect.ts, the scope rule); every
// listing is recorded on the row, so the origin of each row stays visible (P-10).
import type { Role, ReadPage } from "./lists.ts";
import type { ItemRef } from "./wikidata.ts";
import type { WikiLang } from "./wikipedia.ts";

export interface Listing {
  readonly role: Role;
  /** "wikidata": the items with has-use (P366) the houseplant item; "list": a list article; "category": a category's members. */
  readonly kind: "wikidata" | "list" | "category";
  readonly wiki: WikiLang | "wikidata";
  readonly title: string;
  readonly url: string;
  readonly retrievedAt: string;
}

export const listingOfPage = (page: ReadPage): Listing => ({
  role: page.role,
  kind: page.kind,
  wiki: page.lang,
  title: page.title,
  url: page.url,
  retrievedAt: page.retrievedAt,
});

/** The Wikidata listing: the has-use (P366) items of the houseplant item are houseplant sources. */
export const listingOfHouseplant = (houseplant: ItemRef): Listing => ({
  role: "houseplant",
  kind: "wikidata",
  wiki: "wikidata",
  title: houseplant.id,
  url: houseplant.url,
  retrievedAt: houseplant.retrievedAt,
});

/** The key of a listing: one page or item lists a candidate once. */
export const listingKey = (l: Listing): string => `${l.wiki}:${l.kind}:${l.title}`;

/** True when a houseplant source lists the candidate; an ornamental source alone does not keep it. */
export const isHouseplantListed = (listed: readonly Listing[]): boolean =>
  listed.some((l) => l.role === "houseplant");
