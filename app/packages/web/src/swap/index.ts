// Public interface of the `swap` module (ADR 0012): the exchange page and the match deck. It loads with its route (DS-08).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const ExchangePage = lazyPage(() =>
  import("./pages/exchange/exchange").then((m) => ({ default: m.ExchangePage })),
);
export const MatchPage = lazyPage(() =>
  import("./pages/match/match").then((m) => ({ default: m.MatchPage })),
);
export const MatchHelpPage = lazyPage(() =>
  import("./pages/match-help/match-help").then((m) => ({ default: m.MatchHelpPage })),
);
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
