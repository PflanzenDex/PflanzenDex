import { errorText } from "@/shared/lib/error-text";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { SIGN_IN, type ApiError } from "../../../../../shared/data";

/** What the last write did: a notice, or the German text of its refusal (P-10). */
export function Outcome(props: { message: string | null; error: ApiError | null }) {
  const { message, error } = props;
  return (
    <>
      {message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {message}
        </p>
      )}
      {error && (
        <Banner variant="error" {...(error.dismiss ? { onDismiss: error.dismiss } : {})}>
          {error.code === SIGN_IN.code ? SIGN_IN.text : errorText(error.code)}
        </Banner>
      )}
    </>
  );
}
