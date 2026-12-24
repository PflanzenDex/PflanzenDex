import type { SpecimenCard } from "@pflanzendex/core";
import { useRequest, type Request } from "@/shared/data";
import { dateText } from "@/shared/lib/format";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { useReportFailure } from "@/shared/patterns/elements/empty-state/empty-state.report";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { useHeldLoader } from "@/shared/ui/skeleton.delayed";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { LoadingNote, ErrorNotice } from "../../../specimens/cards/parts/parts";
import { loadRepotPlan, REPOT_PLAN_KEY, type RepotPlanView } from "../repot-api";
import { SignsOpener } from "./signs-opener/signs-opener";
import { FreePots } from "./free-pots/free-pots";
import { CurrentPot, HintList, SignsNone } from "./plan-lines/plan-lines";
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
 * The anchor of the section: an address with `&teil=umtopfen` scrolls to it. The element exists only while the section does, so a
 * plan that is off (`hidden`) leaves no empty cell in the tab and no gap that shows and goes (issue 1889).
 */
function Anchored(props: { id: string | undefined; children: React.ReactNode }) {
  if (props.id === undefined) return <>{props.children}</>;
  return (
    <div id={props.id} className="scroll-mt-4">
      {props.children}
    </div>
  );
}

/** The lines of the plan: the last repot and the pot, the hints, the observations and the two actions in one row. */
function PlanLines(props: { view: RepotPlanView; onRepot: () => void }) {
  const { view } = props;
  return (
    <div className="text-sm">
      <Stack>
        <div>
          <p>
            {view.lastRepot === null
              ? t("plan.lastUnknown")
              : t("plan.lastKnown", { date: dateText(view.lastRepot) })}
          </p>
          <CurrentPot pot={view.currentPot} />
        </div>
        <HintList hints={view.hints} season={view.seasonAdvice} />
        <SignsNone hints={view.hints} />
        <ControlRow>
          <Button type="button" variant="tinted" onClick={props.onRepot}>
            {t("plan.repot")}
          </Button>
        </ControlRow>
        <SignsOpener>{t("plan.signsOpen")}</SignsOpener>
      </Stack>
    </div>
  );
}

/**
 * The section "Umtopfen" of the tab Pflege (US-BES-19, FR-BES-27): the last repot, the current pot, the repot hints with their
 * reason, source and the observations ticked, the season and the two actions in one row; the free pots follow as a section of
 * their own (`FreePots`). Each fact stands once (issue 1967, Q14): the ticked observations are the hints with their day. The
 * observations are ticked on their own page (`?page=signs`), so the section stays short on a phone (issue 1328). Its label is the
 * heading of the section of a scrolling tab, no second segmented control (issue 1968, Q11).
 */
export function RepotPlanSection(props: {
  card: SpecimenCard;
  plan: Request<RepotPlanView>;
  access: PhotoAccess;
  onRepot: () => void;
  /** The id of the element that an address `&teil=umtopfen` scrolls to. */
  anchorId?: string | undefined;
}) {
  const { plan } = props;
  // The failed plan keeps its own look and says so to the frame: `?sheet=new-pot` gets no notice beside it (US-QS-32).
  useReportFailure(plan.status === "error" && plan.value === undefined);
  const loading = useHeldLoader(plan.status === "pending");
  if (loading)
    return (
      <Anchored id={props.anchorId}>
        <Frame>
          <LoadingNote>{t("plan.loading")}</LoadingNote>
        </Frame>
      </Anchored>
    );
  if (plan.status === "error")
    return (
      <Anchored id={props.anchorId}>
        <Frame>
          <ErrorNotice>
            <p>{t("plan.failed")}</p>
            {plan.error ? <p>{refusalText(plan.error)}</p> : null}
            <Button type="button" variant="tinted" onClick={plan.retry}>
              {t("plan.retry")}
            </Button>
          </ErrorNotice>
        </Frame>
      </Anchored>
    );
  const view = plan.value;
  if (view === undefined || view.hidden) return null;
  return (
    <>
      <Anchored id={props.anchorId}>
        <Frame>
          <PlanLines view={view} onRepot={props.onRepot} />
        </Frame>
      </Anchored>
      {view.equipmentOff ? null : (
        <FreePots pots={view.freePots} access={props.access} specimenId={props.card.id} />
      )}
    </>
  );
}
