import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/shared/lib/utils";
import { useIsMd } from "@/shared/platform/browser/use-breakpoint";
import { useFormBarHost, type BarSlots } from "./form-bar.host";
import { useFormBarRegion, usePageBar } from "./form-bar.page";
import {
  CancelButton,
  ConfirmButton,
  Pair,
  ROW,
  Status,
  type FormBarProps,
} from "./form-bar.parts";

export type { FormBarProps };

/**
 * The bar of a container: the buttons go through portals into the places of the container's top bar (`TopBar`), which is
 * outside its scroll region: "Abbrechen" at the leading edge, the confirming action at the trailing edge, the status line right
 * under them. The container drops its own close control while a form has bar actions (one close control). Nothing is drawn
 * until the container has its places.
 */
function HostBar(props: FormBarProps & { slots: BarSlots | null; close: () => void }) {
  const host = useFormBarHost();
  const register = host?.register;
  const { slots } = props;
  const attached = slots !== null;
  React.useLayoutEffect(() => (attached ? register?.() : undefined), [attached, register]);
  if (!slots) return null;
  const cancel = props.onCancel ?? props.close;
  return (
    <>
      {createPortal(<CancelButton onPress={cancel} />, slots.leading)}
      {createPortal(<ConfirmButton {...props} />, slots.trailing)}
      {props.status === undefined
        ? null
        : createPortal(<Status text={props.status} />, slots.status)}
    </>
  );
}

/**
 * A plain row in the content, after the last field, nothing sticky: the bar of a page form from `md`,
 * and of a form that no container and no region draws. The status line follows the row.
 */
function RowBar(props: FormBarProps & { cancel: (() => void) | undefined }) {
  return (
    <>
      <div data-form-bar="" className={cn(ROW, "min-w-0", props.className)}>
        <Pair {...props} />
      </div>
      <Status text={props.status} />
    </>
  );
}

/**
 * A page form below `md`: the bar sticks at the top of the form, below the app's top bar, and follows the visual viewport, so
 * with the keyboard open it stays above the keyboard and covers no field (SG-FORM-02, `usePageBar`). It is drawn into the
 * slot at the top of the `FormBarRegion`, because a sticky element only sticks within its parent. The solid fill hides the
 * fields that scroll under it. The status line follows the bar into the slot, so it stays right under the bar where the keeper
 * pressed the action.
 */
function PageBar(props: FormBarProps & { slot: HTMLElement }) {
  const ref = React.useRef<HTMLDivElement>(null);
  usePageBar(ref);
  return createPortal(
    <>
      <div
        ref={ref}
        data-form-bar=""
        className={cn(
          ROW,
          "sticky z-30 min-w-0 border-b border-border bg-background py-2",
          props.className,
        )}
      >
        <Pair {...props} cancel={props.onCancel} />
      </div>
      <Status text={props.status} />
    </>,
    props.slot,
  );
}

/**
 * The actions of a form (US-QS-32, SG-SHEET-04): "Abbrechen" at the leading edge, the
 * confirming action at the trailing edge, the one filled button of the view (SG-BTN-02). There is no sticky footer inside the
 * content. Render it last in the form region, after the last field: in a sheet, a dialog and a pane the container draws the pair
 * into its own top bar outside the scroll region ("Abbrechen" leading, the title, the confirming action trailing), so
 * the confirming action is always in view; a page form (its content in a `FormBarRegion`) sticks it at the top of the form
 * below `md` and keeps a plain row after the last field from `md`. The confirming button names its form with `form`, so it
 * submits it from wherever it is drawn. Only one pair is in the page at a time.
 */
export function FormBar(props: FormBarProps) {
  const host = useFormBarHost();
  const region = useFormBarRegion();
  const isMd = useIsMd();
  if (host) return <HostBar {...props} slots={host.slots} close={host.close} />;
  if (region && !isMd) return region.slot ? <PageBar {...props} slot={region.slot} /> : null;
  return <RowBar {...props} cancel={props.onCancel} />;
}
