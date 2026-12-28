import type { useWriteAction } from "@/shared/data";
import { errorText } from "@/shared/lib/error-text";
import { Banner } from "@/shared/patterns/states/banner/banner";

/** What the last write of the label page said: its success line, or its refusal as a note to close (P-10). */
export function WriteNotes({ write }: { write: ReturnType<typeof useWriteAction> }) {
  return (
    <>
      {write.message ? (
        <p role="status" className="text-sm">
          {write.message}
        </p>
      ) : null}
      {write.error ? (
        <Banner variant="error" onDismiss={write.error.dismiss}>
          {errorText(write.error.code)}
        </Banner>
      ) : null}
    </>
  );
}
