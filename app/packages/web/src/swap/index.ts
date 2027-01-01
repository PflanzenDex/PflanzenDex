// Public interface of the `swap` module (ADR 0012): the exchange page and the match deck. It loads with its route (DS-08).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const ExchangePage = lazyPage(() =>
  import("./pages/exchange/exchange").then((m) => ({ default: m.ExchangePage })),
);
export const MatchPage = lazyPage(() =>
  import("./pages/match/match").then((m) => ({ default: m.MatchPage })),
);
// Static text, no data: part of the routes, so it stands at once and needs no loading shape (US-QS-14, issue 1697).
export { MatchHelpPage } from "./pages/match-help/match-help";
// A page of one entry and a match card while their code is on its way: the route's fallback (US-QS-14, issue 1697).
export { EntryWaiting } from "./pages/entry-page/entry-page.waiting";
export { MatchCardWaiting } from "./pages/match/match-card-page/match-card-page.waiting";
// One page for each offer or request of the exchange (US-QS-32, HIG: a list row opens a pushed page).
export const OfferPage = lazyPage(() =>
  import("./pages/offer-page/offer-page").then((m) => ({ default: m.OfferPage })),
);
export const FriendOfferPage = lazyPage(() =>
  import("./pages/friend-offer-page/friend-offer-page").then((m) => ({
    default: m.FriendOfferPage,
  })),
);
export const RequestPage = lazyPage(() =>
  import("./pages/request-page/request-page").then((m) => ({ default: m.RequestPage })),
);
// The route fallbacks of the exchange and the match deck (US-QS-14, issue 1727): the heading and the page's skeleton.
export { ExchangeRouteSkeleton } from "./pages/exchange/exchange.skeleton";
export { MatchRouteSkeleton } from "./pages/match/match.skeleton";
