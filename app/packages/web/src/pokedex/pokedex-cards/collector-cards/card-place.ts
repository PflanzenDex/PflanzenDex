// What the grid of the collector cards and the page of a card remember of each other while the app runs (US-QS-32,
// issue 1855): the card open last, so the grid loads as far as that tile, and how many tiles each visit of the grid had,
// so Back finds the same list. It holds names of the catalog only, nothing of the account.

/** The tiles the grid draws in one step: a list of 1,000 species never draws all its pictures at once. */
export const CARD_PART = 48;

/** The id of the tile of a species: what takes the focus again when Back returns from a card (no spaces in an id). */
export const cardTileId = (species: string) => `card-tile-${encodeURIComponent(species)}`;

/** The tiles that hold the card at `index`, in whole parts; none for no card (-1). */
export const partsFor = (index: number) => Math.ceil((index + 1) / CARD_PART) * CARD_PART;

const shown = new Map<string, number>();
let last: string | null = null;

export const rememberCard = (species: string): void => {
  last = species;
};
export const lastCard = (): string | null => last;
export const rememberShown = (entry: string, count: number): void => {
  shown.set(entry, count);
};
export const shownAt = (entry: string): number | undefined => shown.get(entry);
