import * as React from "react";
import { createPortal } from "react-dom";
import { LayerScope } from "@/shared/ui/layer-scope";
import { NetworkScope } from "@/shared/platform/browser/network-need/network-need.scope";
import { Sheet, SheetContent, SheetTrigger } from "@/shared/ui/sheet";
import { OfflineNote } from "@/shared/patterns/states/offline-note/offline-note";
import { useIsMd } from "@/shared/platform/browser/use-breakpoint";
import { returnFocusOnClose } from "@/shared/platform/routing/route-focus/view-start";
import { FormBarHostContext, useBarHost } from "@/shared/ui/form-bar.host";
import { useLayerLeave } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { DialogPart } from "./dialog-part/dialog-part";
import { useOpenState, usePreloadDialog } from "./responsive-modal.state";

export type ResponsiveModalProps = {
  /** Required: the accessible name of the modal (DS-40). */
  title: string;
  description?: string;
  /** Accessible name of the dialog's close button (German, supplied by the caller). */
  closeLabel?: string;
  /** Element that opens the modal (rendered as is, `asChild`). Omit for a controlled modal. */
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Focus on open; Radix's default (the first focusable element) unless given, e.g. `focusModalTitle` for a layer. */
  onOpenAutoFocus?: (event: Event) => void;
  /** Runs once the modal has closed and left the page, after its exit animation (US-QS-15, F7); a layer keeps its body until then. */
  onExited?: () => void;
  /** How often the parent refused a close (US-QS-32): a sheet snaps back to its place at each one; a dialog does not move. */
  closeRefusals?: number;
  /** A sheet is half high at least, also with a short content (US-QS-15, owner decision 2026-11-22, issue 2424); a dialog is not affected. */
  halfHeight?: boolean;
  /** A sheet opens at full height and keeps both heights ("Messen", the forms of a plant, SG-SHEET-02); a dialog is not affected. */
  fullHeight?: boolean;
  /**
   * The element the focus returns to when the modal closes, for a controlled modal without a trigger (US-QS-08). When it
   * has left the page, the focus goes to the start of the view (`returnFocus`). Omit it to keep the default of each container.
   */
  returnFocusTo?: React.RefObject<HTMLElement | null> | undefined;
  /**
   * Shows the offline note in the flow at the top of the scrolling content, under the title, while the device is offline
   * (SG-STATE-05, SG-FEED-02, issue 1866); default `true`. A body that has its own scroll region with a pinned part, as a layer has,
   * sets it `false` and places the note itself, as the first thing of that scroll region (`LayerBody`).
   */
  offlineNote?: boolean;
  children: React.ReactNode;
};

/**
 * The children render once into a stable node that moves into whichever container is open, so their state survives a
 * viewport change across `md` (DS-23). `body` is the container's slot; `host` is what the children render into.
 * `onExited` runs once after each close, when the modal has left the page: when its container unmounts after the exit
 * animation (a sheet slides out, a dialog has none), or at once when no container is mounted (US-QS-15, F7). A modal that
 * was never open owes no exit, so its mount does not call it: a tap in the mount turn must keep the content it asked for
 * (issue 3103).
 */
function useHost(open: boolean, onExited: (() => void) | undefined) {
  const [host] = React.useState(() => {
    const node = document.createElement("div");
    node.className = "contents";
    return node;
  });
  const mounted = React.useRef<HTMLDivElement | null>(null);
  const exited = React.useRef(onExited);
  // `isOpen` is `open` as of the last commit; `owed` is set by an opening and cleared by the exit it pays for.
  const isOpen = React.useRef(false);
  const owed = React.useRef(false);
  React.useLayoutEffect(() => {
    exited.current = onExited;
    isOpen.current = open;
    if (open) owed.current = true;
  });
  // An unmounting container of a modal that is open (a viewport change across `md`) is no exit: the next container takes over.
  const leave = React.useCallback(() => {
    if (!owed.current || isOpen.current || mounted.current) return;
    owed.current = false;
    exited.current?.();
  }, []);
  const slot = React.useCallback(
    (el: HTMLDivElement | null) => {
      el?.appendChild(host);
      mounted.current = el;
      if (!el) leave();
    },
    [host, leave],
  );
  React.useEffect(() => {
    leave();
  }, [open, leave]);
  return { host, body: <div ref={slot} className="contents" /> };
}

