import { useCallback, useMemo, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Droplet } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { SPECIES_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { useRequest, type ApiError } from "../../../shared/data";
import { DueCountOf, WATERING_KEY, type DueCount } from "../../api/due-count/due-count";
import { loadWateringPlan, type WateringPlanRow } from "../../api/reminders-api";
import { WateringListSkeleton } from "./watering-list.skeleton";
import { WateringGroups } from "./watering-groups/watering-groups";
import { useDueWrite } from "./use-due-write";
import table from "./watering-list.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/** The title and the way back of the page "Gießen" in the stack of "Heute" (DS-58, SG-NAV-04). */
export interface WateringFrame {
  readonly title: string;
  readonly back: PageBack;
}

/**
 * The page "Gießen" (US-MON-05 WL-1 to WL-8): the plants with a watering interval in the groups "Überfällig", "Heute" and
 * "Später" (due within the next 7 days; a plant further out is not listed), each with its one button, and "Alle n eintragen" in
 * the top bar from two due plants. The intervals are the keeper's own entries in the care profile; without one a plant is not
 * listed (nothing is invented, P-08). With `frame` the page is a
 * pushed page with the title and the action in the top bar; without it the list stands in a view of its own (`?tasks=watering`).
 */
export function WateringList(props: {
  api: string;
  token: Token;
  /** With `count` the list renders nothing of its own and hands the due count to it (US-QS-18). */
  count?: (due: DueCount) => ReactNode;
  frame?: WateringFrame;
}) {
  if (props.count)
    return (
      <DueCountOf api={props.api} token={props.token}>
        {props.count}
      </DueCountOf>
    );
  return (
    <DuePage api={props.api} token={props.token} {...(props.frame ? { frame: props.frame } : {})} />
  );
}

/**
 * The empty page (US-MON-05 WL-8, F-0025, SG-STATE-01): no plant is due in the next 7 days, or no plant has an interval. The list
 * cannot tell the two apart, so the title says what the list reckons ("fällig") and the line names the plants it leaves out; the
 * action leads to the intervals (P-08, P-09, P-10).
 */
function NothingToWater() {
  const navigate = useNavigate();
  return (
    <EmptyState
      level={2}
      icon={Droplet}
      title={ui("none.title")}
      description={ui("none.line")}
      action={{ label: ui("none.action"), onClick: () => void navigate(SPECIES_MODE_ADDRESS) }}
    />
  );
}

/** The refusal of a write stays below the list with the way to dismiss it (P-10, SG-FEED-02). */
function Refusal(props: { error: ApiError }) {
  return (
    <p role="alert" className="mt-3 rounded-lg border border-destructive p-3">
      {props.error.text}
      <RefusalClose error={props.error} />
    </p>
  );
}

/** "Alle n eintragen" (WL-5): one button for every plant due now; a press while a write runs does nothing. */
function AllButton(props: { count: number; busy: boolean; onAll: () => void }) {
  return (
    <Button
      type="button"
      variant="tinted"
      size="sm"
      aria-disabled={props.busy || undefined}
      onClick={() => {
        if (!props.busy) props.onAll();
      }}
    >
      {ui("all", { count: props.count })}
    </Button>
  );
}

/**
 * The page with its writes. The result of a write is in place (SG-FEED-03, WL-4, WL-6): the plant keeps its row with "Gegossen ·
 * Rückgängig", or the written plants are one result line; the announcer says the same text once. A refusal is the alert below the
 * list (P-10, SG-FEED-02).
 */
function DuePage(props: { api: string; token: Token; frame?: WateringFrame }) {
  const { api, token } = props;
  const load = useCallback((t: string) => loadWateringPlan(api, t), [api]);
  const request = useRequest({ queryKey: WATERING_KEY, token, load });
  const due = useDueWrite(api, token);
  const access = useMemo(() => ({ api, token }), [api, token]);
  const heldBy = useMemo(() => new Map(due.held.map((h) => [h.key, h] as const)), [due.held]);
  const shown = placeHeld<WateringPlanRow>(request.value ?? [], due.held, (r) => r.specimenId);
  const dueNow = shown.filter((r) => r.inDays <= 0 && !heldBy.has(r.specimenId));
  // From two due plants one write enters all of them (WL-5): all or nothing, with one result line and one undo (WL-6).
  const all =
    dueNow.length >= 2 ? (
      <AllButton
        count={dueNow.length}
        busy={due.running}
        onAll={() => due.water(dueNow.map((row) => ({ row, index: shown.indexOf(row) })))}
      />
    ) : null;
  const body = (
    <>
      <RequestState
        status={request.status}
        {...(request.error ? { errorText: request.error.text } : {})}
        onRetry={request.retry}
        skeleton={<WateringListSkeleton label={ui("loading")} />}
        offline={request.offline}
      >
        {shown.length === 0 ? (
          <NothingToWater />
        ) : (
          <WateringGroups
            rows={shown}
            held={heldBy}
            access={access}
            busy={due.running}
            focusKey={due.focusKey}
            water={due.water}
            undoGroup={due.undoGroup}
            onFocused={due.clearFocus}
          />
        )}
      </RequestState>
      {due.failure && <Refusal error={due.failure} />}
    </>
  );
  if (props.frame)
    return (
      <FullView title={props.frame.title} back={props.frame.back} action={all}>
        {body}
      </FullView>
    );
  return (
    <div className="flex flex-col gap-3">
      {all && <div className="self-end">{all}</div>}
      {body}
    </div>
  );
}
