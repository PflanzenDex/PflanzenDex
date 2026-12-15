import { ANSWER_ACCEPT } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey, useWriteAction } from "../../../shared/data";
import { answerFriendRequest, type FriendsData } from "../../api/friends-api";
import { nameOf, RequestList } from "../../parts/request-list/request-list";
import { Outcome } from "../friends-page/friend-layers/outcome/outcome";
import { useRequestUndo } from "../friends-page/use-request-undo";
import { FriendsSubPage, type Token } from "../friends-subpage/friends-subpage";
import table from "../../social.de.json";

const tx = texts(table);

function Requests(props: { api: string; token: Token; data: FriendsData; onWritten: () => void }) {
  const { api, token, data } = props;
  const answer = useWriteAction(token, props.onWritten);
  const requestUndo = useRequestUndo(api, token, props.onWritten);
  return (
    <>
      <Outcome message={answer.message} error={answer.error} />
      <RequestList
        requests={data.requests}
        held={requestUndo.undo.held}
        busy={answer.running || requestUndo.busy}
        onWithdraw={requestUndo.withdraw}
        onAnswer={(id, decision) =>
          void answer.run(
            (t, opts) => answerFriendRequest(api, t, { requestId: id, decision }, opts),
            decision === ANSWER_ACCEPT
              ? tx("friends.accepted", {
                  name: nameOf(data.requests.incoming.find((r) => r.id === id)?.otherName ?? null),
                })
              : tx("friends.declined"),
            entityKey("friend", id, `answer:${decision}`),
          )
        }
      />
    </>
  );
}

/**
 * The page "Anfragen" below "Freunde" (US-SOZ-02, US-QS-32, HIG: a list of people is a pushed page): the requests that wait for
 * my answer and those I sent, each with its next step; an answer or a withdraw reloads the page and the counts (P-10).
 */
export function FriendRequestsPage(props: { api: string; token: Token }) {
  return (
    <FriendsSubPage
      title={tx("layers.requests")}
      headingId="friend-requests-title"
      api={props.api}
      token={props.token}
    >
      {(data, reload) => (
        <Requests api={props.api} token={props.token} data={data} onWritten={reload} />
      )}
    </FriendsSubPage>
  );
}
