import type { SharedSpecimen, SharedSpeciesPictures } from "../types";
import { friendView, type FriendViewDependencies } from "./view";
import type { OwnSpeciesNames } from "./shared-species";

/**
 * One card of a friend's shared collection (US-SOZ-07): a species the friend shares, with how many specimens and since
 * when. `iHave` compares with my own collection: `true` "du hast sie", `false` "du hast sie nicht", `null` unknown (the
 * species is unknown to friends, so it cannot be compared, P-08). Facts only: no rank, no rating (FR-SOZ-11).
 */
export interface FriendCard {
  /** The approved catalog species, whose page the row opens (US-QS-32); `null` for a species unknown to friends (P-08). */
  readonly speciesId: string | null;
  readonly speciesLatin: string | null;
  readonly speciesGerman: string | null;
  /** Shared specimens of this species, cuttings included. */
  readonly specimens: number;
  readonly cuttings: number;
  /** Earliest known catch date among them (calendar date); `null` = unknown (P-08). */
  readonly firstCaught: string | null;
  readonly iHave: boolean | null;
  /**
   * The photo the friend shares of one of these specimens, as the id of the specimen and the version of the photo (the
   * `photo` of `SharedSpecimen`; its address is `friendPhotoPath`): the thumbnail of the row. `null` when no specimen of the
   * species shares a photo; then the catalog picture or the drawn placeholder shows (SG-PHOTO-03).
   */
  readonly photo: { readonly specimenId: string; readonly version: string } | null;
  /** The catalog picture of the species by its Latin name; `null` = none known (P-08). Never a friend's photo. */
  readonly imageUrl: string | null;
}

/** What the cards need besides the friend's view: my own species for "du hast sie" and, optionally, the catalog pictures. */
export interface FriendCollectionDependencies extends FriendViewDependencies {
  readonly mine: OwnSpeciesNames;
  /** The catalog pictures of the cards (US-QS-32); without it every card has no picture (P-08). */
  readonly pictures?: SharedSpeciesPictures;
  /** Reports a degraded read (P-10); the app root logs it. Without it a failed picture read is still not a failed collection. */
  readonly report?: (message: string, error: unknown) => void;
}

const byName = (a: FriendCard, b: FriendCard) =>
  Number(a.speciesLatin === null) - Number(b.speciesLatin === null) ||
  (a.speciesLatin ?? "").localeCompare(b.speciesLatin ?? "");

/** The earliest of the known catch dates (calendar dates sort as text); `null` = none known (P-08). */
function earliest(a: string | null, b: string | null): string | null {
  if (a === null || b === null) return a ?? b;
  return a < b ? a : b;
}

/** The first photo a specimen of the species shares: the one the card already has, else the one of this specimen. */
function photoOf(card: FriendCard, s: SharedSpecimen): FriendCard["photo"] {
  if (card.photo) return card.photo;
  return s.photo === null ? null : { specimenId: s.id, version: s.photo };
}

/** The card of a species before its first specimen is added. */
const EMPTY_CARD: FriendCard = {
  speciesId: null,
  speciesLatin: null,
  speciesGerman: null,
  specimens: 0,
  cuttings: 0,
  firstCaught: null,
  iHave: null,
  photo: null,
  imageUrl: null,
};

/** Adds one shared specimen to the card of its species. */
function add(
  card: FriendCard | undefined,
  s: SharedSpecimen,
  mine: ReadonlySet<string>,
): FriendCard {
  const before = card ?? EMPTY_CARD;
  return {
    speciesId: before.speciesId ?? s.speciesId ?? null,
    speciesLatin: s.speciesLatin,
    speciesGerman: s.speciesGerman,
    specimens: before.specimens + 1,
    cuttings: before.cuttings + (s.isCutting ? 1 : 0),
    firstCaught: earliest(before.firstCaught, s.caughtAt),
    iHave: s.speciesLatin === null ? null : mine.has(s.speciesLatin),
    photo: photoOf(before, s),
    imageUrl: null,
  };
}

/** The catalog pictures of the named species in one read; a failed read is reported and the cards keep none (P-10). */
async function pictureOf(
  deps: Pick<FriendCollectionDependencies, "pictures" | "report">,
  latinNames: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (!deps.pictures || latinNames.length === 0) return new Map();
  try {
    return await deps.pictures.of(latinNames);
  } catch (error) {
    deps.report?.("catalog pictures unavailable: the rows of the collection show none", error);
    return new Map();
  }
}

/**
 * The shared collection of a friend as cards (US-SOZ-07, P-05): derived from `friendView`, so only through a confirmed
 * friendship, only what the friend shares, nothing while "Everything private" is on. "Caught" means: the friend shares an
 * active specimen of the species. Species the friend shares without a name known to friends stay separate cards and are not compared.
 * The photo of a card is one the friend shares (`Share_Photos`); the picture of the catalog is public data by Latin name.
 */
export async function friendCollection(
  deps: FriendCollectionDependencies,
  viewerId: string,
  ownerId: string,
): Promise<{ readonly cards: readonly FriendCard[] }> {
  const { specimens } = await friendView(deps, viewerId, ownerId);
  if (specimens.length === 0) return { cards: [] };
  const mine = new Set(await deps.mine.latinNamesOf(viewerId));
  const groups = new Map<string, FriendCard>();
  for (const s of specimens) {
    const key = s.speciesLatin ?? s.id;
    groups.set(key, add(groups.get(key), s, mine));
  }
  const named = [...groups.values()].flatMap((c) =>
    c.speciesLatin === null ? [] : [c.speciesLatin],
  );
  const pictures = await pictureOf(deps, named);
  return {
    cards: [...groups.values()]
      .map((c) => ({ ...c, imageUrl: pictures.get(c.speciesLatin ?? "") ?? null }))
      .sort(byName),
  };
}
