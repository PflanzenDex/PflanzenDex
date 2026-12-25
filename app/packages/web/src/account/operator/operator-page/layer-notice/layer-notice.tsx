import { refusalText } from "@/shared/lib/error-text";
import { Banner } from "@/shared/patterns/states/banner/banner";
import type { Notice, Scope } from "../operator-actions";

/** The outcome of the last write, when it belongs to this layer. */
export function LayerNotice({ notice, scope }: { notice: Notice | null; scope: Scope }) {
  if (notice?.scope !== scope) return null;
  return (
    <>
      {notice.message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {notice.message}
        </p>
      )}
      {notice.error && (
        <Banner
          variant="error"
          {...(notice.error.dismiss ? { onDismiss: notice.error.dismiss } : {})}
        >
          {refusalText(notice.error)}
        </Banner>
      )}
    </>
  );
}
