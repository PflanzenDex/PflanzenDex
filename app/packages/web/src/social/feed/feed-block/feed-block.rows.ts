import type { Banner, BannerItem, FeedEvent, FeedType } from "@pflanzendex/core";

/**
 * One row of "Neu bei Freunden" (US-QS-32, Q-60): one species of one friend. `date` and `type` are the newest event of the
 * period; `date` is `null` where the event has no known date (P-08) and `undefined` where no event of the period names the
 * plant (a plant that became visible lately but was caught before the period). `fresh` counts the plants that are new
 * since the last visit (0: the row was seen).
 */
export type NewsRow = {
  key: string;
  friendId: string;
  friendName: string | null;
  speciesLatin: string | null;
  speciesGerman: string | null;
  date: string | null | undefined;
  type: FeedType | null;
  fresh: number;
};

type Named = Pick<FeedEvent, "friendId" | "speciesLatin" | "speciesGerman">;

/** The place of a species in the list: a friend's species, or `null` where the species is unknown (two unknown plants are never one row, P-08). */
const keyOf = (e: Named): string | null => {
  const species = e.speciesLatin ?? e.speciesGerman;
  return species === null ? null : `${e.friendId}|${species}`;
};

const fromBanner = (i: BannerItem, n: number): NewsRow => ({
  key: keyOf(i) ?? `new:${n}`,
  friendId: i.friendId,
  friendName: i.friendName,
  speciesLatin: i.speciesLatin,
  speciesGerman: i.speciesGerman,
  date: undefined,
  type: null,
  fresh: i.count,
});

/**
 * The rows of the list (US-QS-32, F-0257, Q-60): the events of the period as one row per friend and species, the newest event
 * leads (the events come newest first). A species the banner counts as new since the last visit is marked `fresh`, so the
 * news stand once and not in a banner and a list. A new plant without an event of the period still gets its row, unless a
 * filter is on (`all`): the filter says what the list shows, and nothing new disappears without a word (P-10).
 */
export function newsRows(
  events: readonly FeedEvent[],
  banner: Banner | null,
  all: boolean,
): { fresh: NewsRow[]; seen: NewsRow[] } {
  const items = banner?.items ?? [];
  const counted = new Map<string, number>();
  for (const i of items) {
    const key = keyOf(i);
    if (key !== null) counted.set(key, i.count);
  }
  const rows = new Map<string, NewsRow>();
  events.forEach((e, n) => {
    const key = keyOf(e) ?? `unknown:${n}`;
    if (rows.has(key)) return;
    rows.set(key, {
      key,
      friendId: e.friendId,
      friendName: e.friendName,
      speciesLatin: e.speciesLatin,
      speciesGerman: e.speciesGerman,
      date: e.date,
      type: e.type,
      fresh: counted.get(key) ?? 0,
    });
  });
  if (all)
    items.forEach((i, n) => {
      const row = fromBanner(i, n);
      if (!rows.has(row.key)) rows.set(row.key, row);
    });
  const list = [...rows.values()];
  return { fresh: list.filter((r) => r.fresh > 0), seen: list.filter((r) => r.fresh === 0) };
}
