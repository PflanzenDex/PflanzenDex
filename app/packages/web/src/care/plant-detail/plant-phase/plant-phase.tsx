import { useCallback } from "react";
import type { LightLocation, PhasesRow } from "@pflanzendex/core";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { careProfileLayerId } from "../../../collection";
import { useInvalidate, useQueryClient } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { sharedLocations } from "../../../light";
import { loadCarePhases } from "../../shared/api/care-phases-api";
import { switchedText } from "../../phases/phase-groups";
import { usePhaseSwitch } from "../../phases/use-phase-switch";
import { RefusalAlert, StatusNote } from "../../shared/notices/notices";
import { texts } from "@/shared/lib/text-rules/texts";
import { PhaseRow } from "./phase-row/phase-row";
import table from "./plant-phase.de.json";

const ui = texts(table);
type Token = () => Promise<string | undefined>;

const Loading = ({ text }: { text: string }) => (
  <p role="status" className="text-sm text-muted-foreground">
    {text}
  </p>
);

type Phase = { row: PhasesRow | null; locations: readonly LightLocation[] };

/**
 * A plant without a care phase says so in one line and offers the step that gives it one (P-08, P-09, SG-STATE-01): its own
 * care profile in its sheet, the one the section "Pflegeprofil" opens. The sheet opens from the focused button, so the page
 * holds one opener element of that sheet only (a second one would repeat its id).
 */
function UnknownPhase({ specimenId }: { specimenId: string }) {
  const profile = useLayer(careProfileLayerId(specimenId));
  return (
    <EmptySection
      text={ui("unknown")}
      action={{ label: ui("enterDormancy"), onClick: () => profile.openLayer() }}
    />
  );
}

/**
 * The care phase of this plant under its label "Pflegephase" (US-PHA-01, US-PHA-03, issue 1968): one flat row (`PhaseRow`)
 * with "Umstellen" where the plant has to move; an unknown phase says so (P-08).
 */
export function PhaseOfPlant(props: { api: string; token: Token; specimenId: string }) {
  const { api, token, specimenId } = props;
  const again = useInvalidate(["care", "phases"]);
  const move = usePhaseSwitch(api, token, again);
  const client = useQueryClient();
  const load = useCallback(
    async (t: string) => {
      const [p, l] = await Promise.all([loadCarePhases(api, t), sharedLocations(client, api, t)]);
      if (!p.ok) return p;
      if (!l.ok) return l;
      const row = p.value.find((r) => r.specimenId === specimenId) ?? null;
      return { ok: true as const, value: { row, locations: l.value } };
    },
    [api, specimenId, client],
  );
  return (
    <GroupedList free label={ui("title")} level={2}>
      <div className="grid gap-2">
        {move.message ? <StatusNote>{move.message}</StatusNote> : null}
        {move.error ? <RefusalAlert error={move.error} /> : null}
        {/* Its own key below the prefix of the grouping's key: the grouping reads the list of rows under ["care", "phases"],
            this part one row; a shared key handed the grouping the wrong shape (US-PHA-01). The prefix still refreshes both. */}
        <LoadFrame
          queryKey={["care", "phases", "plant", specimenId]}
          token={token}
          load={load}
          loadingText={ui("loading")}
          loadingStatus={<Loading text={ui("loading")} />}
        >
          {(data: Phase) =>
            data.row ? (
              <PhaseRow
                row={data.row}
                locations={data.locations}
                busy={move.running}
                onConfirm={(ids) =>
                  void move.confirm(ids, switchedText([data.row as PhasesRow], data.locations))
                }
              />
            ) : (
              <UnknownPhase specimenId={specimenId} />
            )
          }
        </LoadFrame>
      </div>
    </GroupedList>
  );
}
