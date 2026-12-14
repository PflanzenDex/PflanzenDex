import { texts } from "@/shared/lib/text-rules/texts";
import { FeedBlock } from "../../feed/feed-block/feed-block";
import { FriendsBanner } from "../../feed/friends-banner/friends-banner";
import { FriendsSubPage, type Token } from "../friends-subpage/friends-subpage";
import table from "../../social.de.json";

const tx = texts(table);

/**
 * The page "Neu bei Freunden" below "Freunde" (US-SOZ-06, US-QS-32, HIG: a list is a pushed page): what friends added since the
 * last visit, with the feed under it. Leaving the page marks what it showed as read (`FriendsBanner`).
 */
export function FriendsNewsListPage(props: { api: string; token: Token }) {
  const { api, token } = props;
  return (
    <FriendsSubPage
      title={tx("layers.news")}
      headingId="friends-news-title"
      api={api}
      token={token}
    >
      {(data) => (
        <div className="flex min-w-0 flex-col gap-3">
          <FriendsBanner api={api} token={token} compact />
          <FeedBlock
            api={api}
            token={token}
            friends={data.friends.map((f) => ({ id: f.id, name: f.name }))}
          />
        </div>
      )}
    </FriendsSubPage>
  );
}
