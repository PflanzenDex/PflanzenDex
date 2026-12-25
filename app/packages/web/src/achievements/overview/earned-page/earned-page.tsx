import { useCallback } from "react";
import { Link } from "react-router";
import { ACHIEVEMENT_GROUP_COLLECTING } from "@pflanzendex/core";
import { SPECIES_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { GroupSections } from "@/shared/lists/grouped-list/grouped-sections/grouped-sections";
import type { SectionGroup } from "@/shared/lists/grouped-list/grouped-sections/group-section/group-section";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { useRequest } from "@/shared/request/use-request";
import { loadAchievements, type AchievementsOverview } from "../../achievements-api";
import { CalmNote } from "../../calm-mode/calm-note/calm-note";
import { GROUP_TITLES } from "../texts";
import { CARDS } from "../achievement-cards/achievement-cards";
import { StateSection, type AchievementSection } from "../state-section/state-section";
import table from "../overview.de.json";

const text = texts(table);
type Token = () => Promise<string | undefined>;
type Shown = Extract<AchievementsOverview, { calmMode: false }>;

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

function Groups({ overview }: { overview: Shown }) {
  const groups = sectionGroups(overview);
  return (
    <Stack dense>
      <GroupSections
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
      {overview.groups.every((g) => g.open.length === 0) && (
        <p className="m-0 text-sm text-muted-foreground">{text("allEarned")}</p>
      )}
    </Stack>
  );
}

/**
 * The page "Erfolge" (US-ACH-02, US-QS-17): every group with its earned and its open achievements. A failed read has its
 * retry and the quiet mode says why nothing is shown (US-ACH-08, P-10).
 */
export function EarnedPage(props: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadAchievements(props.api, t), [props.api]);
  const r = useRequest({ queryKey: ["achievements", "overview"], token: props.token, load });
  if (r.value?.calmMode) return <CalmNote />;
  return (
    <RequestState
      status={r.status}
      {...(r.error ? { errorText: r.error.text } : {})}
      onRetry={r.retry}
      skeletonAtOnce
      skeleton={
        <SkeletonGroup label={text("loading")} className="min-w-0">
          <Skeleton className="h-40 w-full" />
        </SkeletonGroup>
      }
    >
      {r.value && !r.value.calmMode && <Groups overview={r.value} />}
    </RequestState>
  );
}
