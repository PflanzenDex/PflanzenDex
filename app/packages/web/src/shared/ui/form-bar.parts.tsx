import * as React from "react";
import { Button } from "@/shared/ui/button";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { BUSY_LOOK, cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { keepFieldWhilePressed } from "./form.keep-focus";
import table from "./form-bar.de.json";

const t = texts(table);

export type FormBarProps = {
  /** The id of the form the confirming action submits (`form` attribute): the form may sit elsewhere in the DOM. */
  formId?: string;
  /** For a layer without a `<form>`: the press of the confirming action (a button, not a submit). */
  onConfirm?: () => void;
  /** The label of the confirming action: "Sichern" for a save, "Anlegen", "Weiter" where the form says so. */
  children: React.ReactNode;
  /** The action deletes (SG-BTN-03): the red filled look; without it the action is the one filled `default` button. */
  destructive?: boolean;
  /**
   * The accessible name of the confirming action: it keeps the full label while the visible word is one (SG-SHEET-10), so
   * it must contain the visible word ("Kennzeichen sichern" for "Sichern", WCAG 2.5.3). While the write runs the name is
   * the visible pending text.
   */
  confirmName?: string;
  /** Not usable now: the browser disables the button. */
  disabled?: boolean;
  /** Not usable now, but it keeps the focus (`aria-disabled`, PF-045): the form's own submit guard does the refusing. */
  inactive?: boolean;
  /** The write runs: the pending text shows, the button keeps the focus (`aria-disabled`) and cannot be pressed twice. */
  pending?: boolean;
  /** The text while `pending`; the German "Sichert …" by default. */
  pendingText?: string;
  /** `aria-busy` without holding the press (a button that stays `inactive` while its write runs). */
  busy?: boolean;
  /** The action writes at once and cannot wait for the network (US-QS-30). */
  needsNetwork?: boolean;
  /** The reason of `needsNetwork` in the form's words, where the keeper has a way out; the general one by default. */
  networkReason?: string | undefined;
  /**
   * The way out of a page form: the same as Back. Inside a sheet or dialog the container's close is used, so the
   * layer's guard still asks for typed input ("Eingabe verwerfen?"). Without either, no "Abbrechen" is drawn.
   */
  onCancel?: () => void;
  /** Extra classes of the bar drawn in place (a page form), e.g. to span the columns of a grid form. */
  className?: string;
  /**
   * The status line of the action ("Foto wird gespeichert …", US-WAC-06): it stands right under the pair, wherever the bar is
   * drawn: inside the bar of a sheet or a dialog, under the sticky bar at the top of a page form, under the row from `md`. Given
   * (also as `null`), the line is always in the DOM, so a status that appears is announced, and empty it takes no room; left
   * out, there is none.
   */
  status?: string | null;
};

/**
 * The bar row of a form drawn in place: "Abbrechen" at the leading edge, the confirming action at the trailing edge
 * (SG-SHEET-04). It wraps, so at 200 % text the action goes below "Abbrechen" instead of squeezing it. Both buttons keep a
 * 44 px hit area; the 8 px gap between them follows SG-TOUCH-01.
 */
export const ROW = "flex flex-wrap items-center justify-between gap-x-2 gap-y-1";

/** "Abbrechen": a plain button. `data-close` marks it as chrome, so a layer's focus rules never take it for its first control. */
export function CancelButton(props: { onPress: () => void }) {
  return (
    <Button
      type="button"
      variant="plain"
      size="sm"
      data-close
      data-form-bar
      onMouseDown={keepFieldWhilePressed}
      onClick={props.onPress}
    >
      {t("cancel")}
    </Button>
  );
}

/** The confirming action: the one filled button of the view; it submits the form it names, or calls `onConfirm`. */
export function ConfirmButton(props: FormBarProps) {
  const { children, pending = false } = props;
  const pendingText = props.pendingText ?? t("pending");
  // The press keeps the field focus (below); the click then gives it to the button, as a submit gets it (`focusSend`).
  const press = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.detail > 0) event.currentTarget.focus();
    props.onConfirm?.();
  };
  const confirm = {
    ...(props.formId !== undefined ? { type: "submit" as const, form: props.formId } : {}),
    ...(props.formId === undefined ? { type: "button" as const, onClick: press } : {}),
  };
  const inactive = props.inactive === true;
  return (
    <NetworkSlot visible={false} reason={props.needsNetwork ? props.networkReason : null}>
      <Button
        {...confirm}
        data-form-bar=""
        onMouseDown={keepFieldWhilePressed}
        variant={props.destructive ? "destructive" : "default"}
        disabled={props.disabled}
        blocked={pending}
        {...(props.confirmName !== undefined && !pending
          ? { "aria-label": props.confirmName }
          : {})}
        {...(inactive ? { "aria-disabled": true } : {})}
        {...(pending || props.busy ? { "aria-busy": true } : {})}
        {...(props.needsNetwork ? { needsNetwork: true } : {})}
        className={cn("ml-auto h-auto max-w-full whitespace-normal", BUSY_LOOK)}
      >
        {pending ? pendingText : children}
      </Button>
    </NetworkSlot>
  );
}

/** The two buttons of a bar drawn in place (a page form): "Abbrechen" first, the confirming action after it. */
export function Pair(props: FormBarProps & { cancel: (() => void) | undefined }) {
  return (
    <>
      {props.cancel ? <CancelButton onPress={props.cancel} /> : null}
      <ConfirmButton {...props} />
    </>
  );
}

/** The status line of an action: a polite live region that is there before its text, and takes no room while empty. */
export function Status(props: { text: string | null | undefined }) {
  if (props.text === undefined) return null;
  return (
    <p role="status" className="text-sm text-muted-foreground empty:hidden">
      {props.text}
    </p>
  );
}
