import { useState, type ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router";
import { useFeature } from "@/shared/data";
import { useRequest } from "@/shared/request/use-request";
import { loadLeafLog } from "../plant-leaves/leaves-api";
import { loadVariegation } from "../plant-variegation/variegation-api";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { texts } from "@/shared/lib/text-rules/texts";
import { PlantHistory } from "../plant-detail/plant-history/plant-history";
import { PlantLeaves } from "../plant-leaves/plant-leaves";
import { PlantVariegation } from "../plant-variegation/plant-variegation";
import table from "./plant-course.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;
type Props = {
  api: string;
  token: Token;
  specimenId: string;
  onMeasure?: () => void;
  /** The plant is of a cultivar (US-VAR-07): only such a plant takes variegation events. */
  variegated?: boolean | undefined;
  /** The page of an archived plant (US-QS-32): its measurements and, where some were logged, its events, all read only. */
  archived?: boolean | undefined;
};

/**
 * The lists of "Verlauf": the measurements (the default), the leaves of the leaf log (US-WAC-07) and the variegation events
 * of a plant of a cultivar (US-VAR-07).
 */
const OPTIONS = [
  { value: "measurements", label: t("measurements") },
  { value: "leaves", label: t("leaves") },
  { value: "variegation", label: t("variegation") },
] as const;
type Option = (typeof OPTIONS)[number];
type Course = Option["value"];

const COURSE_PARAM = "course";
/** Measurements per page below the switch (starting value, assumption): the tab fits one screen on a small phone. */
const PAGE_SIZE = 2;

/**
 * The list in the address (`&course=measurements|leaves|variegation`): an absent value, an unknown one or a list this plant
 * does not have means the measurements. A change replaces the entry and keeps the state of the layer, as the tabs and parts
 * of the layers do (US-QS-23).
 */
function useCourse(shown: readonly Option[]): [Course, (value: Course) => void] {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const raw = params.get(COURSE_PARAM);
  const course = shown.find((o) => o.value === raw)?.value ?? "measurements";
  const choose = (value: Course) => {
    const next = new URLSearchParams(params);
    next.set(COURSE_PARAM, value);
    setParams(next, { replace: true, state: location.state });
  };
  return [course, choose];
}

/**
 * With the keeper switch `leaf_log` off the leaves show as long as some were logged: recorded facts stay readable. The
 * page of an archived plant has no leaf log.
 */
function useLeavesShown({ api, token, specimenId, archived }: Props): boolean {
  const on = useFeature("leaf_log");
  const logged = useRequest({
    queryKey: ["care", "leaves", specimenId],
    token,
    load: (current) => loadLeafLog(api, current, specimenId),
    enabled: !on && !archived,
  });
  return !archived && (on || (logged.value?.count ?? 0) > 0);
}

/**
 * A plant that takes events (of a cultivar, switch on, not archived) has the list from the start; any other one as long
 * as events are stored, so none disappears from "Verlauf" (P-10, US-VAR-07). A list that was shown stays until the layer
 * closes: removing the last event moves nothing under the keeper.
 */
function useVariegationShown({ api, token, specimenId, variegated, archived }: Props): boolean {
  const takes = useFeature("variegation") && variegated === true && !archived;
  const logged = useRequest({
    queryKey: ["care", "variegation", specimenId],
    token,
    load: (current) => loadVariegation(api, current, specimenId),
    enabled: !takes,
  });
  const has = (logged.value?.events.length ?? 0) > 0;
  const [hadFor, setHadFor] = useState<string | null>(null);
  if (has && hadFor !== specimenId) setHadFor(specimenId);
  return takes || has || hadFor === specimenId;
}

/**
 * "Verlauf" of a plant (US-QS-23, US-WAC-07, US-VAR-07): the measurements, and a switch in front of one list at a time once
 * the plant has a second one. The switch keeps its focus when the list changes, because the list is no new view
 * (route-focus). A keeper switch that is off leaves a list only while something was logged, read only (P-12, US-ONB-09).
 * The page of an archived plant shows the measurements and the logged variegation events (US-QS-32).
 */
export function PlantCourse(props: Props) {
  const leaves = useLeavesShown(props);
  const variegation = useVariegationShown(props);
  const has: Record<Course, boolean> = { measurements: true, leaves, variegation };
  const shown = OPTIONS.filter((o) => has[o.value]);
  const [course, choose] = useCourse(shown);
  if (shown.length === 1) return <PlantHistory {...props} />;
  const list = { api: props.api, token: props.token, specimenId: props.specimenId };
  const lists: Record<Course, ReactNode> = {
    measurements: <PlantHistory {...props} pageSize={PAGE_SIZE} />,
    leaves: <PlantLeaves {...list} />,
    variegation: <PlantVariegation {...list} readOnly={props.archived} />,
  };
  return (
    <Stack>
      <SegmentedControl label={t("label")} options={shown} value={course} onChange={choose} />
      {lists[course]}
    </Stack>
  );
}
