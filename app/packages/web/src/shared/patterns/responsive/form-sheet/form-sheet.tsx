import * as React from "react";
import { ResponsiveModal } from "@/shared/patterns/responsive/responsive-modal/responsive-modal";
import { focusLayerStart } from "@/shared/patterns/responsive/layer-sheet/layer-sheet.leave";

export type FormSheetProps = {
  /** The task, e.g. "Messen": the title of the sheet and its accessible name; the object's name is the first line of the content (SG-HEAD-01). */
  title: string;
  /**
   * The close the person asks for (Abbrechen, Escape, a swipe down, a tap on the scrim): the owner of the form's address
   * closes it, or asks "Eingabe verwerfen?" first while input is unsaved (SG-FORM-06).
   */
  onClose: () => void;
  /** The question "Eingabe verwerfen?" is up: a sheet that a swipe had moved snaps back to its place at each one. */
  asking?: boolean | undefined;
  /** The form edits stored values: on a touch device it opens on its title, with no keyboard (SG-SHEET-07). */
  editsStored?: boolean | undefined;
  /**
   * The sheet leaves while another layer is open above the form, and the form keeps its state (SG-SHEET-03): one dialog is open
   * at a time (SG-SHEET-01). When it shows again the focus goes back to the control that opened that layer.
   */
  hidden?: boolean | undefined;
  children: React.ReactNode;
};

/** How often a question has come up: each one is a close that the form refused (`ResponsiveModal` `closeRefusals`). */
function useRefusals(asking: boolean): number {
  const [count, setCount] = React.useState(0);
  const was = React.useRef(false);
  React.useEffect(() => {
    if (asking && !was.current) setCount((n) => n + 1);
    was.current = asking;
  }, [asking]);
  return count;
}

/**
 * The form of a task on an object as a modal sheet at full height (US-QS-32, SG-SHEET-02, SG-SHEET-09): "Messen" and the other
 * forms of a plant. A bottom sheet below `md` and a dialog from `md`, both with the actions of the form in their top bar
 * ("Abbrechen" leading, the confirming action trailing, SG-SHEET-04): the form draws a `FormBar`. The sheet is open while it is
 * on the page; the form's own address (`?form=<kind>&plant=<id>`) opens and closes it, and Back and a reload act as they did for
 * the page.
 */
export function FormSheet(props: FormSheetProps) {
  const refusals = useRefusals(props.asking === true);
  // A sheet that shows again after the layer above it closed gives the focus back to the control that opened that layer.
  const wasHidden = React.useRef(false);
  React.useEffect(() => {
    if (props.hidden === true) wasHidden.current = true;
  }, [props.hidden]);
  return (
    <ResponsiveModal
      title={props.title}
      open={props.hidden !== true}
      onOpenChange={(next) => {
        if (!next) props.onClose();
      }}
      onOpenAutoFocus={(event) => {
        const returning = wasHidden.current;
        wasHidden.current = false;
        focusLayerStart(event, returning, props.editsStored === true);
      }}
      closeRefusals={refusals}
      fullHeight
    >
      {props.children}
    </ResponsiveModal>
  );
}
