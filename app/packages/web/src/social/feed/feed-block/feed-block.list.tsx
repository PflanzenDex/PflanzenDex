import { localToday, type Feed, type FeedType } from "@pflanzendex/core";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { PATHS, friendsPageAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { GroupSections } from "@/shared/lists/grouped-list/grouped-sections/grouped-sections";
import { ROW_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { summaryDate } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { currentTimeZone } from "../../../shared/data";
import { nameOf } from "../../parts/request-list/request-list";
import table from "../../social.de.json";
import type { NewsRow } from "./feed-block.rows";

const t = texts(table);

/** The rows asked for past the loaded ones in one step; the page holds every row of the list, so it asks for none. */
const PAGE_SIZE = 4;

const TYPE_KEY = {
  new_species: "feed.type.newSpecies",
  new_cutting: "feed.type.newCutting",
  new_specimen: "feed.type.newSpecimen",
  potted: "feed.type.potted",
  swapped: "feed.type.swapped",
} as const satisfies Record<FeedType, string>;

/**
 * The date of a row in the summary form, "gestern" or "vor 3 Tagen" up to a week, else the day (SG-FMT-01, F-0017). A known
 * event without a date says so (P-08); a row without an event of the period has no date part.
 */
function dateOf(row: NewsRow, today: string): string | null {
  if (row.date === undefined) return null;
  return row.date === null ? t("feed.dateUnknown") : summaryDate(row.date, today);
}

/**
 * One row (US-QS-32, Q-60): the species, then the friend, the kind of the newest event and its relative date; "N ×" for the new
 * plants from two on. The whole row opens the friend's collection (`/friends/<friendId>`, the friendship id), and its
 * chevron says so (SG-TOUCH-02). The row has no hint and no frame of its own (F-0006).
 */
function NewsRowLink({ row, today }: { row: NewsRow; today: string }) {
  const title =
    row.speciesGerman ??
    (row.speciesLatin === null ? (
      t("feed.speciesUnknown")
    ) : (
      <i className={SCIENTIFIC}>{row.speciesLatin}</i>
    ));
  const meta = [
    nameOf(row.friendName),
    row.type === null ? null : t(TYPE_KEY[row.type]),
    dateOf(row, today),
  ]
    .filter((part) => part !== null)
    .join(" · ");
  return (
    <GroupedRow
      bare
      to={`${PATHS.friends}/${row.friendId}`}
      title={title}
      meta={meta}
      {...(row.fresh > 1 ? { trailing: t("news.count", { count: row.fresh }) } : {})}
    />
  );
}

/**
 * The list (F-0257, SG-LIST-06): "Neu seit deinem letzten Besuch" first, then what was seen ("Gelesen"; "Neuigkeiten" where the
 * banner is not there to tell new from seen, so the list never claims what it does not know, P-08).
 */
export function NewsGroups(props: {
  fresh: readonly NewsRow[];
  seen: readonly NewsRow[];
  /** `true`: the banner answered, so a row that is not new was seen. */
  known: boolean;
}) {
  const today = localToday(new Date(), currentTimeZone());
  const groups = [
    { key: "new", label: t("feed.sinceVisit"), items: props.fresh },
    { key: "seen", label: props.known ? t("news.read") : t("feed.list"), items: props.seen },
  ].filter((g) => g.items.length > 0);
  return (
    <GroupSections
      label={t("feed.list")}
      in="page"
      level={2}
      groups={groups}
      list={{
        listLabel: t("feed.list"),
        pageSize: PAGE_SIZE,
        // The rows never shrink below their content (issue 2293).
        listClassName: ROW_GROUP,
        getKey: (row: NewsRow) => row.key,
        renderItem: (row: NewsRow) => <NewsRowLink row={row} today={today} />,
      }}
    />
  );
}

/** The next step of an empty list (P-09, Q12): one line and one tinted action where one fits the state, no filter over it. */
export function NewsEmpty({ hint }: { hint: Feed["hint"] }) {
  if (hint.kind === "no_friends")
    return (
      <EmptySection
        text={hint.text}
        action={{ label: t("feed.addFriend"), to: `${PATHS.friends}?sheet=add` }}
      />
    );
  if (hint.kind === "nothing_shared")
    return (
      <EmptySection
        text={hint.text}
        action={{ label: t("feed.shareOwn"), to: friendsPageAddress("sharing") }}
      />
    );
  return <EmptySection text={hint.text} />;
}
