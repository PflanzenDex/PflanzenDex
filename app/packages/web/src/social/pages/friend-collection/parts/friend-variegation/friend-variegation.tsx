import { useCallback } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { RetryFailedLoad } from "@/shared/patterns/states/request-state/failed-value/failed-value";
import { useRequest } from "../../../../../shared/data";
import { loadFriendShared } from "../../../../api/friends-api";
import { VariegationHistory } from "../../../../parts/variegation-history/variegation-history";
import table from "../../../../social.de.json";

const tx = texts(table);

/**
 * The variegation history of the plants this friend shares (US-VAR-07, US-SOZ-04, owner decision 2026-12-31), below the
 * species cards: type and date only. It has its own request: the cards stay when it fails, and the failure says so with a
 * retry (P-10). Without an event there is nothing to show.
 */
export function FriendVariegation(props: {
  api: string;
  token: () => Promise<string | undefined>;
  friendId: string;
}) {
  const { api, friendId } = props;
  const load = useCallback((t: string) => loadFriendShared(api, t, friendId), [api, friendId]);
  const shared = useRequest({
    // Below the key of the page: what reloads the collection reads this again.
    queryKey: ["social", "friend-collection", friendId, "shared"],
    token: props.token,
    load,
  });
  return (
    <>
      {shared.status === "error" && (
        <Banner variant="error">
          <ControlRow as="span">
            {tx("variegation.loadFailed")}
            <RetryFailedLoad name={tx("variegation.history")} onRetry={shared.retry} />
          </ControlRow>
        </Banner>
      )}
      <VariegationHistory plants={shared.value?.specimens ?? []} level={2} />
    </>
  );
}
