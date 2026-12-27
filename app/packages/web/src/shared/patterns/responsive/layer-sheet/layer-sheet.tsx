import * as React from "react";
import { useLocation, useNavigationType } from "react-router";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import sheetTable from "@/shared/ui/sheet.de.json";
import { ResponsiveModal } from "@/shared/patterns/responsive/responsive-modal/responsive-modal";
import { UnsavedQuestion } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-question/unsaved-question";
import { layerOpenerId, useLayer } from "./use-layer";
import { LayerGuardContext } from "./use-layer.unsaved";
import { layerTakenOver } from "./use-layer.history";
import { useLayerGuard, type LayerGuard } from "./layer-sheet.guard";
import {
  focusLayerStart,
  useFocusOnLeave,
  useLayerFrame,
  useLeavingBody,
} from "./layer-sheet.leave";
import { useWaitingPage } from "./use-layer.leave-for";
import { LayerBody } from "./layer-host/layer-pane/layer-pane";

const ui = texts(sheetTable);

export { useExitValue, useLayer } from "./use-layer";
export { useLayerLeave, useUnsavedInput } from "./use-layer.unsaved";
export { LayerHost } from "./layer-host/layer-host";

/** A button that opens the layer `id` (US-QS-15); tinted by default, because a layer owns the one filled action. */
export function LayerOpener({
  id,
  children,
  className,
  size,
}: {
  id: string;
  children: React.ReactNode;
  className?: string;
  /** `sm` gives the control radius instead of the pill, e.g. for a tile (issue 1092). */
  size?: "sm";
}) {
  const { openLayer, open } = useLayer(id);
  return (
    <Button
      id={layerOpenerId(id)}
      type="button"
      variant="tinted"
      {...(size ? { size } : {})}
      className={className}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
    >
      {children}
    </Button>
  );
}

/** Provides the guard to the forms of a layer; the question sits beside the layer, not inside its sheet or dialog. */
export function LayerGuarded(props: { guard: LayerGuard; children: React.ReactNode }) {
  const { guard } = props;
  return (
    <LayerGuardContext.Provider value={guard.value}>
      {props.children}
      {guard.asking ? <UnsavedQuestion onKeep={guard.keep} onDiscard={guard.discard} /> : null}
    </LayerGuardContext.Provider>
  );
}

export type LayerSheetProps = {
  /** The value of `?sheet=`. */
  id: string;
  /** The layer heading and its accessible name. */
  title: string;
  /**
   * The one filled primary action of the layer (US-QS-15); everything else is a tinted or plain button, a row or a tile. It is
   * the trailing item of the layer's top bar, never below the content (US-QS-32, DS-62, SG-SHEET-04).
   */
  primaryAction?: React.ReactNode;
  /**
   * Actions that stay under the title, above the content, which scrolls under them (US-QS-15, owner decision 2026-11-22,
   * issue 2424: the quick actions of a plant). The one filled action among them is the layer's primary action; the sheet
   * counts them with its header for the heights.
   */
  topAction?: React.ReactNode;
  /** Accessible name of the close button (German). */
  closeLabel?: string;
  /**
   * The layer is half high at least below 768 px, also while its content is short (US-QS-15, owner decision 2026-11-22, issue 2424): for
   * a layer with a list of unknown length, such as the news, so it does not grow from a small sheet while the list loads. Its
   * height follows the content up to 3/4 of the window (SG-SHEET-02, issue 3074). A dialog is not affected.
   */
  halfHeight?: boolean;
  /**
   * The layer opens at full height below 768 px and keeps both heights (US-QS-32, SG-SHEET-02): "Messen" and the forms of a
   * plant (creating and editing a plant). A dialog is not affected.
   */
  fullHeight?: boolean;
  /**
   * The layer edits stored values (US-QS-32, SG-SHEET-07): it opens with the focus on its title, also when a text field comes
   * first, so the keyboard stays shut and no stored text is selected. Leave it off for a form that takes something new.
   */
  editsStored?: boolean;
  children: React.ReactNode;
};

/**
 * Layer above an overview (US-QS-15, DS-58, DS-59): open while the address holds `?sheet=<id>`, so Back closes it and a
 * reload or copied link reopens it. Below 768 px a bottom sheet, from 768 px a centred form sheet over the dimmed page, and
 * from 1024 px the same sheet over the dimmed split view: the side pane of its `LayerHost` holds pushed pages only, never a
 * task (US-QS-32, SG-SHEET-01, SG-SHEET-02). Focus moves to the layer and returns to the opener; Escape closes; scrolling
 * stays inside the layer. What stays in place around the content is outside its scroll region: the quick actions above it
 * (`topAction`) and the primary action in the top bar (US-QS-32, DS-62).
 */
export function LayerSheet({
  id,
  title,
  primaryAction,
  topAction,
  closeLabel = ui("sheet.close"),
  editsStored = false,
  children,
  ...heights
}: LayerSheetProps) {
  const { open, replaced, closeLayer } = useLayer(id);
  // A close the person asks for goes through the guard: typed input that is not saved asks first (US-QS-32).
  const guard = useLayerGuard(id, open, closeLayer);
  // A layer that a second Back passed with unsaved input stays on screen, with its body, until its question is answered
  // (issue 2145): the address alone would close it in this render.
  const shown = open || guard.held;
  useLayerFrame(id);
  // A layer that mounts on Back (a POP) is one that was left for a layer above it: its opener may be back (issue 1363).
  const returning = useNavigationType() === "POP";
  const { showBody, onExited } = useLeavingBody(shown, replaced);
  useFocusOnLeave(shown, layerTakenOver(useLocation().search));
  useWaitingPage(id, shown);
  const actions = { primaryAction, topAction };

  return (
    <LayerGuarded guard={guard}>
      <ResponsiveModal
        title={title}
        closeLabel={closeLabel}
        open={shown}
        onOpenChange={(next) => {
          if (!next) guard.requestClose();
        }}
        onOpenAutoFocus={(event) => focusLayerStart(event, returning, editsStored)}
        onExited={onExited}
        closeRefusals={guard.refusals}
        // The offline note stands in the layer's own scroll region, below the quick actions (`LayerBody`, issue 1866).
        offlineNote={false}
        {...heights}
      >
        {/* The modal keeps its children mounted when closed; a closed layer must not load data or hold a list (US-QS-22),
            so the body renders only while the layer is open or still leaving (US-QS-15, F7). */}
        {showBody ? <LayerBody {...actions}>{children}</LayerBody> : null}
      </ResponsiveModal>
    </LayerGuarded>
  );
}
