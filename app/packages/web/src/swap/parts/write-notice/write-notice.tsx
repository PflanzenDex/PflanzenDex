import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { errorText } from "@/shared/lib/error-text";

/**
 * The outcome of a write on a page of the exchange: what happened, or the refusal by its code (P-10). A page whose result
 * shows as a new state in place passes no `message` (SG-FEED-02).
 */
export function WriteNotice(props: {
  message?: string | null;
  error: { code: string; dismiss?: (() => void) | undefined } | null;
}) {
  return (
    <>
      {props.message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {props.message}
        </p>
      )}
      {props.error && (
        <p role="alert" className="rounded-lg border border-destructive p-3 text-destructive">
          {errorText(props.error.code)}
          <RefusalClose error={props.error} />
        </p>
      )}
    </>
  );
}
