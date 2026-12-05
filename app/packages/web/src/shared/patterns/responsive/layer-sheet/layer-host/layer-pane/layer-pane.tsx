import * as React from "react";
import { createPortal } from "react-dom";
import { Button } from "@/shared/ui/button";
import {
  leadingTextField,
  opensOnTitle,
} from "@/shared/patterns/responsive/responsive-modal/responsive-modal.focus";
import { LayerScope } from "@/shared/ui/layer-scope";
import { useScrollAccess } from "@/shared/ui/dialog.scroll-access";
import { FormBarHostContext, useBarHost, useFormBarHost } from "@/shared/ui/form-bar.host";
import { TITLE_LOOK, TopBar } from "@/shared/ui/top-bar";
import { keptOpener } from "../../use-layer";

/**
 * The primary action of a layer is the trailing item of its top bar (US-QS-32, DS-62, SG-SHEET-04): the container's bar has
 * a place for it at the trailing edge, outside the scroll region, so it never scrolls away and nothing sits below the content.
 * Without a container the action stays in place at the end of the layer. It does not register as a form's bar does (the close
 * control stays with it, as for "Fertig" of a filter). A form inside the layer that draws its own bar has the one confirming
 * action of the bar: the primary action then gives way, so the trailing place never holds two filled buttons (DS-62).
 */
function PrimaryAction(props: { children: React.ReactNode }) {
  const host = useFormBarHost();
  if (host?.active) return null;
  if (host?.slots) return createPortal(props.children, host.slots.trailing);
  return host ? null : <div className="flex flex-col gap-2">{props.children}</div>;
}

/** The body of a layer, shared by the pane and by the sheet or dialog around it (US-QS-15). */
export function LayerBody({
  children,
  primaryAction,
  topAction,
}: {
  children: React.ReactNode;
  primaryAction?: React.ReactNode;
  topAction?: React.ReactNode;
}) {
  const [region, setRegion] = React.useState<HTMLElement | null>(null);
  useScrollAccess(region);
  return (
    <div data-layer-body="" className="flex min-h-0 flex-1 flex-col gap-4">
      {/* The quick actions of a layer stay under its title, above the scroll region, so the filled one never scrolls away (US-QS-15). The sheet counts them with its header for the heights, except a line of feedback in them (`data-sheet-feedback`, issue 2734). */}
      {topAction ? (
        <div data-sheet-pinned="" className="flex flex-col gap-2">
          {topAction}
        </div>
      ) : null}
      {/* The content of the layer is the scroll region of the sheet, the dialog and the pane: the top bar with the title and the primary action stays (US-QS-15, US-QS-32). */}
      {/* A word wider than the layer breaks at a syllable with a hyphen, as in the rows of a list (DS-63): a long name of a plant no longer widens the layer at 200 % text. */}
      {/* The margin and the padding are the 1 rem that the sheet, the dialog and the pane keep around the content: the region reaches to their edge, so the focus ring of a control at its edge is not clipped and a content that is a little too wide spills into the padding, as it did before the region scrolled. */}
      <div
        ref={setRegion}
        data-scroll-region=""
        className="-m-4 min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 [overflow-wrap:anywhere] hyphens-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <LayerScope.Provider value>{children}</LayerScope.Provider>
      </div>
      {primaryAction ? <PrimaryAction>{primaryAction}</PrimaryAction> : null}
    </div>
  );
}

type LayerPaneProps = {
  /** The value of `?sheet=`. */
  id: string;
  title: string;
  primaryAction?: React.ReactNode | undefined;
  topAction?: React.ReactNode | undefined;
  closeLabel?: string;
  onClose: () => void;
  /** Whether the pane mounts on Back (a POP); read once, when it mounts. */
  returning: boolean;
  /** The layer edits stored values: the heading takes the focus, also before a text field (SG-SHEET-07). */
  editsStored?: boolean;
  children: React.ReactNode;
};

/**
 * The pane of an open layer from 1024 px. Its heading takes the focus when the pane mounts, unless the layer starts with
 * a text field, which keeps it as in the sheet and dialog (`focusModalTitle`, issue 1104); Escape closes it. A pane that
 * mounts on Back takes the focus on the control it was opened from, if that control is in it (issue 1363).
 */
export function LayerPane({
  id,
  title,
  primaryAction,
  topAction,
  closeLabel = "Schließen",
  onClose,
  returning,
  editsStored = false,
  children,
}: LayerPaneProps) {
  const heading = React.useRef<HTMLHeadingElement>(null);
  const pane = React.useRef<HTMLElement>(null);
  // The actions of a form in the pane stand in its top bar; "Abbrechen" closes through the guard (US-QS-32).
  const { host: barHost, bar } = useBarHost(onClose);
  const onBack = React.useRef(returning);
  const onEdit = React.useRef(editsStored);
  React.useEffect(() => {
    // The pane's own close button comes first, so the text field is looked for in the layer's body.
    const body = pane.current?.querySelector<HTMLElement>("[data-layer-body]") ?? null;
    const back = onBack.current ? keptOpener(pane.current) : null;
    (
      back ??
      (opensOnTitle(onEdit.current) ? null : leadingTextField(body)) ??
      heading.current
    )?.focus();
  }, []);
  return (
    <aside
      ref={pane}
      data-layer-pane=""
      aria-labelledby={`layer-${id}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      // The pane takes the height that is left in its column (`min-h-0` and `shrink`: a column that a frame of a given height
      // stretches holds it), so a pane that starts below a title never pushes the frame past the window; the cap of the window
      // height only bounds a pane in a frame whose height is not given (US-QS-15, DS-61).
      className="flex max-h-[calc(100dvh-3rem)] min-h-0 w-96 max-w-full shrink flex-col gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      {/* One scope for the whole pane, as the sheet and the dialog give it: the title row and the primary action are in it too (SG-LIST-01). */}
      <LayerScope.Provider value>
        {/* The top bar of the pane: the close control, the title and the confirming action of a form or the primary action of the layer (US-QS-32, SG-SHEET-04). */}
        <TopBar
          bar={bar}
          title={
            <h2 id={`layer-${id}`} ref={heading} tabIndex={-1} className={TITLE_LOOK}>
              {title}
            </h2>
          }
          exit={
            <Button type="button" variant="ghost" size="sm" data-close onClick={onClose}>
              {closeLabel}
            </Button>
          }
        />
        <FormBarHostContext.Provider value={barHost}>
          <LayerBody primaryAction={primaryAction} topAction={topAction}>
            {children}
          </LayerBody>
        </FormBarHostContext.Provider>
      </LayerScope.Provider>
    </aside>
  );
}