type Hosted = { host: HTMLElement; barHost: React.ContextType<typeof FormBarHostContext> };

/**
 * The children go through a portal, so the sheet and the dialog provide nothing to them: the form bar host (US-QS-32) and the
 * layer scope (SG-LIST-01) come from here. The offline note is the first thing of the hosted content, so it stands in the flow
 * under the title in the sheet and in the dialog (issue 1866); the sheet's body is a block (`mb-4` is its gap), the dialog's a column
 * with a gap of its own.
 */
function HostedChildren(
  props: Hosted & { note: boolean; sheet: boolean; children: React.ReactNode },
) {
  return createPortal(
    <FormBarHostContext.Provider value={props.barHost}>
      <LayerScope.Provider value>
        <NetworkScope>
          {props.note ? (
            <OfflineNote where="sheet" className={props.sheet ? "mb-4" : undefined} />
          ) : null}
          {props.children}
        </NetworkScope>
      </LayerScope.Provider>
    </FormBarHostContext.Provider>,
    props.host,
  );
}

/** The bar host of the modal. A form's own "Abbrechen" goes through the guard of the layer or form around it (SG-FORM-06). */
function useGuardedBarHost(close: () => void) {
  return useBarHost(close, useLayerLeave());
}

/**
 * Modal for content a phone user fills in (US-QS-07, DS-23): bottom sheet below `md`, centered dialog from `md`.
 * The children are rendered once into a stable host node that moves between the two containers,
 * so their state survives a viewport change across `md`. What the forms inside learn about the bar is the top bar of the
 * sheet below `md` and of the dialog from `md` (US-QS-32).
 */
export function ResponsiveModal({
  title,
  description,
  closeLabel,
  trigger,
  open: openProp,
  onOpenChange,
  onOpenAutoFocus,
  onExited,
  closeRefusals,
  returnFocusTo,
  offlineNote = true,
  children,
  ...heights
}: ResponsiveModalProps) {
  const isMd = useIsMd();
  const { open, setOpen, opened } = useOpenState(openProp, onOpenChange);
  usePreloadDialog(isMd);
  const { host, body } = useHost(open, onExited);
  const { host: barHost, bar } = useGuardedBarHost(() => setOpen(false));
  // A sheet returns the focus to the element given, as the dialog does (US-QS-08); Vaul would use what had the focus at open.
  const sheetCloseFocus = returnFocusOnClose(returnFocusTo);
  return (
    <>
      {isMd ? (
        <DialogPart
          title={title}
          description={description}
          closeLabel={closeLabel}
          trigger={trigger}
          open={open}
          opened={opened}
          onOpenChange={setOpen}
          onOpenAutoFocus={onOpenAutoFocus}
          returnFocusTo={returnFocusTo}
          bar={bar}
          body={body}
        />
      ) : (
        <Sheet open={open} onOpenChange={setOpen}>
          {trigger ? <SheetTrigger asChild>{trigger}</SheetTrigger> : null}
          <SheetContent
            title={title}
            {...(description ? { description } : {})}
            {...(closeLabel !== undefined ? { closeLabel } : {})}
            {...(onOpenAutoFocus ? { onOpenAutoFocus } : {})}
            {...(sheetCloseFocus ? { onCloseAutoFocus: sheetCloseFocus } : {})}
            {...(closeRefusals !== undefined ? { closeRefusals } : {})}
            {...heights}
            bar={bar}
          >
            {body}
          </SheetContent>
        </Sheet>
      )}
      <HostedChildren host={host} barHost={barHost} note={offlineNote} sheet={!isMd}>
        {children}
      </HostedChildren>
    </>
  );
}
