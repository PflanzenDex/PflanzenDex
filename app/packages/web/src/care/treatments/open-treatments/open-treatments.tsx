import { DUE_TODAY, type TreatmentListRow } from "@pflanzendex/core";
import { useCallback } from "react";
import type { EmptyStateAction } from "@/shared/patterns/elements/empty-state/empty-state";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { texts } from "@/shared/lib/text-rules/texts";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { useInvalidate } from "../../../shared/data";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { RefusalAlert } from "../../shared/notices";
import { Row } from "./treatment-row/treatment-row";
import { TreatmentSections } from "./treatment-sections/treatment-sections";
import { OpenTreatmentsSkeleton } from "./open-treatments.skeleton";
import { loadOpenTreatments } from "../../shared/api/treatments-api";
import { OPEN_KEY, TREATMENTS } from "../../shared/api/query-keys";
import table from "./open-treatments.de.json";
import { useCompletion } from "./use-completion";
// `t` names the token in the callbacks of this file, so the texts are `ui`.
const ui = texts(table);
type Token = () => Promise<string | undefined>;
/** One sentence that says what to do next (P-09): the overdue and the due-today dates first. */
export function nextStepText(rows: readonly TreatmentListRow[]): string | null {
  const overdue = rows.filter((r) => r.status.kind === "overdue").length;
  const today = rows.filter((r) => r.status.kind === DUE_TODAY).length;
  if (overdue === 0 && today === 0) return null;
  const parts = [];
  if (overdue > 0)
    parts.push(ui(overdue === 1 ? "next.overdue.one" : "next.overdue.other", { count: overdue }));
  if (today > 0)
    parts.push(ui(today === 1 ? "next.today.one" : "next.today.other", { count: today }));
  return ui("next.line", { parts: parts.join(", ") });
}

type Completion = ReturnType<typeof useCompletion>;
function OpenList(props: {
  all: readonly TreatmentListRow[];
  completion: Completion;
  next: EmptyStateAction | undefined;
  host: boolean;
}) {
  const { completion } = props;
  const visible = props.all.filter((r) => !completion.hidden.includes(r.id));
  const rows = placeHeld(visible, completion.undo.held, (r) => r.id);
  const held = new Map(completion.undo.held.map((h) => [h.key, h] as const));
  const next = nextStepText(rows);
  // One line and the next step, as every empty section of a page or sheet (US-QS-32, SG-STATE-01); without `next` the
  // step already stands on the screen and the line stays alone (issue 2233).
  if (rows.length === 0)
    return <EmptySection text={ui("empty.line")} {...(props.next ? { action: props.next } : {})} />;
  const rowOf = (row: TreatmentListRow) => {
    const state = held.get(row.id);
    return (
      <Row
        row={row}
        running={completion.running}
        onDone={() => completion.tick(row, rows.indexOf(row))}
        held={
          state
            ? {
                result: state.result,
                subject: ui("undoSubject", { reason: row.reason, name: row.specimenName }),
                busy: completion.running,
                onUndo: () => completion.reopen(row.id),
              }
            : undefined
        }
      />
    );
  };
  return (
    <>
      {next && !props.host && <p className="font-semibold">{next}</p>}
      <TreatmentSections
        rows={rows}
        rowOf={rowOf}
        // The page has the h1 and the list the h2; the sections follow as h3 and the names of the plants as h4 (SG-HEAD-03).
        level={3}
      />
    </>
  );
}

/**
 * The open treatments by urgency (US-BEH-02): earliest first (the server sorts), status as text, never by colour
 * alone. Without any, the view says so and what to do next (P-09): `next` is that action, unless the screen shows it.
 * Planning and every tick-off attempt invalidate the treatments, so this list and the history load again without a
 * page reload.
 */
export function OpenTreatments(props: {
  api: string;
  token: Token;
  /**
   * What to do when there is nothing open: plan one, or create a specimen first. Left out when the screen shows that
   * step already, so the empty line does not repeat it (SG-STATE-01, issue 2233).
   */
  next?: EmptyStateAction | undefined;
  /** Shown as the body of a page of "Heute" (US-QS-14): the page names the list, so its heading is for screen readers only. */
  host?: boolean;
}) {
  const { api, token } = props;
  const host = props.host === true;
  const changed = useInvalidate(TREATMENTS);
  const completion = useCompletion(api, token, changed);
  const load = useCallback((t: string) => loadOpenTreatments(api, t), [api]);
  return (
    <section aria-labelledby="open-treatments-title">
      <Stack>
        <h2 id="open-treatments-title" className={host ? "sr-only" : "text-base font-semibold"}>
          {ui("list")}
        </h2>
        {completion.failure && <RefusalAlert error={completion.failure} />}
        <LoadFrame
          queryKey={OPEN_KEY}
          token={token}
          load={load}
          loadingText={ui("loading")}
          loadingFallback={<OpenTreatmentsSkeleton {...(host ? { label: ui("loading") } : {})} />}
        >
          {(all) => <OpenList all={all} completion={completion} next={props.next} host={host} />}
        </LoadFrame>
      </Stack>
    </section>
  );
}
