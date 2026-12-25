import * as React from "react";
import { Drawer } from "vaul";
import { cn } from "@/shared/lib/utils";
import { FLAT_GROUPS } from "@/shared/lists/grouped-list/flat-groups/flat-groups";
import { StatusBarDim } from "@/shared/platform/device/status-bar/status-bar";
import { LayerScope } from "./layer-scope";
import type { BarState } from "./form-bar.host";
import { SheetHandle } from "./sheet.handle";
import { useSnapBack } from "./sheet.snap-back";
import { useCrampedWindow } from "./sheet.cramped";
import { useSheetHeight } from "./sheet.height";
import { useSheetFocus } from "./sheet.open-focus";
import { TitleRow } from "./sheet.title-row";

export type SheetPanelProps = Omit<
  React.ComponentPropsWithoutRef<typeof Drawer.Content>,
  "title"
> & {
  /** Required: the accessible name of the sheet (DS-40). */
  title: string;
  /** Optional description linked to the sheet. */
  description?: string;
  /** Required: the accessible name of the close button (German, from the caller; SG-SHEET-02). */
  closeLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** How often the parent refused a close (US-QS-32): each one snaps the sheet back to its place. */
  closeRefusals?: number;
  /**
   * The places of the sheet's top bar (US-QS-32, SG-SHEET-04): the elements a form draws "Abbrechen", its confirming action
   * and its status line into, and whether it has (`bar.active`: "Abbrechen" is the close control and the X is gone). Without
   * them the sheet has a close control and no form actions.
   */
  bar?: BarState;
  /** At least half a window high, also with a short content: a list that loads (US-QS-15, owner decision 2026-11-22, issue 2424). */
  halfHeight?: boolean;
  /** Opens at full height and keeps both heights ("Messen", the forms of a plant, SG-SHEET-02). */
  fullHeight?: boolean;
};

/** A sheet that is given no bar still has the places of one, so its top bar has the same shape (US-QS-32). */
const NO_BAR: BarState = {
  refs: { leading: () => undefined, trailing: () => undefined, status: () => undefined },
  active: false,
};

/**
 * The look of the sheet. Its height comes from the CSS variables that `useSheetHeight` sets (`--sheet-height`, `--sheet-max`,
 * `--sheet-min`; without them the sheet is as high as its content, at most 90 %).
 */
const SHEET =
  "fixed inset-x-0 bottom-0 z-50 mt-24 flex h-(--sheet-height) max-h-[var(--sheet-max,90dvh)] min-h-(--sheet-min) flex-col rounded-t-card bg-card shadow-elevation-2 pb-[env(safe-area-inset-bottom)] text-foreground";

/** The backdrop; it dims the status bar as long as it is on screen. */
function Scrim(props: { overlay: React.Ref<HTMLDivElement> }) {
  return (
    <Drawer.Overlay ref={props.overlay} className="fixed inset-0 z-50 bg-scrim">
      <StatusBarDim />
    </Drawer.Overlay>
  );
}

/** The optional description linked to the sheet. */
function SheetDescription(props: { text: string | undefined }) {
  if (!props.text) return null;
  return (
    <Drawer.Description className="px-4 text-sm text-muted-foreground">
      {props.text}
    </Drawer.Description>
  );
}

type SheetHeaderProps = {
  title: string;
  description: string | undefined;
  closeLabel: string;
  bar: BarState;
  height: ReturnType<typeof useSheetHeight>;
  cramped: boolean;
  close: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
};

/** What stays in place above the body: the handle, the top bar with the title and its actions, the description. */
function SheetHeader({ height, cramped, ...props }: SheetHeaderProps) {
  return (
    <div ref={height.headerRef} data-sheet-header="" className="shrink-0">
      {cramped ? null : <SheetHandle drag={height.drag} keys={height.keys} />}
      <TitleRow
        title={props.title}
        closeLabel={props.closeLabel}
        close={props.close}
        onClose={props.onClose}
        bar={props.bar}
        compact={cramped}
        handle={!cramped}
      />
      <SheetDescription text={props.description} />
    </div>
  );
}

/**
 * The scrolling body of the sheet: it scrolls, the header above it stays (DS-61, US-QS-15). A layer inside it (`LayerBody`)
 * is a column that takes the height of the body, so its content scrolls under the layer's action, which stays.
 */
function SheetBody(props: { children: React.ReactNode; ref: React.Ref<HTMLDivElement> }) {
  return (
    <div
      ref={props.ref}
      data-sheet-body=""
      data-scroll-region=""
      {...FLAT_GROUPS}
      className="overflow-y-auto overscroll-contain p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring has-[[data-layer-body]]:flex has-[[data-layer-body]]:min-h-0 has-[[data-layer-body]]:flex-1 has-[[data-layer-body]]:flex-col"
    >
      <LayerScope.Provider value>{props.children}</LayerScope.Provider>
    </div>
  );
}

/**
 * The Vaul part of the bottom sheet (US-QS-07, DS-23, DS-40, DS-08): handle, safe-area padding, the heights of US-QS-15.
 * `autoFocus` is required: Vaul 1.1 cancels Radix's focus-on-open by default, which left the focus on the trigger
 * and Tab walking the page behind the sheet (US-QS-14, issue 604, WCAG 2.4.3). `handleOnly` turns Vaul's own drag off:
 * the sheet's height changes by the handle only (`useSheetHeight`), and a swipe on the content scrolls it.
 * Only `sheet.tsx` imports this file, and only through a dynamic import, so Vaul and the height code stay out of the
 * initial JS.
 */
const SheetPanel = React.forwardRef<HTMLDivElement, SheetPanelProps>(
  (
    {
      className,
      title,
      description,
      closeLabel,
      children,
      open,
      onOpenChange,
      onOpenAutoFocus,
      onCloseAutoFocus,
      closeRefusals = 0,
      bar = NO_BAR,
      halfHeight,
      fullHeight,
      ...props
    },
    ref,
  ) => {
    const focus = useSheetFocus(onOpenAutoFocus, onCloseAutoFocus);
    const [sheet, setSheet] = React.useState<HTMLDivElement | null>(null);
    const { content, overlay } = useSnapBack(closeRefusals, ref, setSheet);
    const cramped = useCrampedWindow(bar.active);
    const height = useSheetHeight({
      title,
      open,
      sheet,
      cramped,
      closeRefusals,
      onOpenChange,
      halfHeight,
      fullHeight,
    });
    return (
      <Drawer.Root open={open} onOpenChange={onOpenChange} autoFocus handleOnly>
        <Drawer.Portal>
          <Scrim overlay={overlay} />
          <Drawer.Content
            ref={content}
            className={cn(SHEET, className)}
            {...props}
            {...height.attributes}
            onOpenAutoFocus={focus.onOpenAutoFocus}
            onCloseAutoFocus={focus.onCloseAutoFocus}
          >
            <SheetHeader
              {...{ title, description, closeLabel, bar }}
              height={height}
              cramped={cramped}
              close={focus.close}
              onClose={() => onOpenChange(false)}
            />
            <SheetBody ref={height.bodyRef}>{children}</SheetBody>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  },
);
SheetPanel.displayName = "SheetPanel";

export default SheetPanel;
