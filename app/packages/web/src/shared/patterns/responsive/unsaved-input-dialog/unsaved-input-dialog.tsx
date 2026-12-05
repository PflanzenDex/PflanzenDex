import * as React from "react";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./unsaved-input-dialog.de.json";

const t = texts(table);

/**
 * The control that has the focus while the question is not up: read in the render that opens it, before the dialog takes the
 * focus (and before a sheet under it has moved it, which Radix would then take for the place to return to).
 */
function useFocusBefore(open: boolean) {
  const before = React.useRef<HTMLElement | null>(null);
  const was = React.useRef(false);
  if (open && !was.current) before.current = document.activeElement as HTMLElement | null;
  was.current = open;
  return before;
}

/** The title of the sheet or dialog that stays when the question closes: where the focus goes when its control is gone. */
function titleOfOpenLayer(): HTMLElement | null {
  const layers = document.querySelectorAll<HTMLElement>("[role='dialog'][data-state='open']");
  return layers.item(layers.length - 1)?.querySelector<HTMLElement>("h2") ?? null;
}

/**
 * "Eingabe verwerfen?" (US-QS-32, SG-FORM-06, SG-SHEET-05): a close or Back with typed input that is not saved asks first.
 * "Weiter bearbeiten" (and Escape) keeps the form and its input, and it is the default; "Eingabe verwerfen" leaves them. One
 * dialog, two verbs, never "Ja" or "Nein". Used by the plant forms (US-QS-15) and by the layers (`LayerSheet`). After
 * "Weiter bearbeiten" or Escape the focus goes back into the form: to the control that had it, else to the title of the layer
 * (WCAG 2.4.3); after "Eingabe verwerfen" the layer leaves and takes the focus its own way.
 */
export function UnsavedInputDialog(props: {
  open: boolean;
  onKeep: () => void;
  onDiscard: () => void;
  /** Where the focus goes when the dialog closes; without it the focus returns into the form after a keep. */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const before = useFocusBefore(props.open);
  const kept = React.useRef(false);
  const keep = () => {
    kept.current = true;
    props.onKeep();
  };
  const back = (event: Event) => {
    if (props.onCloseAutoFocus) return props.onCloseAutoFocus(event);
    if (!kept.current) return;
    kept.current = false;
    event.preventDefault();
    const control = before.current;
    (control?.isConnected && control.closest("[role='dialog']")
      ? control
      : titleOfOpenLayer()
    )?.focus();
  };
  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next) keep();
      }}
    >
      <DialogContent title={t("title")} description={t("text")} onCloseAutoFocus={back}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="touch" onClick={keep}>
            {t("keep")}
          </Button>
          <Button type="button" size="touch" variant="destructive-plain" onClick={props.onDiscard}>
            {t("discard")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
