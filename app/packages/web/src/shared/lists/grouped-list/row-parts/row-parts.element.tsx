import type { MouseEventHandler, ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@/shared/ui/button";
import { NetworkReason, useNetworkGate } from "@/shared/ui/button.network-gate";

/** The focusable element of a row: a link (`to`), a button (`onClick`) or plain content. */
export function RowElement(props: {
  id: string | undefined;
  to: string | undefined;
  /** The history state of the link (`to`): what the page it opens may read about where it was opened from. */
  linkState?: Record<string, unknown> | undefined;
  /** The link replaces the entry of the current address instead of adding one (a page that a layer opens, SG-NAV-05). */
  replace?: boolean | undefined;
  onClick: MouseEventHandler<HTMLButtonElement> | undefined;
  /** The press writes at once: offline the button is inactive and its reason stands below it (US-QS-30). */
  needsNetwork?: boolean | undefined;
  haspopup: "dialog" | undefined;
  expanded: boolean | undefined;
  current: boolean | undefined;
  /** The accessible name where it adds a word to the visible text (`GroupedRow` `label`); none: the content names the element. */
  label?: string | undefined;
  look: string;
  children: ReactNode;
}) {
  // The id sits on the focusable element, so a view can return the focus to the row (the Konto index does).
  if (props.to !== undefined)
    return (
      <Link
        id={props.id}
        to={props.to}
        state={props.linkState}
        {...(props.replace ? { replace: true } : {})}
        aria-current={props.current ? "page" : undefined}
        aria-label={props.label}
        className={props.look}
      >
        {props.children}
      </Link>
    );
  if (props.onClick !== undefined)
    return props.needsNetwork ? (
      <OnlineRowButton {...props} onClick={props.onClick} />
    ) : (
      <RowButton {...props} onClick={props.onClick} />
    );
  return (
    <div id={props.id} className={props.look}>
      {props.children}
    </div>
  );
}

type RowButtonProps = Pick<
  Parameters<typeof RowElement>[0],
  "id" | "haspopup" | "expanded" | "label" | "look" | "children"
> & {
  onClick: MouseEventHandler<HTMLButtonElement> | undefined;
  /** The row is inactive offline and names its reason (`OnlineRowButton`). */
  offline?: boolean;
  describedBy?: string | undefined;
};

/** The row that acts. */
function RowButton(props: RowButtonProps) {
  return (
    <Button
      id={props.id}
      type="button"
      variant="ghost"
      size="row"
      onClick={props.onClick}
      aria-haspopup={props.haspopup}
      aria-expanded={props.expanded}
      aria-disabled={props.offline || undefined}
      aria-describedby={props.describedBy}
      {...(props.label !== undefined ? { "aria-label": props.label } : {})}
      className={props.look}
    >
      {props.children}
    </Button>
  );
}

/** A row that writes at once: the gate is set here, so a plain row subscribes to nothing. */
function OnlineRowButton(props: RowButtonProps) {
  const gate = useNetworkGate(undefined, props.onClick);
  return (
    <>
      <RowButton
        {...props}
        onClick={gate.press}
        offline={gate.offline}
        describedBy={gate.describedBy}
      />
      {gate.inline ? (
        <NetworkReason id={gate.reasonId} className="block px-4 pb-3 flat:px-0" />
      ) : null}
    </>
  );
}
