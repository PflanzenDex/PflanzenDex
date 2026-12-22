// Public interface of the `social` module (ADR 0003): the page "Freunde" (US-SOZ-01, US-SOZ-02). It loads with its route (DS-08).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const FriendsPage = lazyPage(() =>
  import("./pages/friends-page/friends-page").then((m) => ({ default: m.FriendsPage })),
);
// What the rows of the locked exchange say (US-ONB-05): the app passes it in; a type, so nothing loads with it.
export type { ExchangeLock } from "./pages/friends-page/friends-rows/friends-rows";
// The pages below "Freunde": the requests, the news, what friends see and the help (US-QS-32, HIG: a list is a pushed page).
export const FriendRequestsPage = lazyPage(() =>
  import("./pages/friend-requests-page/friend-requests-page").then((m) => ({
    default: m.FriendRequestsPage,
  })),
);
export const FriendsNewsListPage = lazyPage(() =>
  import("./pages/friends-news-page/friends-news-page").then((m) => ({
    default: m.FriendsNewsListPage,
  })),
);
export const SharingPage = lazyPage(() =>
  import("./pages/sharing-page/sharing-page").then((m) => ({ default: m.SharingPage })),
);
export const FriendsHelpPage = lazyPage(() =>
  import("./pages/friends-help-page/friends-help-page").then((m) => ({
    default: m.FriendsHelpPage,
  })),
);
export const FriendCollectionPage = lazyPage(() =>
  import("./pages/friend-collection/friend-collection").then((m) => ({
    default: m.FriendCollectionPage,
  })),
);
// The banner "Friends have N new plants" (US-SOZ-06) is shown on the start page; its chunk loads after the page, so the
// initial bundle stays small (DS-08). The start page renders it inside its own `Suspense` with no fallback.
export const FriendsBanner = lazyPage(() =>
  import("./feed/friends-banner/friends-banner").then((m) => ({ default: m.FriendsBanner })),
);
// The new plants of friends as a tile and a page on "Heute" (US-QS-18, issue 1156), in the same chunk as the banner.
export const FriendsNewsTile = lazyPage(() =>
  import("./feed/friends-news/friends-news").then((m) => ({ default: m.FriendsNewsTile })),
);
export const FriendsNewsPage = lazyPage(() =>
  import("./feed/friends-news/friends-news").then((m) => ({ default: m.FriendsNewsPage })),
);
// The devices of one friend as a pushed page below the friend's collection (US-EQU-12, US-QS-32).
export const FriendEquipmentPage = lazyPage(() =>
  import("./pages/friend-collection/friend-equipment/friend-equipment.page").then((m) => ({
    default: m.FriendEquipmentPage,
  })),
);
// The skeleton of a friend's collection (US-QS-14, issue 1727, issue 2243): the route's fallback in the app draws it under
// the heading. The body of "Freunde" is a shared pattern (`shared/patterns/skeletons`): the start frame draws it, and a
// barrel the start frame reaches would put every lazy page of this module into the first load (DS-08).
export { FriendCollectionSkeleton } from "./pages/friend-collection/friend-collection.skeleton";
// The one list of what a friend sees, in words (US-QS-32, F-0256): the offer form of the exchange tells it too. It loads on its
// own: a plain re-export of `sharedLine` would put the table of the field names into the first load (DS-08). Render it
// inside a `Suspense` with a fallback of one line.
export const SharedLineText = lazyPage(() =>
  import("./parts/shared-line-text/shared-line-text").then((m) => ({ default: m.SharedLineText })),
);
