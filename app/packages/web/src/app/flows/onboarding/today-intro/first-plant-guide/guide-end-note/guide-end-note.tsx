import type { ApiError } from "@/shared/data";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./guide-end-note.de.json";

const t = texts(table);

/**
 * The end of the first-plant guide that the server did not store (US-ONB-01, issue 1803): the guide is left in this visit, and
 * the keeper sees why by the error code and can send the end again. An error banner above the tasks (P-09, P-10, SG-STATE-03).
 */
export function GuideEndNote(props: { error: ApiError; onRetry: () => void }) {
  return (
    <Banner
      variant="error"
      title={t("unsaved")}
      action={{ label: t("retry"), onClick: props.onRetry, needsNetwork: true }}
    >
      {refusalText(props.error)}
    </Banner>
  );
}
