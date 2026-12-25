import { useCallback } from "react";
import { Check, CircleDot, Clock, Minus, type LucideIcon } from "lucide-react";
import { AccountTopicRow } from "@/shared/patterns/navigation/account-topic-row/account-topic-row";
import { LayerPart } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { useRequest } from "../../shared/data";
import { CalmNote } from "../calm-mode/calm-note/calm-note";
import { RhythmPauses } from "./rhythm-pauses/rhythm-pauses";
import { loadRhythm, type RhythmWeekState } from "../achievements-api";
import table from "./care-rhythm.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * Icon and word per state: never colour alone (NFR-13), and no text glyph as the mark (SG-ICON-01, issue 1919). A week with
 * open tasks is no loss, only "offen" (FR-ACH-06).
 */
const WEEK: Record<RhythmWeekState, { icon: LucideIcon; word: string }> = {
  on_time: { icon: Check, word: ui("week.onTime") },
  open: { icon: CircleDot, word: ui("week.open") },
  pending: { icon: Clock, word: ui("week.pending") },
  none: { icon: Minus, word: ui("week.none") },
};

/** The legend under the grid, in the order of the states: each icon with its word (SG-COLOR-05, F-0295). */
const LEGEND: readonly RhythmWeekState[] = ["on_time", "open", "pending", "none"];

const weeks = (n: number): string => ui(n === 1 ? "weeks.one" : "weeks.other", { count: n });

/** The text of the rhythm: the run, the open tasks and what to do next, or what fills it (P-08, P-09). */
function RhythmText(props: {
  hasTasks: boolean;
  currentRun: number;
  longestRun: number;
  openTasks: number;
}) {
  const { hasTasks, currentRun, longestRun, openTasks } = props;
  if (!hasTasks) return <p className="m-0 text-sm text-muted-foreground">{ui("text.empty")}</p>;
  return (
    <>
      <p className="m-0">
        {ui("text.run", { current: weeks(currentRun), longest: weeks(longestRun) })}
      </p>
      {openTasks > 0 && (
        <p className="m-0 text-sm">
          {ui(openTasks === 1 ? "text.open.one" : "text.open.other", { count: openTasks })}
        </p>
      )}
      {openTasks === 0 && currentRun === 0 && (
        <p className="m-0 text-sm text-muted-foreground">{ui("text.restart")}</p>
      )}
    </>
  );
}

/**
 * The last 12 weeks, six per row (US-ACH-04), twelve once the layer is 28 rem wide: a narrow layer keeps six
 * (a container query, issue 1640). Each week shows its state as an icon, and a legend line under the grid names the
 * icons; the week's name for screen readers says the state in words too.
 */
function RhythmWeeks(props: { weeks: readonly { start: string; state: RhythmWeekState }[] }) {
  return (
    <>
      <Columns kind="cells" as="ol" label={ui("weeks.label")}>
        {props.weeks.map((w) => {
          const { icon: Icon, word } = WEEK[w.state];
          return (
            <li
              key={w.start}
              className="flex h-10 items-center justify-center rounded border border-border"
            >
              <Icon aria-hidden="true" className="size-5" />
              <span className="sr-only">{ui("weeks.name", { date: dateText(w.start), word })}</span>
            </li>
          );
        })}
      </Columns>
      <p className="m-0 text-sm text-muted-foreground">
        <MetaLine as="span">
          {LEGEND.map((state) => {
            const { icon: Icon, word } = WEEK[state];
            return (
              <span key={state} className="inline-flex items-center gap-1">
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {word}
              </span>
            );
          })}
        </MetaLine>
      </p>
    </>
  );
}

/** The rhythm of one account; an answer without weeks is a failure, never an empty page (P-10). */
function useRhythm(api: string, token: Token) {
  const load = useCallback((t: string) => loadRhythm(api, t), [api]);
  return useRequest({ queryKey: ["achievements", "rhythm"], token, load });
}

const weeksText = (v: { hasTasks: boolean; currentRun: number }): string =>
  !v.hasTasks ? ui("rhythm.none") : ui("rhythm.current", { weeks: weeks(v.currentRun) });

/**
 * The page of the care rhythm (US-ACH-04): the run, the open tasks and the last 12 weeks. A failed read has its retry and
 * the quiet mode says why nothing is shown (US-ACH-08, P-10).
 */
export function CareRhythmPage(props: { api: string; token: Token }) {
  const r = useRhythm(props.api, props.token);
  const v = r.value;
  if (v?.calmMode) return <CalmNote />;
  const broken = v !== undefined && !Array.isArray(v.weeks);
  return (
    <RequestState
      status={broken ? "error" : r.status}
      {...(r.error ? { errorText: r.error.text } : {})}
      onRetry={r.retry}
      skeletonAtOnce
      skeleton={
        <SkeletonGroup label={ui("loading")} className="min-w-0">
          <Skeleton className="h-24 w-full" />
        </SkeletonGroup>
      }
    >
      {v && !broken && (
        <Stack>
          <RhythmText
            hasTasks={v.hasTasks}
            currentRun={v.currentRun}
            longestRun={v.longestRun}
            openTasks={v.openTasks}
          />
          <RhythmWeeks weeks={v.weeks} />
        </Stack>
      )}
    </RequestState>
  );
}

/**
 * The care rhythm (US-ACH-04) as the row "Pflegerhythmus" to its page and the row "Urlaub eintragen" with its sheet: the
 * explicit pauses are a task of their own (US-QS-15). Gentler than a streak: nothing is shown as lost, a missed week names
 * the open tasks and what to do (P-09), and a new run starts with the next week on time. Without a due task the rhythm is
 * unknown and says what fills it (P-08). Calm mode, a read error or an unexpected answer show no rows (US-ACH-08).
 */
export function CareRhythmSection(props: { api: string; token: Token }) {
  const { api, token } = props;
  const v = useRhythm(api, token).value;
  if (!v || v.calmMode || !Array.isArray(v.weeks)) return null;
  return (
    <>
      <AccountTopicRow section="achievements" topic="rhythm" value={weeksText(v)} />
      <LayerPart id="pause" title={ui("pause.heading")} value={ui("pause.value")}>
        <RhythmPauses api={api} token={token} pauses={v.pauses ?? []} />
      </LayerPart>
    </>
  );
}
