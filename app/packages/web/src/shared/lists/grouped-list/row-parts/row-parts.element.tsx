import type { MouseEventHandler, ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "@/shared/ui/button";

/** The focusable element of a row: a link (`to`), a button (`onClick`) or plain content. */
export function RowElement(props: {
  id: string | undefined;
  to: string | undefined;
  /** The history state of the link (`to`): what the page it opens may read about where it was opened from. */
  linkState?: Record<string, unknown> | undefined;
  /** The link replaces the entry of the current address instead of adding one (a page that a layer opens, SG-NAV-05). */
  replace?: boolean | undefined;
  onClick: MouseEventHandler<HTMLButtonElement> | undefined;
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
    return (
      <Button
        id={props.id}
        type="button"
        variant="ghost"
        size="row"
        onClick={props.onClick}
        aria-haspopup={props.haspopup}
        aria-expanded={props.expanded}
        {...(props.label !== undefined ? { "aria-label": props.label } : {})}
        className={props.look}
      >
        {props.children}
      </Button>
    );
  return (
    <div id={props.id} className={props.look}>
      {props.children}
    </div>
  );
}
