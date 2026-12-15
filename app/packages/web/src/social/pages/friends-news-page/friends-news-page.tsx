import { texts } from "@/shared/lib/text-rules/texts";
import { FeedBlock } from "../../feed/feed-block/feed-block";
import { FriendsSubPage, type Token } from "../friends-subpage/friends-subpage";
import table from "../../social.de.json";

const tx = texts(table);

/**
 * The page "Neu bei Freunden" below "Freunde" (US-SOZ-06, US-QS-32, Q-59, Q-60, HIG: a list is a pushed page): what friends
 * added as one list, the plants new since the last visit first. Leaving the page marks what it showed as read (`FeedBlock`).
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
        <FeedBlock
          api={api}
          token={token}
          friends={data.friends.map((f) => ({ id: f.id, name: f.name }))}
        />
      )}
    </FriendsSubPage>
  );
}
