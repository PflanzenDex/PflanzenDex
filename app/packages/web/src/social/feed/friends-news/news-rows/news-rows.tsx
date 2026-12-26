import type { Banner, BannerItem } from "@pflanzendex/core";
import type { SectionGroup } from "@/shared/lists/grouped-list/grouped-sections/group-section/group-section";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { speciesLinesOr } from "@/shared/species-name/species-name.lines";
import { nameOf } from "../../../parts/request-list/request-list";
import table from "../../../social.de.json";

const t = texts(table);
const plural = plurals(table);

/** One row of the layer: a species of one friend; `friend` names the friend where the choice does not (the read plants). */
export type NewsRow = { key: string; item: BannerItem; friend: string | null };

/** The plants of some entries: a choice counts plants, not rows (US-SOZ-06). */
const plantsOf = (items: readonly BannerItem[]) => items.reduce((n, i) => n + i.count, 0);

/** One row per entry. The key is the entry's place, since two unnamed plants of one friend may share a species text. */
const rowsOf = (items: readonly BannerItem[], named: boolean): NewsRow[] =>
  items.map((item, n) => ({
    key: `${item.friendId}:${n}`,
    item,
    friend: named ? nameOf(item.friendName) : null,
  }));

/**
 * The sections of the layer (US-QS-32, SG-LIST-06): one per friend with new plants, in the order of the banner, and "Gelesen" last
 * with what was read (US-SOZ-06). Each section counts its plants; the friend's name is its label, so its rows do not repeat it.
 */
export function groupsOf(banner: Banner): SectionGroup<NewsRow>[] {
  const friends = new Map<string, { name: string | null; items: BannerItem[] }>();
  for (const item of banner.items) {
    const friend = friends.get(item.friendId) ?? { name: item.friendName, items: [] };
    friend.items.push(item);
    friends.set(item.friendId, friend);
  }
  const groups: SectionGroup<NewsRow>[] = [...friends].map(([friendId, friend]) => ({
    key: `friend-${friendId}`,
    label: nameOf(friend.name),
    count: plantsOf(friend.items),
    countText: plural.counted("news.plants", plantsOf(friend.items)),
    items: rowsOf(friend.items, false),
  }));
  if (banner.read.length > 0)
    groups.push({
      key: "read",
      label: t("news.read"),
      count: plantsOf(banner.read),
      countText: plural.counted("news.plants", plantsOf(banner.read)),
      items: rowsOf(banner.read, true),
    });
  return groups;
}

/**
 * One row of the layer (US-QS-32): the species, its count from two plants on as "N ×", the friend's name on the read plants,
 * and a link to the friend's collection (`/friends/<friendId>`, the friendship id the friend list takes). Following it
 * leaves the layer, which marks what it showed as read (US-SOZ-06).
 */
export function NewsRowLink({ row }: { row: NewsRow }) {
  const { item } = row;
  const { title, meta } = speciesLinesOr(
    t("news.speciesUnknown"),
    item.speciesLatin,
    item.speciesGerman,
    row.friend,
  );
  return (
    <GroupedRow
      bare
      to={`/friends/${item.friendId}`}
      title={title}
      {...(meta === undefined ? {} : { meta })}
      {...(item.count > 1 ? { trailing: t("news.count", { count: item.count }) } : {})}
    />
  );
}
