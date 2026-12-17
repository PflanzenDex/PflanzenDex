import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { errorText } from "@/shared/lib/error-text";

/**
 * The refusal of a write, in the layer it happened in (P-10); a success is never boxed (F-0160). `lead` says what did work
 * before it was refused: the device that is saved while its wish could not be marked (US-EQU-08).
 */
export function LampOutcome(props: {
  error: { code: string; dismiss?: (() => void) | undefined } | null;
  lead?: string;
}) {
  return props.error ? (
    <p role="alert" className="rounded-lg border border-destructive p-3 text-destructive">
      {props.lead ? `${props.lead} ` : null}
      {errorText(props.error.code)}
      <RefusalClose error={props.error} />
    </p>
  ) : null;
}
