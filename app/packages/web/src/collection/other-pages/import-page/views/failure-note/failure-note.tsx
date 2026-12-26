// A request that failed (US-BES-18, P-10): what the server refused, by its code, and the retry. What the page showed stays.
// A key conflict of the confirmation also offers "Hinweis schließen", which frees the held key (US-QS-03). The retry needs
// a connection (the confirmation writes at once), so offline it is inactive (US-QS-30).
import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../import-page.de.json";

const ui = texts(table);

export function FailureNote(props: { error: ApiError; onRetry: () => void }) {
  return (
    <Banner
      variant="error"
      action={{ label: ui("retry"), onClick: props.onRetry, needsNetwork: true }}
      onDismiss={props.error.dismiss}
    >
      <TextPair>
        <p className="m-0">{refusalText(props.error)}</p>
        <p className="m-0 text-muted-foreground">{ui("failureHint")}</p>
      </TextPair>
    </Banner>
  );
}
