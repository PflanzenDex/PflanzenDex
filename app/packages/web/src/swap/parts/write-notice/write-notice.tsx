import { Banner } from "@/shared/patterns/states/banner/banner";
import { errorText } from "@/shared/lib/error-text";
import { nameInText, type NamedSpecies } from "@/shared/species-name/species-name";

/**
 * The outcome of a write on a page of the exchange: what happened, or the refusal by its code (P-10). A page whose result
 * shows as a new state in place passes no `message` (SG-FEED-02).
 */
export function WriteNotice(props: {
  message?: string | null;
  /** The species the message names, so its scientific name is set in italics (SG-TYPE-06). */
  species?: NamedSpecies | undefined;
  error: { code: string; dismiss?: (() => void) | undefined } | null;
}) {
  return (
    <>
      {props.message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {nameInText(props.message, props.species)}
        </p>
      )}
      {props.error && (
        <Banner
          variant="error"
          {...(props.error.dismiss ? { onDismiss: props.error.dismiss } : {})}
        >
          {errorText(props.error.code)}
        </Banner>
      )}
    </>
  );
}
