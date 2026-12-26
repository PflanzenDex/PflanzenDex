import { Banner } from "@/shared/patterns/states/banner/banner";
import { setMarkFailure, useMarkFailure } from "../mark-failure";

/**
 * The alert for a mark of the news that failed (US-SOZ-06, SG-FEED-01, US-QS-32, P-10): in the content of every place that
 * shows the news, above its rows, until a later mark works or the keeper closes it. Nothing when no mark failed.
 */
export function MarkFailureNotice() {
  const failure = useMarkFailure();
  if (failure === null) return null;
  return (
    <Banner variant="error" onDismiss={() => setMarkFailure(null)}>
      {failure}
    </Banner>
  );
}
