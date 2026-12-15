import type { ComponentType, ReactElement, ReactNode } from "react";
import { Navigate, Route, useParams } from "react-router";
import { OperatorPage } from "@/account";
import { ReviewPage } from "@/catalog";
import {
  FriendCollectionPage,
  FriendEquipmentPage,
  FriendRequestsPage,
  FriendsHelpPage,
  FriendsNewsListPage,
  FriendsPage,
  SharingPage,
} from "@/social";
import { ExchangePage, FriendOfferPage, MatchPage, OfferPage, RequestPage } from "@/swap";
import { DeckNoteHost } from "@/app/flows";
import type { DeckNoteHost as NoteHost } from "@/shared/patterns/elements/swipe-card/deck-note";
import {
  EXCHANGE_PATH,
  FRIENDS_PAGES,
  MATCH_PATH,
  PATHS,
  TODAY_SECTIONS,
  friendsPageAddress,
  todayAddress,
  type FriendsPage as FriendsPageName,
  type View,
} from "@/shared/patterns/navigation/navigation/navigation";
import {
  EXCHANGE_ENTRIES,
  exchangeEntryPattern,
  type ExchangeEntry,
} from "@/shared/patterns/navigation/navigation/paths";
import { CalmGate } from "../lazy-areas";

type Token = () => Promise<string | undefined>;

/** The views that need nothing but the API address and the token. */
const SIMPLE_VIEWS: Partial<Record<View, ComponentType<{ api: string; token: Token }>>> = {
  review: ReviewPage,
  operator: OperatorPage,
};

/** Shown on "Heute" when a role-bound address is opened without the role (P-10). */
const NO_ACCESS: Partial<Record<View, string>> = {
  review: "Die Prüfliste ist nur für Prüfende und den Betreiber sichtbar.",
  operator: "Der Betreiberbereich ist nur für den Betreiber sichtbar.",
};

/**
 * The lists of "Heute" are pages of its stack (US-QS-18, DS-58): one route per list, all with the one element of "Heute", so the
 * overview keeps its state beside the page. An unknown name below `/today` is no route and gets the not-found view (F-0103).
 */
export function todaySectionRoutes(today: ReactElement) {
  return TODAY_SECTIONS.map((section) => (
    <Route key={section} path={todayAddress(section)} element={today} />
  ));
}

/** One route per page that needs only the API address and the token; role-bound ones redirect without the role (P-10). */
export function simpleRoutes(api: string, token: Token, roles: Partial<Record<View, boolean>>) {
  return (
    Object.entries(SIMPLE_VIEWS) as [View, ComponentType<{ api: string; token: Token }>][]
  ).map(([v, Simple]) => (
    <Route
      key={v}
      path={PATHS[v]}
      element={
        roles[v] === false ? (
          <Navigate to={PATHS.today} replace state={{ hint: NO_ACCESS[v] }} />
        ) : (
          <Simple api={api} token={token} />
        )
      }
    />
  ));
}

/**
 * The gesture note of the first match deck (US-TAU-02, US-ONB-07): `swap` does not know the onboarding flows, so the app hands it
 * the host. The match deck asks only for its own occasion, `match_gestures`, so a dismissal on "Entdecken" does not hide it.
 */
const matchNoteHost =
  (api: string, token: Token): NoteHost =>
  (children) => (
    <DeckNoteHost api={api} token={token} occasion="match_gestures">
      {children}
    </DeckNoteHost>
  );

/** A friend's shared collection has its own address; the friendship id comes from it (US-SOZ-07). */
function FriendCollectionRoute(props: { api: string; token: Token }) {
  const { friendId } = useParams();
  return <FriendCollectionPage {...props} friendId={friendId ?? ""} />;
}

/** The devices of a friend have their own address below the friend's collection (US-EQU-12, US-QS-32). */
function FriendDevicesRoute(props: { api: string; token: Token }) {
  const { friendId } = useParams();
  return <FriendEquipmentPage {...props} friendId={friendId ?? ""} />;
}

/** One offer or request of the exchange has its own address; the id comes from it (US-QS-32, HIG). */
function ExchangeEntryRoute(props: { api: string; token: Token; entry: ExchangeEntry }) {
  const { entryId } = useParams();
  const page = { api: props.api, token: props.token };
  if (props.entry === "offers") return <OfferPage {...page} offerId={entryId ?? ""} />;
  if (props.entry === "friend-offers") return <FriendOfferPage {...page} offerId={entryId ?? ""} />;
  return <RequestPage {...page} swapId={entryId ?? ""} />;
}

/** The page below "Freunde" that an address names (US-QS-32): the requests, the news, what friends see and the help. */
function friendsPageOf(name: FriendsPageName, api: string, token: Token) {
  if (name === "requests") return <FriendRequestsPage api={api} token={token} />;
  if (name === "news") return <FriendsNewsListPage api={api} token={token} />;
  if (name === "sharing") return <SharingPage api={api} token={token} />;
  return <FriendsHelpPage />;
}

/**
 * "Freunde", the pages below it, the exchange and a friend's collection (US-QS-20, US-SOZ-07, US-SOZ-08); while their function is not open yet the address
 * shows its lock page instead (US-ONB-05, FR-ONB-02).
 */
export function socialRoutes(
  api: string,
  token: Token,
  lockPage: (id: string) => ReactNode | undefined,
  /** The text mark of a function that is not open yet ("Bald", "Noch gesperrt"), by function id (US-ONB-05). */
  lockMarkOf: (id: string) => string | undefined = () => undefined,
) {
  const swapMark = lockMarkOf("swapping");
  const page = (id: string, open: ReactNode) => lockPage(id) ?? open;
  return [
    <Route
      key="exchange"
      path={EXCHANGE_PATH}
      element={page("swapping", <ExchangePage api={api} token={token} />)}
    />,
    ...EXCHANGE_ENTRIES.map((entry) => (
      <Route
        key={`exchange-${entry}`}
        path={exchangeEntryPattern(entry)}
        element={page("swapping", <ExchangeEntryRoute api={api} token={token} entry={entry} />)}
      />
    )),
    <Route
      key="match"
      path={MATCH_PATH}
      element={page(
        "swapping",
        <CalmGate page={MatchPage} api={api} token={token} noteHost={matchNoteHost(api, token)} />,
      )}
    />,
    ...FRIENDS_PAGES.map((name) => (
      <Route
        key={`friends-${name}`}
        path={friendsPageAddress(name)}
        element={page("friends", friendsPageOf(name, api, token))}
      />
    )),
    <Route key="friends" path={PATHS.friends}>
      <Route
        index
        element={page(
          "friends",
          <CalmGate
            page={FriendsPage}
            api={api}
            token={token}
            {...(swapMark ? { swapMark } : {})}
          />,
        )}
      />
      <Route
        path=":friendId"
        element={page("friends", <FriendCollectionRoute api={api} token={token} />)}
      />
      <Route
        path=":friendId/devices"
        element={page("friends", <FriendDevicesRoute api={api} token={token} />)}
      />
    </Route>,
  ];
}
