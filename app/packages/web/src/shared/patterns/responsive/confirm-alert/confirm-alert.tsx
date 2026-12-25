import * as React from "react";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./confirm-alert.de.json";

const t = texts(table);

/** The control that has the focus while the alert is not up, read in the render that opens it (before the dialog takes it). */
function useFocusBefore(open: boolean) {
  const before = React.useRef<HTMLElement | null>(null);
  const was = React.useRef(false);
  if (open && !was.current) before.current = document.activeElement as HTMLElement | null;
  was.current = open;
  return before;
}

/**
 * The cancel of the alert and the focus after it: the control that opened the alert, or `returnFocusTo` where that control has
 * gone (a menu item unmounts), when it is still there. Only a cancel moves the focus; a confirm leaves it to the caller.
 */
function useCancelFocus(props: {
  open: boolean;
  returnFocusTo?: (() => HTMLElement | null | undefined) | undefined;
  onCancel: () => void;
}) {
  const before = useFocusBefore(props.open);
  const cancelled = React.useRef(false);
  const cancel = () => {
    cancelled.current = true;
    props.onCancel();
  };
  const back = (event: Event) => {
    if (!cancelled.current) return;
    cancelled.current = false;
    const control = props.returnFocusTo?.() ?? before.current;
    if (!control?.isConnected) return;
    event.preventDefault();
    control.focus();
  };
  return { cancel, back };
}

/**
 * The alert before a step that is hard to take back or touches several things at once (US-QS-32, SG-SHEET-05, SG-BTN-03):
 * a title that is the question with its object ("Freundschaft mit Anna beenden?"), one line of what follows, and two verbs,
 * never "Ja" or "Nein". "Abbrechen" comes first and takes the focus, so Enter on open does no harm; Escape cancels. The
 * confirming verb names the step ("5 Pflanzen teilen"): filled for a step the keeper wants, red and plain for a step that
 * ends something (`destructive`). After a cancel the focus returns to the control that opened the alert, when it is still there.
 * A refusal of the step stands under the verbs as the shared error form (`Banner`, SG-STATE-03); the verb is the retry.
 */
export function ConfirmAlert(props: {
  open: boolean;
  title: string;
  /** What follows from the step, in one line. */
  text: React.ReactNode;
  /** The verb of the step, with its object where there is one. */
  confirmLabel: string;
  /** The step ends something (a friendship): the verb is red and plain, "Abbrechen" is the filled button. */
  destructive?: boolean;
  /** The step is running: the verb waits (`aria-disabled`, keeps the focus), so a second tap does not send it twice. */
  busy?: boolean;
  /** A refusal of the step stays beside the question (P-10); the alert does not close on it. */
  error?: React.ReactNode;
  /** The control that takes the focus back after a cancel, when it is not the one focused at the opening (a menu item unmounts). */
  returnFocusTo?: () => HTMLElement | null | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { cancel, back } = useCancelFocus(props);
  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next) cancel();
      }}
    >
      <DialogContent title={props.title} description={props.text} onCloseAutoFocus={back}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            size="touch"
            variant={props.destructive ? "default" : "tinted"}
            onClick={cancel}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            size="touch"
            variant={props.destructive ? "destructive-plain" : "default"}
            blocked={props.busy === true}
            onClick={props.onConfirm}
          >
            {props.confirmLabel}
          </Button>
        </div>
        {props.error ? <Banner variant="error">{props.error}</Banner> : null}
      </DialogContent>
    </Dialog>
  );
}
