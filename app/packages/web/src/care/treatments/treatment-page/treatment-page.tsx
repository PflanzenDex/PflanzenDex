import { useCallback, useState } from "react";
import type { TreatmentListRow } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { TODAY_SECTION, todayAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadOpenTreatments } from "../../shared/api/treatments-api";
import { OPEN_KEY } from "../../shared/api/query-keys";
import { RefusalAlert } from "../../shared/notices/notices";
import { MOVE_LAYER, MoveTreatment } from "./move-treatment/move-treatment";
import { useMove } from "./move-treatment/use-move";
import { treatmentActions } from "./treatment-actions/treatment-actions";
import { TreatmentFacts } from "./treatment-facts/treatment-facts";
import { TreatmentPageSkeleton } from "./treatment-page.skeleton";
import type { TreatmentDelete } from "./use-treatment-delete";
import { useTreatmentsBack, type TreatmentsBack } from "./use-treatments-back";
import table from "./treatment-page.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * The page of a treatment that is not open any more (done, deleted, or an address that names none): a way back to the list
 * (P-09). It keeps the refusal of a deletion in view, so it does not vanish without a word (P-10).
 */
function Gone(props: { back: TreatmentsBack; del: TreatmentDelete }) {
  return (
    <FullView title={ui("title")} back={props.back}>
      {props.del.error && <RefusalAlert error={props.del.error} />}
      <EmptyState
        title={ui("gone.title")}
        description={ui("gone.description")}
        action={{
          label: ui("gone.action"),
          to: todayAddress(TODAY_SECTION.treatments),
          replace: true,
        }}
        level={2}
      />
    </FullView>
  );
}

function Loaded(props: {
  api: string;
  token: Token;
  id: string;
  rows: readonly TreatmentListRow[];
  del: TreatmentDelete;
  back: TreatmentsBack;
}) {
  const { del, back, rows } = props;
  const index = rows.findIndex((r) => r.id === props.id);
  const row = del.hidden.has(props.id) ? undefined : rows[index];
  const move = useMove(props.api, props.token);
  const { openLayer } = useLayer(MOVE_LAYER);
  // A move that the server refused can take the treatment off the list (done elsewhere): the sheet stays with its text.
  const [shown, setShown] = useState(row);
  if (row && row !== shown) setShown(row);
  return (
    <>
      {row ? (
        <FullView
          title={ui("title")}
          back={back}
          actions={treatmentActions({
            onMove: openLayer,
            // The row waits in the list for the undo; the page goes back to it at once (SG-FEED-03).
            onDelete: () => {
              del.remove(row, index);
              back.onBack();
            },
          })}
        >
          {del.error && <RefusalAlert error={del.error} />}
          <TreatmentFacts row={row} />
        </FullView>
      ) : (
        <Gone back={back} del={del} />
      )}
      {shown && <MoveTreatment row={shown} move={move} />}
    </>
  );
}

/**
 * The page of one open treatment, `/today/treatments/<id>` (US-BEH-01, US-QS-32, SG-NAV-04): a pushed page of "Heute" with
 * the way back to "Behandlungen". Its bar holds "Verschieben", which opens the sheet with the date, and the menu "Mehr" with
 * "Behandlung löschen". It reads the open list, as the list page does; no read of its own.
 */
export function TreatmentPage(props: {
  api: string;
  token: Token;
  id: string;
  del: TreatmentDelete;
}) {
  const { api, token } = props;
  const back = useTreatmentsBack();
  const load = useCallback((t: string) => loadOpenTreatments(api, t), [api]);
  return (
    <LoadFrame
      queryKey={OPEN_KEY}
      token={token}
      load={load}
      loadingText={ui("loading")}
      loadingFallback={<TreatmentPageSkeleton />}
      skeletonAtOnce
      heading={ui("title")}
      back={back}
    >
      {(rows) => <Loaded {...props} rows={rows} back={back} />}
    </LoadFrame>
  );
}
