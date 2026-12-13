import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { HintsPage } from "@/collection";
import { TreatmentsPage } from "@/care";
import { WateringList } from "@/monitoring";
import type { TodayItem } from "@pflanzendex/core";
import { TodayPage, type TodayDestination } from "@/today";
import type { LinkTarget } from "@/shared/patterns/navigation/navigation/navigation";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import type { TodayTile } from "../today-area";
import table from "../today-area.de.json";
import { Tiles, type CategoryCount } from "./tiles/tiles";

const t = texts(table);
const plural = plurals(table);

/**
 * The one "Behandlungen" row of the list when the most urgent item is a treatment (US-QS-18, SG-SHAPE-02): the name, and on
 * its second line the count and the overdue ones; it opens the layer Behandlungen. A loading or failed load stays visible (P-10).
 */
export function TreatmentsEntry(props: {
  treatments: CategoryCount & { urgent: number | undefined };
}) {
  const { treatments } = props;
  const { openLayer, open } = useLayer("treatments");
  return (
    <GroupedRow
      bare
      // The amber row of the card: its warning tone keeps the text colour and drops the grey hover (SG-COLOR-04).
      tone="warning"
      haspopup="dialog"
      expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
      // The word stays whole at 200 % text: it never breaks inside itself (issue 1113).
      title={
        <span className="whitespace-nowrap [overflow-wrap:normal]">{t("name.treatments")}</span>
      }
      // A flat fragment: the row breaks between the count and the overdue ones, not inside one (`metaParts`, issue 2675).
      meta={
        <>
          {treatments.status === "ready" && (
            <span className="font-semibold tabular-nums">{treatments.count}</span>
          )}
          {treatments.status === "ready" &&
            !!treatments.urgent &&
            t("entry.overdue", { count: treatments.urgent })}
          {treatments.status === "error"
            ? t("entry.failed")
            : treatments.status !== "ready" && t("entry.loading")}
        </>
      }
    />
  );
}

/**
 * The summary of the open items per category as text (US-QS-18). The treatments are part of it only while they have no
 * entry of their own on the "Jetzt dran" row (`withTreatments`); the warning tint is only an extra cue for overdue ones.
 */
export function TodaySummary(props: {
  withTreatments: boolean;
  treatments: CategoryCount & { urgent: number | undefined };
  watering: CategoryCount;
  hints: CategoryCount;
}) {
  const { treatments, watering, hints, withTreatments } = props;
  const parts: string[] = [];
  const failed: string[] = [];
  const add = (c: CategoryCount, name: string, text: (n: number) => string) => {
    if (c.status === "error") failed.push(name);
    else if (c.count) parts.push(text(c.count));
  };
  if (withTreatments)
    add(treatments, t("name.treatments"), (n) => {
      const base = plural.counted("summary.treatments", n);
      return treatments.urgent
        ? `${base}, ${t("summary.overdue", { count: treatments.urgent })}`
        : base;
    });
  add(watering, t("name.watering"), (n) => plural.counted("summary.watering", n));
  // The category is named as its tile and its layer name it, also where it failed (SG-COPY-03, F-0029).
  add(hints, t("name.hints"), (n) => plural.counted("summary.hints", n));
  if (parts.length === 0 && failed.length === 0) return null;
  const tint =
    withTreatments && treatments.urgent
      ? "rounded-control border border-warning-border bg-warning px-3 py-2 text-warning-foreground"
      : "text-muted-foreground";
  return (
    <p className={cn("text-sm", tint)}>
      {/* Each category breaks between the others and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
      {metaParts(
        <>
          {parts.join(" · ")}
          {failed.length > 0 &&
            `${parts.length > 0 ? " · " : ""}${t("summary.failed", { names: failed.join(", ") })}`}
        </>,
      )}
    </p>
  );
}

/**
 * The line under the title (US-QS-18, F-0070): the summary, or the achievement notice in its place. The notice's slot comes
 * first and hides itself while it is empty, so a day without a notice looks as before; while it holds the notice (a `peer`)
 * the summary hides, so the notice adds no height. Without a summary the notice adds its one line.
 */
export function TitleLine(props: { notice?: ReactNode; children: ReactNode }) {
  return (
    <>
      {props.notice}
      <div className="empty:hidden peer-[:not(:empty)]:hidden">{props.children}</div>
    </>
  );
}

type TodayOverviewProps = {
  api: string;
  token: () => Promise<string | undefined>;
  onOpen: (view: LinkTarget) => void;
  open: (d: TodayDestination) => void;
  /** Tiles of other modules after the categories (issue 1156). */
  tiles?: readonly TodayTile[] | undefined;
  /** The slot of the achievement notice, wired by the app (F-0070). */
  notice?: ReactNode;
  /** The notice at the top of the further tasks, wired by the app (issue 2702). */
  lead?: ReactNode;
  withheld?: (item: TodayItem) => boolean;
};

/**
 * The overview of "Heute": the page of the day with the summary and one tile per category (US-QS-18). The counts come
 * from the same requests and keys as the lists in the layers: both share one copy and a write updates both. Each
 * module hands its count over (`count`); the app nests them, the modules do not know each other. The page waits for the three
 * counts (and its list) as one region and shows one skeleton (issue 1697). `withheld` leaves out the tasks that point into a function
 * the page calls locked (US-QS-32, F-0099).
 */
export function TodayOverview(props: TodayOverviewProps) {
  const { api, token } = props;
  return (
    <TreatmentsPage
      api={api}
      token={token}
      count={(treatments) => (
        <WateringList
          api={api}
          token={token}
          count={(watering) => (
            <HintsPage
              api={api}
              token={token}
              onOpen={props.onOpen}
              count={(hints) => (
                <TodayPage
                  api={api}
                  token={token}
                  onOpen={props.open}
                  countsPending={[treatments, watering, hints].some((c) => c.status === "pending")}
                  {...(props.lead !== undefined ? { lead: props.lead } : {})}
                  {...(props.withheld ? { withheld: props.withheld } : {})}
                  treatmentsEntry={<TreatmentsEntry treatments={treatments} />}
                  summary={(treatmentFirst) => (
                    <TitleLine notice={props.notice}>
                      <TodaySummary
                        withTreatments={!treatmentFirst}
                        treatments={treatments}
                        watering={watering}
                        hints={hints}
                      />
                    </TitleLine>
                  )}
                  tiles={(treatmentFirst) => (
                    <Tiles
                      treatmentFirst={treatmentFirst}
                      treatments={treatments}
                      watering={watering}
                      hints={hints}
                      {...(props.tiles ? { more: props.tiles } : {})}
                    />
                  )}
                />
              )}
            />
          )}
        />
      )}
    />
  );
}
