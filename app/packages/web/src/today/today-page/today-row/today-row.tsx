import { Link } from "react-router";
import type { TodayItem, TodayKind } from "@pflanzendex/core";
import { cn } from "@/shared/lib/utils";
import { keepTogether, overdueChip, withoutOverdue } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { useFeature } from "@/shared/data";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { HEADING_TEXT, OBJECT_TEXT, ROW_ACTION } from "@/shared/lists/grouped-list/row-classes";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { todayAddress, viewAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { planTreatmentAddress } from "@/shared/patterns/navigation/navigation/today-sections";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { Button } from "@/shared/ui/button";
import { opensOf } from "../../today-destinations";
import { SourcedRow } from "./sourced-row/sourced-row";
import table from "../../today.de.json";

const t = texts(table);

/** The text of each kind as the state chip of its row (US-QS-18). */
const KIND: Record<TodayKind, Parameters<typeof t>[0]> = {
  treatment_overdue: "kind.treatmentOverdue",
  treatment_due: "kind.treatmentDue",
  phase_deviation: "kind.phaseDeviation",
  measurement_etiolated: "kind.measurementEtiolated",
  measurement_conspicuous: "kind.measurementConspicuous",
  specimen_incomplete: "kind.specimenIncomplete",
  buffer_low: "kind.bufferLow",
  equipment_check_due: "kind.equipmentCheckDue",
  variegation_warning: "kind.variegationWarning",
};

export const isTreatment = (item: TodayItem) =>
  item.kind === "treatment_overdue" || item.kind === "treatment_due";

/** A kind that only a newer server knows is a general hint: the row still says its text (P-10). */
const kindText = (kind: TodayKind) => (Object.hasOwn(KIND, kind) ? KIND[kind] : "kind.other");

/** The state as a short chip ("10 Tage überfällig"), never a repeated heading and sentence (US-QS-18). */
function chipOf(item: TodayItem): string {
  return (
    (item.kind === "treatment_overdue" ? overdueChip(item.text) : null) ?? t(kindText(item.kind))
  );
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

/** A row that opens a view or a place of the app: a link to its address, with a chevron (SG-TOUCH-02); plain text without one. */
function ViewRow(props: RowProps & { to?: string }) {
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
 * A row with a second action: the row opens its place, and the action stands beside it, never inside the link. It is the row's
 * one trailing element (SG-LIST-03) and moves below the text where both do not fit, as beside an object row. `wide` is for a long
 * action: the text keeps the width of an object row, so on a phone the action stands below it.
 */
function ActionRow(
  props: RowProps & {
    to: string;
    action: { to: string; text: string; label: string; wide?: boolean };
  },
) {
  const { action } = props;
  const row = (
    <div className="flex min-w-0 flex-wrap items-stretch">
      <div className={cn("flex min-w-0", action.wide ? OBJECT_TEXT : HEADING_TEXT)}>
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
          <Link to={action.to} aria-label={action.label}>
            {action.text}
          </Link>
        </Button>
      </div>
    </div>
  );
  return props.bare ? row : <li className={HAIRLINE}>{row}</li>;
}

/**
 * A buffer warning whose zone has a species nobody decided on yet (`discoverZone`, US-WUN-02, US-ENT-07): the row still opens the
 * wishlist, and "Entdecken" stands beside it, with the words and the look of the Wünsche page. Without the suggestions
 * (function "discover" or wishlist switched off, US-ONB-09) there is nothing to open, so the row stands alone (P-12).
 */
function BufferRow(props: RowProps & { to: string; zone: number }) {
  const discover = useFeature("discover");
  const wishlist = useFeature("wishlist");
  if (!discover || !wishlist) return <ViewRow {...props} />;
  const action = {
    to: `/discover?view=suggestions&zone=${props.zone}`,
    text: t("discover.action"),
    label: t("discover.label", { zone: String(props.zone) }),
  };
  return <ActionRow {...props} action={action} />;
}

/**
 * A plant whose last measurement is conspicuous (US-QS-04): the row opens the plant, and "Behandlung planen" beside it opens
 * the plan with this plant chosen (US-BEH-01, P-09).
 */
function ConspicuousRow(props: RowProps & { to: string; specimenId: string }) {
  const action = {
    to: planTreatmentAddress(props.specimenId),
    text: t("plan.action"),
    label: t("plan.label", { name: props.item.specimenName ?? "" }),
    wide: true,
  };
  return <ActionRow {...props} action={action} />;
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

/**
 * One item as a row of "Heute" (US-QS-18, US-QS-32): the state as its title, one meta line with the item's text, and the whole
 * row as its target. A row links to the view or the page it opens. A buffer warning with `discoverZone` has the second
 * action "Entdecken" beside it, a conspicuous plant "Behandlung planen". A warning with sources (US-VAR-08) says what is
 * wrong and the next step, with its sources under the row.
 */
export function TodayRow(props: RowProps) {
  const opens = opensOf(props.item);
  if (!opens) return <ViewRow {...props} />;
  if ("page" in opens) return <PageRow {...props} to={todayAddress(opens.page)} />;
  const to = "view" in opens ? viewAddress(opens.view) : opens.address;
  const { discoverZone: zone, specimenId, sources, text, nextAction } = props.item;
  if (sources) {
    const meta = keepTogether(`${text} ${nextAction}`);
    const warned = { to, meta, sources, bare: props.bare, ...standOf(props.date) };
    return <SourcedRow {...warned} title={chipOf(props.item)} />;
  }
  if (props.item.kind === "measurement_conspicuous" && specimenId)
    return <ConspicuousRow {...props} to={to} specimenId={specimenId} />;
  if (zone === undefined) return <ViewRow {...props} to={to} />;
  return <BufferRow {...props} to={to} zone={zone} />;
}
