import type { MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { useLayer, useLayerLeave } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useLeaveLayerFor } from "@/shared/patterns/responsive/layer-sheet/use-layer.leave-for";
import { isPlainClick } from "@/shared/platform/routing/tab-stack/tab-stack";
import { accountTopicAddress } from "@/shared/patterns/navigation/navigation/account-address";
import { pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../ai.de.json";

const ui = texts(table);

/** The layer of a new task (`?sheet=new-task`, US-KI-08); the empty pages lead to it (issue 2022). */
export const NEW_TASK_LAYER = "new-task";

/**
 * The link to the page of how to connect a client (US-KI-07): a step into the page. From a sheet it takes the place of the
 * sheet's entry, so that Back does not open the sheet again.
 */
function useConnectStep() {
  const { pathname, search } = useLocation();
  return {
    to: accountTopicAddress("aiClients", "howto"),
    state: pushedFrom(pathname),
    replace: new URLSearchParams(search).has("sheet"),
  };
}

/**
 * "KI-Client verbinden" as the step under a text of the sheet of a new task (issue 2022, FX-81). Typed input asks first, and
 * the page then opens on the page the sheet was on (US-QS-32).
 */
export function ConnectButton({ className }: { className?: string }) {
  const { to, state, replace } = useConnectStep();
  const navigate = useNavigate();
  const leave = useLayerLeave();
  const leaveFor = useLeaveLayerFor(NEW_TASK_LAYER);
  const onClick = (event: MouseEvent) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    leave(() =>
      leaveFor((overPage) => void navigate(to, { state, replace: replace && !overPage })),
    );
  };
  return (
    <Button asChild variant="secondary" size="sm" className={className}>
      <Link to={to} state={state} replace={replace} onClick={onClick}>
        {ui("step.connect")}
      </Link>
    </Button>
  );
}

/** An empty part whose next step is to connect a client (SG-STATE-01, FX-81). */
export function EmptyConnect({ title }: { title: string }) {
  const step = useConnectStep();
  return <EmptyState compact title={title} action={{ label: ui("step.connect"), ...step }} />;
}

/**
 * An empty part (SG-STATE-01, FX-81): one line that says what is missing and one action that opens the layer `layer`.
 * The action gets the press from `EmptyState`, which passes the click on, so the button is the opener.
 */
export function EmptySheet({
  title,
  description,
  layer,
  label,
}: {
  /** A title has no full stop and holds one sentence (SG-COPY-01). */
  title: string;
  description?: string;
  layer: string;
  label: string;
}) {
  const { openLayer } = useLayer(layer);
  return (
    <EmptyState
      compact
      title={title}
      {...(description ? { description } : {})}
      action={{
        label,
        onClick: (event?: { currentTarget: HTMLElement | null }) =>
          openLayer(event?.currentTarget ?? null),
      }}
    />
  );
}
