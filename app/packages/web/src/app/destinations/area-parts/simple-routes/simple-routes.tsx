import type { ComponentType, ReactElement, ReactNode } from "react";
import { Navigate, Route, useParams } from "react-router";
import { OperatorPage } from "@/account";
import { ReviewCasePage, ReviewPage } from "@/catalog";
import { FriendCollectionPage, FriendsPage } from "@/social";
import { ExchangePage, MatchPage } from "@/swap";
import { DeckNoteHost } from "@/app/flows";
import type { DeckNoteHost as NoteHost } from "@/shared/patterns/elements/swipe-card/deck-note";
import {
  EXCHANGE_PATH,
  MATCH_PATH,
  PATHS,
  TODAY_SECTIONS,
  todayAddress,
  type View,
} from "@/shared/patterns/navigation/navigation/navigation";
import { CalmGate } from "../lazy-areas";

type Token = () => Promise<string | undefined>;

/** The views that need nothing but the API address and the token. */
const SIMPLE_VIEWS: Partial<Record<View, ComponentType<{ api: string; token: Token }>>> = {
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

/**
 * One route per page that needs only the API address and the token; role-bound ones redirect without the role (P-10). The review
 * list has its cases as pages below it (US-BES-10): `/review/<id>`; only the operator may take an approval back there.
 */
export function simpleRoutes(api: string, token: Token, roles: Partial<Record<View, boolean>>) {
  const gated = (v: View, page: ReactElement) =>
    roles[v] === false ? (
      <Navigate to={PATHS.today} replace state={{ hint: NO_ACCESS[v] }} />
    ) : (
      page
    );
  const simple = (
    Object.entries(SIMPLE_VIEWS) as [View, ComponentType<{ api: string; token: Token }>][]
  ).map(([v, Simple]) => (
    <Route key={v} path={PATHS[v]} element={gated(v, <Simple api={api} token={token} />)} />
  ));
  return [
    <Route key="review" path={PATHS.review}>
      <Route index element={gated("review", <ReviewPage api={api} token={token} />)} />
      <Route
        path=":caseId"
        element={gated(
          "review",
          <ReviewCasePage api={api} token={token} operator={roles.operator === true} />,
        )}
      />
    </Route>,
    ...simple,
  ];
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

/**
 * "Freunde", the exchange and a friend's collection (US-QS-20, US-SOZ-07, US-SOZ-08); while their function is not open yet the address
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
    <Route
      key="match"
      path={MATCH_PATH}
      element={page(
        "swapping",
        <CalmGate page={MatchPage} api={api} token={token} noteHost={matchNoteHost(api, token)} />,
      )}
    />,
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
    </Route>,
  ];
}
