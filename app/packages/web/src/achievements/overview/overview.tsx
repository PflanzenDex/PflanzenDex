import { useCallback, type ReactNode } from "react";
import { Link } from "react-router";
import { ACHIEVEMENT_GROUP_COLLECTING } from "@pflanzendex/core";
import { SPECIES_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Button } from "@/shared/ui/button";
import { LayerPart } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part";
import { LayerPartGroup } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part.group";
import { GroupedRowSkeleton } from "@/shared/lists/grouped-list/grouped-row-skeleton/grouped-row-skeleton";
import { GroupSections } from "@/shared/lists/grouped-list/grouped-sections/grouped-sections";
import type { SectionGroup } from "@/shared/lists/grouped-list/grouped-sections/group-section/group-section";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { errorText } from "@/shared/lib/error-text";
import { useInvalidate, useWriteAction } from "../../shared/data";
import { useRequest } from "@/shared/request/use-request";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { loadAchievements, markSeen, type AchievementsOverview } from "../achievements-api";
import { GROUP_TITLES } from "./texts";
import { FirstStep } from "./first-step/first-step";
import { StateSection, type AchievementSection } from "./state-section/state-section";
import { CARDS } from "./achievement-cards/achievement-cards";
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
        {write.error && (
          <p role="alert" className="m-0 text-destructive">
            {errorText(write.error.code)}
          </p>
        )}
      </ControlRow>
    </div>
  );
}

/**
 * The groups of the overview as the sections of one list (SG-LIST-06). The group Sammeln has no achievements of its own; it
 * names the Pokédex instead (US-ACH-02).
 */
function sectionGroups(overview: Shown): SectionGroup<AchievementSection>[] {
  return overview.groups
    .filter((g) => g.group !== ACHIEVEMENT_GROUP_COLLECTING)
    .map((g) => ({
      key: g.group,
      label: GROUP_TITLES[g.group] ?? g.group,
      // The heading and the chip count the earned of all achievements of the group, open ones included (US-ACH-02).
      countText: text("count", { earned: g.earned.length, total: g.earned.length + g.open.length }),
      // A state without achievements has no section (SG-LIST-07: the heading already says how many are earned).
      items: [
        { kind: "earned" as const, items: g.earned },
        { kind: "open" as const, items: g.open },
      ].filter((s) => s.items.length > 0),
    }));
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

/** The row "Erfolge" and its layer with the groups. */
function EarnedRow({ overview }: { overview: Shown }) {
  const allEarned = overview.groups.every((g) => g.open.length === 0);
  const earned = overview.groups.reduce((n, g) => n + g.earned.length, 0);
  const groups = sectionGroups(overview);
  return (
    <LayerPart
      id="earned"
      title={text("title")}
      value={earned === 0 ? text("value.none") : text("value.some", { count: earned })}
    >
      <Stack dense>
        <GroupSections
          label={text("title")}
          level={3}
          // The sections of a group are not achievements, so "Das waren alle n" would count something else than the headings.
          endMarker={false}
          groups={groups}
          list={{
            listLabel: text("title"),
            pageSize: groups.length,
            getKey: (s) => s.kind,
            renderItem: (s) => <StateSection section={s} card={CARDS[s.kind]} />,
          }}
        />
        <p className="m-0 text-sm">
          {text("pokedex.before")}{" "}
          <Link to={SPECIES_MODE_ADDRESS} className="underline">
            {text("pokedex.link")}
          </Link>
          .
        </p>
        {allEarned && <p className="m-0 text-sm text-muted-foreground">{text("allEarned")}</p>}
      </Stack>
    </LayerPart>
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
 * (FR-ACH-04). The list is one layer "Erfolge" in pages by group (US-QS-15, SG-LIST-06); every group is a section of one list, with its earned and its open
 * achievements as the sections "Erreicht" and "Noch offen", a state without achievements is not shown. In calm mode
 * nothing is shown (US-ACH-08). The row "Erfolge" and the rows of `children` (rhythm, year in review) are one inset
 * grouped list (SG-SHAPE-03); a failed read says so above it, and the other rows stay. `firstPlantNote` is what an account
 * without a plant sees above the rows; it is mounted only then, so its request is sent only then.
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
