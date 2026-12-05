import {
  GENERAL_STARTING_VALUE,
  REPOT_INTERVAL_STARTING_MONTHS,
  type PlanPot,
  type RepotHint,
  type RepotPlan,
  type SpecimenCard,
} from "@pflanzendex/core";
import { useRequest, type Request } from "@/shared/data";
import { dateText } from "@/shared/lib/format";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { Button } from "@/shared/ui/button";
import { useHeldLoader } from "@/shared/ui/skeleton.delayed";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { LoadingNote, Quiet, ErrorNotice } from "../../../specimens/cards/parts/parts";
import { loadRepotPlan, REPOT_PLAN_KEY, type RepotPlanView } from "../repot-api";
import { signLabel } from "./observations/observations";
import { SignsOpener } from "./signs-opener/signs-opener";
import { FreePots } from "./free-pots/free-pots";
import { nameHasSize, potSizeText } from "./pot-text";
import table from "../repot.de.json";

const t = texts(table);

/** No token while no access is given: a cutting has no repot part, so its plan is never read (US-BES-04). */
const noToken = async () => undefined;

/**
 * The repot plan of a plant (US-BES-19): it is read only while the plant has the repot part or its layer is open
 * (`access` given), and it is read again on every opening (`fresh`), so the hints follow the last write.
 */
export function useRepotPlan(
  card: SpecimenCard,
  access: PhotoAccess | undefined,
): Request<RepotPlanView> {
  return useRequest<RepotPlanView>({
    queryKey: REPOT_PLAN_KEY(card.id),
    token: access?.token ?? noToken,
    load: (token) => loadRepotPlan(access?.api ?? "", token, card.id),
    fresh: true,
    enabled: access !== undefined,
  });
}

/** The section's frame: its visible label, the one heading of the section (SG-HEAD-03, issue 1968). */
function Frame(props: { children: React.ReactNode }) {
  return (
    <GroupedList free label={t("plan.title")} level={2}>
      {props.children}
    </GroupedList>
  );
}

/**
 * The section "Umtopfen" of the tab Pflege (US-BES-19, FR-BES-27): the last repot, the current pot, the repot hints with their
 * reason, source and the observations ticked, the season, the free pots with the way to record one, and the two actions in one
 * row. Each fact is told once (issue 1967, Q14): the ticked observations are the hints with their day. The observations are
 * ticked on their own page (`?page=signs`), so the section stays short on a phone (issue 1328). Its label is the heading of the
 * section of a scrolling tab, no second segmented control (issue 1968, Q11).
 */
export function RepotPlanSection(props: {
  card: SpecimenCard;
  plan: Request<RepotPlanView>;
  access: PhotoAccess;
  onRepot: () => void;
}) {
  const { plan } = props;
  const loading = useHeldLoader(plan.status === "pending");
  if (loading)
    return (
      <Frame>
        <LoadingNote>{t("plan.loading")}</LoadingNote>
      </Frame>
    );
  if (plan.status === "error")
    return (
      <Frame>
        <ErrorNotice>
          <p>{t("plan.failed")}</p>
          {plan.error ? <p>{refusalText(plan.error)}</p> : null}
          <Button type="button" variant="tinted" onClick={plan.retry}>
            {t("plan.retry")}
          </Button>
        </ErrorNotice>
      </Frame>
    );
  const view = plan.value;
  if (view === undefined || view.hidden) return null;
  return (
    <Frame>
      <div className="grid gap-3 text-sm">
        <div>
          <p>
            {view.lastRepot === null
              ? t("plan.lastUnknown")
              : t("plan.lastKnown", { date: dateText(view.lastRepot) })}
          </p>
          <CurrentPot pot={view.currentPot} />
        </div>
        <HintList hints={view.hints} season={view.seasonAdvice} />
        {view.equipmentOff ? null : (
          <FreePots pots={view.freePots} access={props.access} specimenId={props.card.id} />
        )}
        <SignsNone hints={view.hints} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="tinted" onClick={props.onRepot}>
            {t("plan.repot")}
          </Button>
        </div>
        <SignsOpener>{t("plan.signsOpen")}</SignsOpener>
      </div>
    </Frame>
  );
}

/** The hints of the plan, or "Gerade kein Grund zum Umtopfen." (P-09); the season advice follows the hints. */
function HintList(props: { hints: readonly RepotHint[]; season: RepotPlan["seasonAdvice"] }) {
  if (props.hints.length === 0) return <Quiet>{t("plan.none")}</Quiet>;
  return (
    <div className="grid gap-1">
      <ul aria-label={t("plan.hints")} className="m-0 grid list-none gap-2 p-0">
        {props.hints.map((hint) => (
          <li key={hint.reason} className="grid gap-0.5">
            <HintText hint={hint} />
          </li>
        ))}
      </ul>
      {props.season === "spring" ? <p>{t("season.spring")}</p> : null}
      {props.season === "phase_unknown" ? <p>{t("season.unknown")}</p> : null}
    </div>
  );
}

/** One hint: the time hint names how long ago and its source; an observation names itself and its day (P-08). */
function HintText({ hint }: { hint: RepotHint }) {
  if (hint.reason !== "interval")
    return (
      <span>
        {t("hint.sign", { label: signLabel(hint.reason), date: dateText(hint.tickedOn) })}
      </span>
    );
  return (
    <>
      <span>
        {hint.monthsAgo === 1
          ? t("plan.intervalOne", { months: hint.monthsAgo })
          : t("plan.intervalOther", { months: hint.monthsAgo })}
      </span>
      <Quiet>
        {hint.source === GENERAL_STARTING_VALUE
          ? t("plan.general", { months: REPOT_INTERVAL_STARTING_MONTHS })
          : t("plan.source", { source: hint.source })}
      </Quiet>
    </>
  );
}

/** The pot the plant sits in; without a recorded pot the line says so (P-08). */
function CurrentPot(props: { pot: PlanPot | null }) {
  const { pot } = props;
  if (pot === null) return <p>{t("pot.currentNone")}</p>;
  if (nameHasSize(pot)) return <p>{t("pot.currentNameOnly", { name: pot.name })}</p>;
  return (
    <p>
      {pot.diameterCm === null
        ? t("pot.currentUnknownSize", { name: pot.name })
        : t("pot.current", { name: pot.name, size: potSizeText(pot) })}
    </p>
  );
}

/**
 * "Beobachtungen: keine" where none is ticked. Ticked ones are the hints above with their day, so no joined line repeats them
 * (issue 1967, F-0196, Q14: each fact once per view).
 */
function SignsNone(props: { hints: readonly RepotHint[] }) {
  if (props.hints.some((h) => h.reason !== "interval")) return null;
  return <p>{t("plan.signsNone")}</p>;
}
