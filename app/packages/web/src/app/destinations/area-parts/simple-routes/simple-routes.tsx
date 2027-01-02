import type { ReactElement, ReactNode } from "react";
import { Navigate, Route, useParams } from "react-router";
import { OperatorPage, OperatorSectionPage } from "@/account";
import { MergeEntriesPage, ReviewCasePage, ReviewPage } from "@/catalog";
import {
  FriendCollectionPage,
  FriendEquipmentPage,
  FriendRequestsPage,
  FriendsHelpPage,
  FriendsNewsListPage,
  FriendsPage,
  SharingPage,
  type ExchangeLock,
} from "@/social";
import {
  FRIENDS_PAGES,
  PATHS,
  TODAY_SECTION,
  TODAY_SECTIONS,
  friendsPageAddress,
  todayAddress,
  type FriendsPage as FriendsPageName,
  type View,
} from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { speciesParts } from "../../collection-area/hand-over-routes/species-parts/species-parts";
import { CalmGate } from "../lazy-areas";
import { exchangeRoutes } from "./exchange-routes/exchange-routes";
import table from "./simple-routes.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/** Shown on "Heute" when a role-bound address is opened without the role (P-10). */
const NO_ACCESS: Partial<Record<View, string>> = {
  review: ui("noAccess.review"),
  operator: ui("noAccess.operator"),
};

/**
 * The lists of "Heute" are pages of its stack (US-QS-18, DS-58): one route per list, all with the one element of "Heute", so the
 * overview keeps its state beside the page; the page of one treatment lies below its list (US-BEH-01). An unknown name below
 * `/today` is no route and gets the not-found view (F-0103).
 */
export function todaySectionRoutes(today: ReactElement) {
  const treatment = (
    <Route
      key="treatment"
      path={`${todayAddress(TODAY_SECTION.treatments)}/:treatmentId`}
      element={today}
    />
  );
  return [
    ...TODAY_SECTIONS.map((section) => (
      <Route key={section} path={todayAddress(section)} element={today} />
    )),
    treatment,
  ];
}

/**
 * The role-bound pages: they redirect without the role (P-10). The review list has its cases as pages below it (US-BES-10):
 * `/review/<id>`; only the operator may take an approval back there; `/review/merge-entries` merges two cultivar entries
 * (US-VAR-03). "Betreiber" has its figures, its introduction and its
 * deadlines as pages below it (US-ACC-05): `/operator/<section>`.
 */
export function simpleRoutes(api: string, token: Token, roles: Partial<Record<View, boolean>>) {
  const gated = (v: View, page: ReactElement) =>
    roles[v] === false ? (
      <Navigate to={PATHS.today} replace state={{ hint: NO_ACCESS[v] }} />
    ) : (
      page
    );
  return [
    <Route key="review" path={PATHS.review}>
      <Route index element={gated("review", <ReviewPage api={api} token={token} />)} />
      <Route
        path="merge-entries"
        element={gated("review", <MergeEntriesPage api={api} token={token} />)}
      />
      <Route
        path=":caseId"
        element={gated(
          "review",
          <ReviewCasePage
            api={api}
            token={token}
            operator={roles.operator === true}
            // The link of the trade-name sources, as on the species page (US-VAR-01): the app wires it (ADR 0003).
            sourceLink={speciesParts(api, token).sourceLink}
          />,
        )}
      />
    </Route>,
    <Route key="operator" path={PATHS.operator}>
      <Route index element={gated("operator", <OperatorPage api={api} token={token} />)} />
      <Route
        path=":section"
        element={gated("operator", <OperatorSectionPage api={api} token={token} />)}
      />
    </Route>,
  ];
}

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
  /** What a row says about a function that is not open yet, by function id: its purpose and the condition (US-ONB-05). */
  lockOf: (id: string) => ExchangeLock | undefined = () => undefined,
) {
  const swapLock = lockOf("swapping");
  const page = (id: string, open: ReactNode) => lockPage(id) ?? open;
  return [
    ...exchangeRoutes(api, token, page),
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
            {...(swapLock ? { swapLock } : {})}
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
