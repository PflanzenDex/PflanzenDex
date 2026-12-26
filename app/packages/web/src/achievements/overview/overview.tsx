import { useCallback, type ReactNode } from "react";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Button } from "@/shared/ui/button";
import { AccountTopicRow } from "@/shared/patterns/navigation/account-topic-row/account-topic-row";
import { LayerPartGroup } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part.group";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { errorText } from "@/shared/lib/error-text";
import { useInvalidate, useWriteAction } from "../../shared/data";
import { useRequest } from "@/shared/request/use-request";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { loadAchievements, markSeen, type AchievementsOverview } from "../achievements-api";
import { FirstStep } from "./first-step/first-step";
import table from "./overview.de.json";
const text = texts(table);
type Token = () => Promise<string | undefined>;
type Shown = Extract<AchievementsOverview, { calmMode: false }>;

/** "Als gesehen markieren" writes the seen state of the new achievements; they stay earned and only lose the mark (US-ACH-03). */
function NewNotice(props: { api: string; token: Token; ids: string[] }) {
  const { api, token, ids } = props;
  const reload = useInvalidate(["achievements"]);
  const write = useWriteAction(token, reload);
  return (
    <>
      <div role="status" className="rounded-lg border border-primary p-3">
        <ControlRow>
          <p className="m-0">
            {ids.length === 1 ? text("new.one") : text("new.many", { count: ids.length })}
          </p>
          <Button
            variant="tinted"
            pending={write.running}
            pendingLabel={text("new.pending")}
            // A seen mark: a background write with its own key, it frees no held key (US-QS-03).
            onClick={() => void write.runSilent((t, opts) => markSeen(api, t, ids, opts), "")}
          >
            {text("new.mark")}
          </Button>
        </ControlRow>
      </div>
      {write.error && (
        <Banner variant="error" onDismiss={write.error.dismiss}>
          {errorText(write.error.code)}
        </Banner>
      )}
    </>
  );
}

/** The account has no plant: the achievement that reads the plants says so (`no_specimen`, issue 2017). */
const noPlant = (overview: Shown) =>
  overview.groups.some((g) => g.open.some((i) => i.missing === "no_specimen"));

/**
 * What stands above the rows: the mark of the new achievements (US-ACH-03) and the first step (SG-ONB-02, P-09). Without a
 * plant the first step is the note of the first plant, which the app fills and the keeper can close (US-ONB-07).
 */
function Notices(props: { overview: Shown; api: string; token: Token; firstPlantNote: ReactNode }) {
  const { overview, api, token } = props;
  const newIds = overview.groups.flatMap((g) => g.earned.filter((i) => i.isNew).map((i) => i.id));
  return (
    <>
      {newIds.length > 0 && <NewNotice api={api} token={token} ids={newIds} />}
      {overview.firstStep &&
        (noPlant(overview) ? props.firstPlantNote : <FirstStep step={overview.firstStep} />)}
    </>
  );
}

/** The row "Erfolge" to its page with the groups. */
function EarnedRow({ overview }: { overview: Shown }) {
  const earned = overview.groups.reduce((n, g) => n + g.earned.length, 0);
  return (
    <AccountTopicRow
      section="achievements"
      topic="earned"
      value={earned === 0 ? text("value.none") : text("value.some", { count: earned })}
    />
  );
}

/** The row "Erfolge" while it loads (DS-52), at the top of the group; shows after the delay (DS-57). */
function PendingRow() {
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={text("loading")} className="min-w-0">
        <GroupedRowSkeleton bare />
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}

/**
 * The overview of the achievements (US-ACH-02): earned ones with date and specimen, open ones with the next step or
 * the data that is missing. Derived from the own data on every visit; no percentage, no score, no comparison with others
 * (FR-ACH-04). The list is the page "Erfolge" (US-QS-17, `EarnedPage`); every group is a section of one list, with its
 * earned and its open achievements as the sections "Erreicht" and "Noch offen", a state without achievements is not shown.
 * In calm mode nothing is shown (US-ACH-08). The row "Erfolge" and the rows of `children` (rhythm, year in review) are one inset
 * grouped list (SG-SHAPE-03); a failed read says so above it, and the other rows stay. `firstPlantNote` is what an account
 * without a plant sees above the rows.
 */
export function AchievementsOverviewSection(props: {
  api: string;
  token: Token;
  children?: ReactNode;
  firstPlantNote?: ReactNode;
}) {
  const load = useCallback((t: string) => loadAchievements(props.api, t), [props.api]);
  const r = useRequest({ queryKey: ["achievements", "overview"], token: props.token, load });
  if (r.value?.calmMode) return null;
  const shown = r.status === "ready" && r.value && !r.value.calmMode ? r.value : null;
  return (
    <Stack>
      {shown && (
        <Notices
          overview={shown}
          api={props.api}
          token={props.token}
          firstPlantNote={props.firstPlantNote}
        />
      )}
      {r.status === "error" && (
        <RequestState
          status="error"
          {...(r.error ? { errorText: r.error.text } : {})}
          onRetry={r.retry}
        />
      )}
      <LayerPartGroup>
        {r.status === "pending" && <PendingRow />}
        {shown && <EarnedRow overview={shown} />}
        {props.children}
      </LayerPartGroup>
    </Stack>
  );
}
