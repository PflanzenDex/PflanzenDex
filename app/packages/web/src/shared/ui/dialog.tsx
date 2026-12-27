import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { FLAT_GROUPS } from "@/shared/lists/grouped-list/flat-groups/flat-groups";
import { StatusBarDim } from "@/shared/platform/device/status-bar/status-bar";
import type { BarState } from "./form-bar.host";
import { keepFieldWhilePressed } from "./form.keep-focus";
import { LayerScope } from "./layer-scope";
import { focusOnOpen } from "./sheet.open-focus";
import { EXIT_LOOK, TITLE_LOOK, TopBar } from "./top-bar";
import { useScrollAccess } from "./dialog.scroll-access";
import table from "./sheet.de.json";

const ui = texts(table);

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;

export type DialogContentProps = Omit<
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
  "title"
> & {
  /** Required: the accessible name of the dialog (DS-40). */
  title: string;
  /** Optional description linked via `aria-describedby`; markup only for a name in it (SG-TYPE-06). */
  description?: React.ReactNode;
  /** Accessible name of the close button. The caller supplies the German wording. */
  closeLabel?: string;
  /**
   * The places of the dialog's top bar (US-QS-32, SG-SHEET-04): "Abbrechen" at the leading edge, the title, the confirming
   * action at the trailing edge, outside the scroll region, so the confirming action is always in view. A form draws into them
   * (`FormBar`), and then "Abbrechen" is the close control. Without it the dialog is a plain one: its title, its content and a
   * close control in the corner.
   */
  bar?: BarState;
};

/**
 * The top of a dialog: with the places of a top bar (`bar`, US-QS-32, SG-SHEET-04) the title between the close control or
 * "Abbrechen" and the confirming action; without them the title alone, and the close control stands in the corner (`DialogCorner`).
 */
function DialogTop(props: { title: string; closeLabel: string; bar: BarState | undefined }) {
  if (!props.bar)
    return (
      <DialogPrimitive.Title tabIndex={-1} className="text-base font-semibold leading-none">
        {props.title}
      </DialogPrimitive.Title>
    );
  return (
    <TopBar
      bar={props.bar}
      title={
        <DialogPrimitive.Title tabIndex={-1} className={TITLE_LOOK}>
          {props.title}
        </DialogPrimitive.Title>
      }
      exit={
        <DialogPrimitive.Close
          aria-label={props.closeLabel}
          onMouseDown={keepFieldWhilePressed}
          data-close
          data-sheet-chrome=""
          className={EXIT_LOOK}
        >
          <X aria-hidden="true" className="size-5" />
        </DialogPrimitive.Close>
      }
    />
  );
}

/** The close control of a plain dialog, in its corner. A dialog with a top bar has it in the bar instead. */
function DialogCorner(props: { closeLabel: string }) {
  return (
    <DialogPrimitive.Close
      aria-label={props.closeLabel}
      onMouseDown={keepFieldWhilePressed}
      className="absolute right-2 top-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-control forced-colors:border forced-colors:border-[color:ButtonText] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
    >
      <X aria-hidden="true" className="size-5" />
    </DialogPrimitive.Close>
  );
}

/**
 * Modal dialog (US-QS-07, DS-23, DS-40): focus trap, Esc closes, focus returns to the trigger (Radix). The title stays, and
 * what the dialog holds is its scroll region when it is longer than the dialog (US-QS-15, DS-61); the top bar of a form (`bar`,
 * US-QS-32) stays above it. The margin and the padding
 * of the region cancel each other: the region reaches into the padding of the dialog, so the focus ring of a control at its
 * edge is not clipped, and the layer inside it (`LayerBody`, the same 1 rem at the sides) adds no sideways scroll. At the
 * sides and the bottom they are 1 rem. At the top they are 0.5 rem, so what scrolls is clipped with a gap below the title or
 * the description instead of at it (US-QS-27, issue 2995); the region of `LayerBody` takes the same 0.5 rem here, so that it
 * starts where this one does and its focus ring stays whole.
 */
const DialogContent = React.forwardRef<HTMLDivElement, DialogContentProps>(
  (
    {
      className,
      title,
      description,
      closeLabel = ui("sheet.close"),
      bar,
      onOpenAutoFocus,
      children,
      ...props
    },
    ref,
  ) => {
    const [region, setRegion] = React.useState<HTMLElement | null>(null);
    useScrollAccess(region);
    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim">
          <StatusBarDim />
        </DialogPrimitive.Overlay>
        <DialogPrimitive.Content
          ref={ref}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-card bg-card p-6 text-foreground shadow-elevation-2",
            className,
          )}
          {...props}
          // The top bar stands before the content in the DOM: the focus on open skips its controls, as a sheet's does (SG-SHEET-07).
          onOpenAutoFocus={(event) => {
            onOpenAutoFocus?.(event);
            if (bar && !event.defaultPrevented) focusOnOpen(event, null);
          }}
        >
          <DialogTop title={title} closeLabel={closeLabel} bar={bar} />
          {description ? (
            <DialogPrimitive.Description className="text-sm text-muted-foreground">
              {description}
            </DialogPrimitive.Description>
          ) : null}
          <div
            ref={setRegion}
            data-scroll-region=""
            {...FLAT_GROUPS}
            className="-mx-4 -mb-4 -mt-2 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-4 pt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_[data-layer-body]>[data-scroll-region]]:-mt-2 [&_[data-layer-body]>[data-scroll-region]]:pt-2"
          >
            <LayerScope.Provider value>{children}</LayerScope.Provider>
          </div>
          {bar ? null : <DialogCorner closeLabel={closeLabel} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    );
  },
);
DialogContent.displayName = "DialogContent";

export { Dialog, DialogContent, DialogTrigger };
