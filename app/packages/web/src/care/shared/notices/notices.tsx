import { useEffect, useRef } from "react";
import { refusalText } from "@/shared/lib/error-text";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Banner, type BannerAction } from "@/shared/patterns/states/banner/banner";
import type { ApiError } from "../../../shared/data";

/** What a successful action says happened (P-09). */
export function StatusNote(props: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-lg border border-border p-3">
      {props.children}
    </p>
  );
}

/**
 * A refusal of an action: stays visible with the text of its code and takes the focus (P-10). The one error tone of the app
 * (SG-COLOR-04, SG-STATE-03): red border and error mark. A key conflict names what is saved (US-QS-03) and has its one
 * control, "Hinweis schließen", which frees the key of the action: the error of `useWriteAction` carries it (`error.dismiss`),
 * `onDismiss` takes another. Where the saved result can take the keeper's change, `action` is "Änderung sichern"
 * (`useKeepChange`) and `note` names what is not saved yet, in a line of its own (US-QS-03).
 */
export function RefusalAlert(props: {
  error: ApiError;
  onDismiss?: () => void;
  action?: BannerAction | undefined;
  note?: string | null | undefined;
}) {
  const { error, action, note } = props;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), [error]);
  const dismiss = props.onDismiss ?? error.dismiss;
  return (
    <Banner
      variant="error"
      tabIndex={-1}
      ref={ref}
      {...(action ? { action } : {})}
      {...(dismiss ? { onDismiss: dismiss } : {})}
    >
      {note ? (
        <Stack dense>
          <p>{refusalText(error)}</p>
          <p>{note}</p>
        </Stack>
      ) : (
        refusalText(error)
      )}
    </Banner>
  );
}

/** Marks a row that needs attention (overdue, due today): text first, the border and tint only underline it (a full border: a thick left edge follows the pill's round corner, #608). */
export const ATTENTION_CLASSES = "border border-warning-border bg-warning text-warning-foreground";

/** Card of one list entry. */
export const CARD_CLASSES = "min-w-0 rounded-lg border border-border p-3 [overflow-wrap:anywhere]";

/** A warning line (deviation, missing location). */
export const WARNING_CLASSES =
  "rounded-lg border border-warning-border bg-warning p-3 text-warning-foreground";
