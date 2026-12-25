import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { LightLocation, PhasesRow } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { SkeletonGroup } from "@/shared/ui/skeleton";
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

type Phase = { row: PhasesRow | null; locations: readonly LightLocation[] };

/**
 * A plant without a care phase says so in one line and offers the step that gives it one (P-08, P-09, SG-STATE-01): its own
 * care profile in its sheet, the one the section "Pflegeprofil" opens. The sheet opens from this button, handed on as its opener,
 * and the page holds one opener element of that sheet only (a second one would repeat its id).
 */
function UnknownPhase(props: { onOpen: (opener: HTMLElement) => void }) {
  return (
    <EmptySection
      text={ui("unknown")}
      action={{ label: ui("enterDormancy"), onClick: (event) => props.onOpen(event.currentTarget) }}
    />
  );
}

/**
 * The focus when the sheet that "Ruhephase eintragen" opened closes (WCAG 2.4.3, issue 1889): back on the button while it is still
 * there, else, when the save gave the plant a phase and the button is gone, on the label of the section, so the keeper is not left
 * on the page body. A sheet that another button of the page opened is not this one's business.
 */
function useReturnFocus(
  open: boolean,
  opener: RefObject<HTMLElement | null>,
  section: RefObject<HTMLElement | null>,
) {
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      if (opener.current) wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const button = opener.current;
    opener.current = null;
    if (button?.isConnected) return button.focus();
    const heading = section.current?.closest("section")?.querySelector<HTMLElement>("h2");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }, [open, opener, section]);
}

/** The one row of the phase at once: nothing below it moves when the phase arrives (US-QS-14, DS-52). */
const PhaseSkeleton = () => (
  <SkeletonGroup label={ui("loading")}>
    <GroupedRowSkeleton />
  </SkeletonGroup>
);

/**
 * The care phase of this plant under its label "Pflegephase" (US-PHA-01, US-PHA-03, issue 1968): one flat row (`PhaseRow`)
 * with "Umstellen" where the plant has to move; an unknown phase says so (P-08).
 */
export function PhaseOfPlant(props: { api: string; token: Token; specimenId: string }) {
  const { api, token, specimenId } = props;
  const again = useInvalidate(["care", "phases"]);
  const move = usePhaseSwitch(api, token, again);
  const client = useQueryClient();
  const profile = useLayer(careProfileLayerId(specimenId));
  const opener = useRef<HTMLElement | null>(null);
  const section = useRef<HTMLDivElement>(null);
  useReturnFocus(profile.open, opener, section);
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
      <div ref={section}>
        <Stack dense>
          {move.message ? <StatusNote>{move.message}</StatusNote> : null}
          {move.error ? <RefusalAlert error={move.error} /> : null}
          {/* Its own key below the prefix of the grouping's key: the grouping reads the list of rows under ["care", "phases"],
              this part one row; a shared key handed the grouping the wrong shape (US-PHA-01). The prefix still refreshes both. */}
          <LoadFrame
            queryKey={["care", "phases", "plant", specimenId]}
            token={token}
            load={load}
            loadingText={ui("loading")}
            loadingFallback={<PhaseSkeleton />}
            skeletonAtOnce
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
                <UnknownPhase
                  onOpen={(button) => {
                    opener.current = button;
                    profile.openLayer(button);
                  }}
                />
              )
            }
          </LoadFrame>
        </Stack>
      </div>
    </GroupedList>
  );
}
