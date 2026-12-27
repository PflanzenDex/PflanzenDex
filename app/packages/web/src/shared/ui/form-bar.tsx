import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/shared/lib/utils";
import { useOnline } from "@/shared/platform/browser/network";
import { useIsMd } from "@/shared/platform/browser/use-breakpoint";
import { useReportNetworkNeed } from "@/shared/platform/browser/network-need/network-need";
import { offlineReason } from "./button.network-gate";
import { useFormBarHost, type BarSlots, type FormBarHost } from "./form-bar.host";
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
 * The line under the bar (P-10): the status of the action, or, while the device is offline and the action writes at once
 * (`needsNetwork`), the reason that it waits. The confirming button names the same reason for assistive technology (its own
 * `aria-describedby`); this line is the one that everybody sees, because the note of the page lies behind a sheet.
 */
function useStatusText(props: FormBarProps): string | null | undefined {
  const online = useOnline();
  return props.needsNetwork && !online ? (props.networkReason ?? offlineReason) : props.status;
}

/**
 * The bar of a container: the buttons go through portals into the places of the container's top bar (`TopBar`), which is
 * outside its scroll region: "Abbrechen" at the leading edge, the confirming action at the trailing edge, the status line right
 * under them. The container drops its own close control while a form has bar actions (one close control). Nothing is drawn
 * until the container has its places.
 */
function HostBar(
  props: FormBarProps & Pick<FormBarHost, "close" | "leave"> & { slots: BarSlots | null },
) {
  const host = useFormBarHost();
  const register = host?.register;
  const { slots } = props;
  const status = useStatusText(props);
  const attached = slots !== null;
  React.useLayoutEffect(() => (attached ? register?.() : undefined), [attached, register]);
  // The status line under the title is the layer's one offline sentence then, so no note stands beside it (issue 3223).
  useReportNetworkNeed("bar", attached && props.needsNetwork === true);
  if (!slots) return null;
  const { onCancel, leave } = props;
  // A form's own way out leaves the layer the way its close does: it asks first for typed input (SG-FORM-06).
  const cancel = onCancel ? () => leave(onCancel) : props.close;
  return (
    <>
      {createPortal(<CancelButton onPress={cancel} />, slots.leading)}
      {createPortal(<ConfirmButton {...props} />, slots.trailing)}
      {status === undefined ? null : createPortal(<Status text={status} />, slots.status)}
    </>
  );
}

/**
 * A plain row in the content, after the last field, nothing sticky: the bar of a page form from `md`,
 * and of a form that no container and no region draws. The status line follows the row.
 */
function RowBar(props: FormBarProps & { cancel: (() => void) | undefined }) {
  const status = useStatusText(props);
  return (
    <>
      <div data-form-bar="" className={cn(ROW, "min-w-0", props.className)}>
        <Pair {...props} />
      </div>
      <Status text={status} />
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
  const status = useStatusText(props);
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
      <Status text={status} />
    </>,
    props.slot,
  );
}

/**
 * The actions of a form (US-QS-32, SG-SHEET-04): "Abbrechen" at the leading edge, the
 * confirming action at the trailing edge, the one filled button of the view (SG-BTN-02). There is no sticky footer inside the
 * content. Render it last in the form region, after the last field: in a sheet and a dialog the container draws the pair
 * into its own top bar outside the scroll region ("Abbrechen" leading, the title, the confirming action trailing), so
 * the confirming action is always in view; a page form (its content in a `FormBarRegion`) sticks it at the top of the form
 * below `md` and keeps a plain row after the last field from `md`. The confirming button names its form with `form`, so it
 * submits it from wherever it is drawn. Only one pair is in the page at a time.
 */
export function FormBar(props: FormBarProps) {
  const host = useFormBarHost();
  const region = useFormBarRegion();
  const isMd = useIsMd();
  if (host) return <HostBar {...props} slots={host.slots} close={host.close} leave={host.leave} />;
  if (region && !isMd) return region.slot ? <PageBar {...props} slot={region.slot} /> : null;
  return <RowBar {...props} cancel={props.onCancel} />;
}
