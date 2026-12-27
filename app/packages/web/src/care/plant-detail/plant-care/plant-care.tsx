import { useCallback, useState } from "react";
import type { TreatmentListRow, TreatmentRow } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { keepFieldWhilePressed } from "@/shared/ui/form.keep-focus";
import { entityKey, useInvalidate, useWriteAction } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import {
  completeTreatment,
  loadOpenTreatments,
  loadTreatmentHistory,
} from "../../shared/api/treatments-api";
import { historyKey, OPEN_KEY, TREATMENTS } from "../../shared/api/query-keys";
import { RefusalAlert, StatusNote } from "../../shared/notices/notices";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { dateText, UNKNOWN } from "../../shared/text";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { CHECK_GROUP } from "@/shared/lists/grouped-list/row-classes";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { NO_OPEN_TREATMENT } from "@/shared/lib/format";
import { LineSkeleton } from "./line-skeleton/line-skeleton";
import { OpenRow } from "./open-row/open-row";
import { usePlanning } from "../../treatments/planning/planning";
import { PhaseOfPlant } from "../plant-phase/plant-phase";
import { TreatmentForm } from "../../treatments/treatment-form/treatment-form";
import table from "./plant-care.de.json";

const ui = texts(table);
type Token = () => Promise<string | undefined>;
type Specimen = { id: string; name: string };

/** The open treatments of this plant with "Abhaken" (US-BEH-02, US-BEH-03). */
function OpenTreatmentsOfPlant(props: { api: string; token: Token; specimen: Specimen }) {
  const { api, token, specimen } = props;
  const again = useInvalidate(TREATMENTS);
  const write = useWriteAction(token, again);
  const load = useCallback((t: string) => loadOpenTreatments(api, t), [api]);
  return (
    <>
      {write.message ? <StatusNote>{write.message}</StatusNote> : null}
      {write.error ? <RefusalAlert error={write.error} /> : null}
      <LoadFrame
        queryKey={OPEN_KEY}
        token={token}
        load={load}
        loadingText={ui("openLoading")}
        loadingFallback={<LineSkeleton label={ui("openLoading")} className="w-1/2 text-base" />}
        skeletonAtOnce
      >
        {(all: readonly TreatmentListRow[]) => {
          const rows = all.filter((r) => r.specimenId === specimen.id);
          if (rows.length === 0) return <p className="text-base">{NO_OPEN_TREATMENT}</p>;
          return (
            <ScrollEntries
              items={rows}
              pageSize={1}
              label={ui("openLabel")}
              listClassName={CHECK_GROUP}
              getKey={(row) => row.id}
              renderItem={(row) => (
                <OpenRow
                  row={row}
                  busy={write.running}
                  onDone={() =>
                    void write.run(
                      (t, opts) => completeTreatment(api, t, row.id, opts),
                      ui("doneMessage", { reason: row.reason, name: row.specimenName }),
                      entityKey("treatment", row.id, "complete"),
                    )
                  }
                />
              )}
            />
          );
        }}
      </LoadFrame>
    </>
  );
}

/** The done treatments of this plant, newest first (US-BEH-03). */
function DoneTreatments(props: { api: string; token: Token; specimenId: string }) {
  const { api, token, specimenId } = props;
  const load = useCallback(
    (t: string) => loadTreatmentHistory(api, t, specimenId),
    [api, specimenId],
  );
  return (
    <LoadFrame
      queryKey={historyKey(specimenId)}
      token={token}
      load={load}
      loadingText={ui("doneLoading")}
      loadingFallback={<LineSkeleton label={ui("doneLoading")} className="w-1/2 text-sm" />}
      skeletonAtOnce
    >
      {(rows: readonly TreatmentRow[]) =>
        rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{ui("noDone")}</p>
        ) : (
          <ScrollEntries
            items={rows}
            pageSize={3}
            label={ui("doneLabel")}
            listClassName="text-sm"
            getKey={(row) => row.id}
            // The reason and the date break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675).
            renderItem={(row) =>
              metaParts(
                <>
                  {row.reason}
                  {" · "}
                  {ui("doneOn", { date: row.doneAt ? dateText(row.doneAt) : UNKNOWN })}
                </>,
              )
            }
          />
        )
      }
    </LoadFrame>
  );
}

/** "Behandlung planen" for this plant, ticked at the start (US-BEH-01); the form closes after a save. */
function PlanTreatment({
  api,
  token,
  specimen,
}: {
  api: string;
  token: Token;
  specimen: Specimen;
}) {
  const [open, setOpen] = useState(false);
  const planning = usePlanning(api, token, useInvalidate(TREATMENTS));
  const send: typeof planning.send = async (input) => {
    const ok = await planning.send(input);
    if (ok) setOpen(false);
    return ok;
  };
  return (
    <Stack dense>
      {planning.message ? <StatusNote>{planning.message}</StatusNote> : null}
      {planning.error ? <RefusalAlert error={planning.error} /> : null}
      {open ? (
        <TreatmentForm
          specimens={[specimen]}
          chosen={[specimen.id]}
          running={planning.running}
          onSend={send}
        />
      ) : null}
      <Button
        type="button"
        variant={open ? "plain" : "tinted"}
        aria-expanded={open}
        onMouseDown={keepFieldWhilePressed}
        onClick={() => setOpen(!open)}
      >
        {open ? ui("planCancel") : ui("plan")}
      </Button>
    </Stack>
  );
}

/**
 * "Pflege" of the plant page (US-QS-23, US-QS-32): the open treatments with "Abhaken", the planning and the done ones under
 * the visible label "Behandlungen", and the care phase with "Umstellen" under "Pflegephase" (SG-HEAD-03, issue 1968, F-0197).
 * The labels are the headings of the sections of a scrolling tab, which stands without a second segmented control (SG-CTRL-01,
 * owner answer Q11). All of it reuses the existing reads and writes (P-03); each part loads and fails on its own, so one
 * broken request does not hide the others (P-10).
 */
export function PlantCare(props: {
  api: string;
  token: Token;
  specimen: Specimen;
  /** Whether the plant can have a care phase: a cutting cannot (core lists plants only, FR-PHA-04), so its section is left out. */
  phase?: boolean;
}) {
  const { api, token, specimen } = props;
  return (
    <>
      <GroupedList free label={ui("treatments")} level={2}>
        <Stack dense>
          <OpenTreatmentsOfPlant api={api} token={token} specimen={specimen} />
          <PlanTreatment api={api} token={token} specimen={specimen} />
          <DoneTreatments api={api} token={token} specimenId={specimen.id} />
        </Stack>
      </GroupedList>
      {props.phase === false ? null : (
        <PhaseOfPlant api={api} token={token} specimenId={specimen.id} />
      )}
    </>
  );
}
