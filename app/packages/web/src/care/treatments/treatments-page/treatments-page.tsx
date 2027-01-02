import { useCallback, useRef, useState, type ReactNode } from "react";
import { OpenCount as OpenCountOf, type OpenCount } from "../../shared/api/open-count/open-count";
import { useInvalidate, useRequest } from "../../../shared/data";
import { OPEN_KEY, SPECIMENS_KEY } from "../../shared/api/query-keys";
import { OpenTreatments } from "../open-treatments/open-treatments";
import type { TreatmentDelete } from "../treatment-page/use-treatment-delete";
import { TreatmentHistory } from "../treatment-history/treatment-history";
import { Planning, usePlanning } from "../planning/planning";
import { loadTreatableSpecimens } from "../../shared/api/treatments-api";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { SectionSwipe } from "@/shared/patterns/elements/side-swipe/section-swipe/section-swipe";
import type { EmptyStateAction } from "@/shared/patterns/elements/empty-state/empty-state";
import { ADD_PLANT_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./treatments-page.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
type View = "open" | "done";
const VIEWS = [
  { value: "open", label: ui("views.open") },
  { value: "done", label: ui("views.done") },
] as const;

/**
 * Treatments: the open dates by urgency with "Erledigt" (US-BEH-02, US-BEH-03), the form to plan new ones, one date or
 * a course (US-BEH-01), and the done ones per specimen as history (US-BEH-03).
 * Every view says what to do next (P-09): without a specimen it points to the collection, after saving the list above
 * shows the new date. With `host` (the body of the page "Behandlungen" of "Heute", US-QS-14, DS-58) the page names the part, so
 * the list headings are for screen readers only, the open and the done treatments are one segment each (US-QS-18), and
 * planning opens the sheet through `onPlan` (US-BEH-01, the sheet owns the form).
 */
export function TreatmentsPage(props: {
  api: string;
  token: Token;
  host?: boolean;
  /** With the host: opens the planning layer (`?sheet=plan`, US-QS-18). */
  onPlan?: () => void;
  /** With `count` the page renders nothing of its own and hands the open count to it (US-QS-18). */
  count?: (open: OpenCount) => ReactNode;
  /** With the host: the deletions of the stack that wait for their undo (US-BEH-01). */
  del?: TreatmentDelete | undefined;
}) {
  const { count, ...page } = props;
  if (count)
    return (
      <OpenCountOf api={props.api} token={props.token}>
        {count}
      </OpenCountOf>
    );
  return <TreatmentsList {...page} />;
}

/**
 * The step of the empty open list, only where the screen does not show it yet (SG-STATE-01, owner 2026-11-16, issue
 * 2233): in the layer "Behandlung planen" stands below the list, so the line carries "Pflanze anlegen" only without a
 * plant; on the page the planning section carries "Pflanze anlegen" without a plant, so the line names a step only with
 * one.
 */
function emptyStep(
  host: boolean,
  canPlan: boolean,
  plan: () => void,
): EmptyStateAction | undefined {
  if (host) return canPlan ? undefined : { label: ui("emptyStep.plant"), href: ADD_PLANT_ADDRESS };
  return canPlan ? { label: ui("plan"), onClick: plan } : undefined;
}

/** The treatments on a page of "Heute": the open and the done ones, one segment each; `plan` is left out without a plant. */
function HostSections(props: {
  api: string;
  token: Token;
  next: EmptyStateAction | undefined;
  plan?: () => void;
  del?: TreatmentDelete | undefined;
}) {
  const { api, token } = props;
  const [view, setView] = useState<View>("open");
  return (
    <Stack>
      <SegmentedControl label={ui("viewsLabel")} options={VIEWS} value={view} onChange={setView} />
      <SectionSwipe>
        {view === "open" ? (
          <>
            <OpenTreatments api={api} token={token} host next={props.next} del={props.del} />
            {props.plan && (
              <Button
                type="button"
                variant="tinted"
                className="self-start rounded-full"
                onClick={props.plan}
              >
                {ui("plan")}
              </Button>
            )}
          </>
        ) : (
          <TreatmentHistory api={api} token={token} host />
        )}
      </SectionSwipe>
    </Stack>
  );
}

function TreatmentsList(props: {
  api: string;
  token: Token;
  host?: boolean;
  onPlan?: () => void;
  del?: TreatmentDelete | undefined;
}) {
  const { api, token, del } = props;
  const host = props.host === true;
  const firstField = useRef<HTMLInputElement | null>(null);
  const load = useCallback((t: string) => loadTreatableSpecimens(api, t), [api]);
  const request = useRequest({ queryKey: SPECIMENS_KEY, token, load });
  // The list of open treatments loads again after every successful plan (US-BEH-02).
  const onPlanned = useInvalidate(OPEN_KEY);
  const planning = usePlanning(api, token, () => onPlanned());
  const specimens = request.value ?? [];
  const canPlan = specimens.length > 0;
  const plan = host ? () => props.onPlan?.() : () => firstField.current?.focus();
  const next = emptyStep(host, canPlan, plan);
  if (host)
    return (
      <HostSections api={api} token={token} next={next} del={del} {...(canPlan ? { plan } : {})} />
    );
  return (
    <section aria-labelledby="treatments-title">
      <PageSections>
        <PageHeader headingId="treatments-title" title={ui("pageTitle")} />
        <OpenTreatments api={api} token={token} next={next} />
        <section aria-labelledby="plan-title">
          <Stack>
            <h2 id="plan-title" className="text-base font-semibold">
              {ui("plan")}
            </h2>
            <Planning request={request} planning={planning} focusRef={firstField} />
          </Stack>
        </section>
        {canPlan && <TreatmentHistory api={api} token={token} />}
      </PageSections>
    </section>
  );
}
