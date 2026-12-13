import { useRef } from "react";
import { ANSWER_ACCEPT } from "@pflanzendex/core";
import { answerFriendRequest, type FriendsData } from "../../../api/friends-api";
import { FeedBlock } from "../../../feed/feed-block/feed-block";
import { FriendsBanner } from "../../../feed/friends-banner/friends-banner";
import { nameOf, RequestList } from "../../../parts/request-list/request-list";
import { hasSwitches } from "../../../parts/sharing-panel/sharing-panel";
import { entityKey, useWriteAction } from "../../../../shared/data";
import type { RequestUndo } from "../use-request-undo";
import { Layer } from "./layer/layer";
import { Outcome } from "./outcome/outcome";
import { SharingPreview } from "./sharing-preview/sharing-preview";
import { SharingWithPhotos } from "./sharing-with-photos/sharing-with-photos";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../social.de.json";

// `t` names the token in the write callbacks of this file.
const tx = texts(table);

/** The three layers with lists: requests, news and sharing (US-QS-20), each with the outcome of its own writes. The friends are the page itself (issue 2419). */
export function ListLayers(props: {
  api: string;
  token: () => Promise<string | undefined>;
  data: FriendsData;
  requestUndo: RequestUndo;
  onWritten: () => void;
}) {
  const { api, token, data, requestUndo } = props;
  const answer = useWriteAction(token, props.onWritten);
  // "Pflanzen teilen" of the empty preview leads to the first switch above it (P-09); a keeper without plants has none.
  const switches = useRef<HTMLDivElement>(null);
  const onShare = hasSwitches(data.specimens)
    ? () => switches.current?.querySelector<HTMLElement>('[role="switch"]')?.focus()
    : undefined;
  return (
    <>
      <Layer id="requests" title={tx("layers.requests")}>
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
                    name: nameOf(
                      data.requests.incoming.find((r) => r.id === id)?.otherName ?? null,
                    ),
                  })
                : tx("friends.declined"),
              entityKey("friend", id, `answer:${decision}`),
            )
          }
        />
      </Layer>
      <Layer id="news" title={tx("layers.news")} halfHeight>
        {/* One screen (issue 1157): the head is two short lines and the feed pages by the free height of the layer. */}
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <FriendsBanner api={api} token={token} compact />
          <FeedBlock
            api={api}
            token={token}
            friends={data.friends.map((f) => ({ id: f.id, name: f.name }))}
          />
        </div>
      </Layer>
      <Layer id="sharing" title={tx("layers.sharing")}>
        <div ref={switches}>
          <SharingWithPhotos data={data} api={api} token={token} onWritten={props.onWritten} />
        </div>
        <SharingPreview api={api} token={token} {...(onShare ? { onShare } : {})} />
      </Layer>
    </>
  );
}

/** The layer "Mehr erfahren" (`?sheet=help`): the full explanation of friends and sharing that the screen keeps to one line. */
export function HelpLayer() {
  return (
    <Layer id="help" title={tx("layers.help")}>
      <div className="flex flex-col gap-3">
        <p>{tx("help.code")}</p>
        <p>{tx("help.sharing", { fields: tx("shared.fields") })}</p>
        <p>{tx("help.withdraw")}</p>
      </div>
    </Layer>
  );
}
