import type { ReactNode } from "react";
import { Link } from "react-router";
import type { TodayItem, TodayKind } from "@pflanzendex/core";
import { cn } from "@/shared/lib/utils";
import { keepTogether, overdueChip, withoutOverdue } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { useFeature } from "@/shared/data";
import { HAIRLINE, HEADING_TEXT, ROW_ACTION } from "@/shared/lists/grouped-list/group-classes";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { todayAddress, viewAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { Button } from "@/shared/ui/button";
import { opensOf } from "../../today-destinations";
import table from "../../today.de.json";

const t = texts(table);

/** The text of each kind as the state chip of its row (US-QS-18). */
const KIND: Record<TodayKind, Parameters<typeof t>[0]> = {
  treatment_overdue: "kind.treatmentOverdue",
  treatment_due: "kind.treatmentDue",
  phase_deviation: "kind.phaseDeviation",
  measurement_etiolated: "kind.measurementEtiolated",
  specimen_incomplete: "kind.specimenIncomplete",
  buffer_low: "kind.bufferLow",
  equipment_check_due: "kind.equipmentCheckDue",
};

// Flat like every row of a page (US-QS-32, SG-SHAPE-05): the card colour, no shadow in the flow of the page.
const CARD = "min-w-0 rounded-card bg-card p-3 text-card-foreground [overflow-wrap:anywhere]";
const URGENT = "border-warning-border bg-warning text-warning-foreground";
export const isTreatment = (item: TodayItem) =>
  item.kind === "treatment_overdue" || item.kind === "treatment_due";

/** The state as a short chip ("10 Tage überfällig"), never a repeated heading and sentence (US-QS-18). */
function chipOf(item: TodayItem): string {
  return (item.kind === "treatment_overdue" ? overdueChip(item.text) : null) ?? t(KIND[item.kind]);
}

/** The day a due-today treatment names in its sentence; the chip "Heute fällig" says it first (F-0072). */
const DUE_TODAY_TAIL = /\s*[–-]\s*heute fällig(?=\.?$)/;

/**
 * The one line under the chip: the item's text without the part the chip already says, so each fact stands once on a row:
 * "überfällig seit N Tagen" of an overdue treatment and "heute fällig" of one due today (US-QS-32, F-0072).
 */
function lineOf(item: TodayItem): string {
  const text =
    item.kind === "treatment_overdue"
      ? withoutOverdue(item.text)
      : item.kind === "treatment_due"
        ? item.text.replace(DUE_TODAY_TAIL, "")
        : item.text;
  return keepTogether(text);
}

/** The "Stand" line of the most urgent row when its list is not from today (US-QS-32): a trailing value, or none. */
const standOf = (date: string | undefined) =>
  date === undefined ? {} : { trailing: t("stand", { date }) };

type RowProps = {
  item: TodayItem;
  /** The date of the list, shown only on the most urgent row when it is not today's (US-QS-32). */
  date?: string | undefined;
  /** The row is one of a list of its own (the list of `ScrollEntries` wraps it), so it is no list item of its own. */
  bare?: boolean | undefined;
};

/** A row that opens a view or a place of the app: a link to its address, with a chevron (SG-TOUCH-02). */
function ViewRow(props: RowProps & { to: string }) {
  return (
    <GroupedRow
      {...(props.bare ? { bare: true, dense: true } : {})}
      to={props.to}
      title={chipOf(props.item)}
      meta={lineOf(props.item)}
      {...standOf(props.date)}
    />
  );
}

/**
 * A buffer warning whose zone has a species nobody decided on yet (`discoverZone`, US-WUN-02, US-ENT-07): the row still opens the
 * wishlist, and "Entdecken" stands beside it, never inside the link, with the words and the look of the Wünsche page. It is the
 * row's one trailing element (SG-LIST-03) and moves below the text where both do not fit, as beside an object row. Without the
 * suggestions (function "discover" or wishlist switched off, US-ONB-09) there is nothing to open, so the row stands alone (P-12).
 */
function BufferRow(props: RowProps & { to: string; zone: number }) {
  const discover = useFeature("discover");
  const wishlist = useFeature("wishlist");
  if (!discover || !wishlist) return <ViewRow {...props} />;
  const row = (
    <div className="flex min-w-0 flex-wrap items-stretch">
      <div className={cn("flex min-w-0", HEADING_TEXT)}>
        <GroupedRow
          bare
          hasAction
          dense={props.bare}
          to={props.to}
          title={chipOf(props.item)}
          meta={lineOf(props.item)}
          {...standOf(props.date)}
        />
      </div>
      <div className={cn("flex items-center py-1 pr-3", ROW_ACTION)}>
        <Button asChild variant="plain" size="touch">
          <Link
            to={`/discover?view=suggestions&zone=${props.zone}`}
            aria-label={t("discover.label", { zone: String(props.zone) })}
          >
            {t("discover.action")}
          </Link>
        </Button>
      </div>
    </div>
  );
  return props.bare ? row : <li className={HAIRLINE}>{row}</li>;
}

/**
 * A row that opens a list of "Heute": a link to its page, pushed in the stack of "Heute", with a chevron (US-QS-18, DS-58). The
 * most urgent treatment has the amber tone.
 */
function PageRow(props: RowProps & { to: string }) {
  return (
    <GroupedRow
      {...(props.bare ? { bare: true, dense: true } : {})}
      to={props.to}
      linkState={pushedState()}
      tone={isTreatment(props.item) ? "warning" : "default"}
      title={chipOf(props.item)}
      meta={lineOf(props.item)}
      {...standOf(props.date)}
    />
  );
}

/** The most urgent treatment with its one "Behandlungen" entry as its action (US-QS-18): a card in the urgent tint. */
function TreatmentCard(props: { item: TodayItem; date?: string | undefined; entry: ReactNode }) {
  return (
    <div className={cn(CARD, URGENT)}>
      <ControlRow>
        <div className="min-w-0 grow basis-36">
          <TextPair>
            <MetaLine>
              <p className="w-fit rounded-control border border-current px-2 text-sm font-semibold tabular-nums">
                {chipOf(props.item)}
              </p>
              {props.date && (
                <p className="text-sm opacity-80">{t("stand", { date: props.date })}</p>
              )}
            </MetaLine>
            {/* The sentence wraps as far as it needs: it is the thing the row says, so it is never cut (SG-TYPE-05, WCAG 1.4.4). */}
            <p className="text-base">{lineOf(props.item)}</p>
          </TextPair>
        </div>
        {props.entry}
      </ControlRow>
    </div>
  );
}

/**
 * One item as a row of "Heute" (US-QS-18, US-QS-32): the state as its title, one meta line with the item's text, and the whole
 * row as its target. A row links to the view or the page it opens. `treatmentEntry` is
 * the one "Behandlungen" entry of a most urgent treatment: the row is then that card. A buffer warning with `discoverZone` has
 * the second action "Entdecken" beside it.
 */
export function TodayRow(props: {
  item: TodayItem;
  date?: string | undefined;
  treatmentEntry?: ReactNode;
  bare?: boolean | undefined;
}) {
  if (props.treatmentEntry !== undefined)
    return <TreatmentCard item={props.item} date={props.date} entry={props.treatmentEntry} />;
  const opens = opensOf(props.item);
  if ("page" in opens) return <PageRow {...props} to={todayAddress(opens.page)} />;
  const to = "view" in opens ? viewAddress(opens.view) : opens.address;
  const zone = props.item.discoverZone;
  if (zone === undefined) return <ViewRow {...props} to={to} />;
  return <BufferRow {...props} to={to} zone={zone} />;
}
