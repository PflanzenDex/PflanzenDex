import { useCallback, useMemo, useState } from "react";
import { Navigate, useLocation } from "react-router";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useInvalidate } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { AddFriendAction } from "./friend-layers/add-friend-layer/add-friend-layer.action";
import {
  loadFriendsPage,
  type CountScope,
  type FriendsPageData,
} from "./friends-page-data/friends-page-data";
import { FriendsPageSkeleton } from "@/shared/patterns/skeletons/friends-page-body/friends-page-body";
import { FriendsPageContent, type Options } from "./friends-page-content/friends-page-content";
import { FRIENDS_KEY, type Token } from "../friends-subpage/friends-subpage";
import { FRIENDS_PAGE, type ExchangeLock } from "./friends-rows/friends-rows";
import { useRequestUndo } from "./use-request-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { keptFriendCode } from "@/shared/platform/browser/friend-link";
import table from "../../social.de.json";

const tx = texts(table);

/** The former sheet addresses `?sheet=requests|news|sharing|help` lead to the pages that replaced them (US-QS-32, P-10). */
function legacyPage(search: string): string | undefined {
  const sheet = new URLSearchParams(search).get("sheet");
  return sheet !== null && sheet in FRIENDS_PAGE
    ? FRIENDS_PAGE[sheet as keyof typeof FRIENDS_PAGE]
    : undefined;
}

/** The reader of the page's data; a kept code from a link waits for the confirmation of the email address, and the page says what comes next (IL-7, P-09). */
function useFriendsLoad(api: string, scope: CountScope) {
  return useCallback(
    async (t: string) => {
      const r = await loadFriendsPage(api, t, scope);
      return !r.ok && r.error.code === "account.email_unconfirmed" && keptFriendCode() !== null
        ? { ...r, error: { ...r.error, text: tx("link.unconfirmed") } }
        : r;
    },
    [api, scope],
  );
}

/**
 * The page "Freunde" as one screen (US-QS-20, US-SOZ-01, US-SOZ-02, US-QS-15, issue 2419, F-0247): the one filled action "Freund
 * hinzufügen" as the "+" of the bar (SG-HEAD-05), two counted rows for the requests and the news, the section "Meine
 * Freunde · n" with the friends as one scrolling list, rows for the exchange and the matching offers, a row for what
 * friends see and the row of the help; every row is a grouped-list row that opens a page (SG-NAV-04, HIG). Without a friend
 * and without a request the page is the empty state and the one row "Was Freunde sehen" (F-0248). The adding opens as a layer
 * (`?sheet=add`). Everything arrives with the friends in one read, so no row moves when a count comes in (F-0247, SG-FEED-05).
 * Nothing here shows a friend's collection: private by default (P-05). A write reloads everything (P-10). Calm mode shows the
 * rows without counts.
 */
export function FriendsPage(props: {
  api: string;
  token: Token;
  calm?: boolean;
  /** What the rows of the locked exchange say (US-ONB-05); none: the exchange is open. */
  swapLock?: ExchangeLock;
}) {
  const { api, token } = props;
  const options: Options = { calm: props.calm ?? false, swapLock: props.swapLock };
  const reload = useInvalidate(FRIENDS_KEY);
  const requestUndo = useRequestUndo(api, token, reload);
  const legacy = legacyPage(useLocation().search);
  // The "+" of the bar needs a friend: without one the empty state carries the action (SG-STATE-01).
  const [hasFriends, setHasFriends] = useState(false);
  const actions = useMemo<PageActions | undefined>(
    () => (hasFriends ? [<AddFriendAction key="add" />] : undefined),
    [hasFriends],
  );
  // A flag, not the object: the lock is a new object on each render of the routes.
  const swapLocked = options.swapLock !== undefined;
  const scope = useMemo(
    () => ({ news: !options.calm, exchange: !options.calm && !swapLocked }),
    [options.calm, swapLocked],
  );
  const load = useFriendsLoad(api, scope);
  if (legacy !== undefined) return <Navigate to={legacy} replace />;
  return (
    <LayerHost className="min-h-0">
      <section aria-labelledby="friends-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Stack fill>
          {/* The title is the page's header: in the top bar below lg (US-QS-32, SG-HEAD-01). */}
          <PageHeader
            large
            headingId="friends-title"
            title={tx("friendsPage.title")}
            {...(actions ? { actions } : {})}
          />
          <LoadFrame
            queryKey={[...FRIENDS_KEY, "page", scope.news, scope.exchange]}
            token={token}
            load={load}
            loadingText={tx("page.loading")}
            loadingFallback={<FriendsPageSkeleton label={tx("page.loading")} />}
          >
            {(data: FriendsPageData) => (
              <FriendsPageContent
                data={data}
                api={api}
                token={token}
                onWritten={reload}
                onFriends={setHasFriends}
                options={options}
                requestUndo={requestUndo}
              />
            )}
          </LoadFrame>
        </Stack>
      </section>
    </LayerHost>
  );
}
