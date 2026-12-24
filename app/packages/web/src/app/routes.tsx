import { Suspense } from "react";
import { Route, Routes, useLocation } from "react-router";
import { useFeature } from "../shared/data";
import { FriendsNewsPage, FriendsNewsTile } from "../social";
import {
  handOverRoutes,
  SPECIES_LOOKUP,
  type HandOver,
} from "@/app/destinations/collection-area/hand-over-routes/hand-over-routes";
import { useSession, type State } from "../account";
import { ImportPage, PotLabelPage, PrintLabelsPage, labelFormatProps } from "@/collection";
import { MilestonesPage } from "@/pokedex";
import { AchievementNewsBanner } from "@/app/destinations/area-parts/lazy-news-banner/lazy-news-banner";
import { anniversaryTile } from "@/app/destinations/area-parts/lazy-anniversaries/lazy-anniversaries";
import { LockedPage, LockedRows, LockedTile } from "./flows/unlock/locked-rows";
import { FunctionOverview, TodayIntro, UnlockPage } from "./flows";
// The lock states come from the unlock module itself: the flows barrel does not re-export them, so the entry skips them (NFR-12).
import {
  LockNotices,
  useFunctionLocked,
  useLockPages,
  useWithheldTasks,
} from "./flows/unlock/lock-pages/lock-pages";
import { RouteBoundary } from "@/shared/platform/routing/route-boundary/route-boundary";
import { useRouteFallback } from "./destinations/area-parts/simple-routes/route-fallback/route-fallback";
import { HomeRedirect } from "./destinations/area-parts/simple-routes/route-fallback/home-redirect/home-redirect";
import { NotFoundView } from "./destinations/area-parts/simple-routes/not-found-view/not-found-view";
import {
  AccountArea,
  NoticeSlot,
  TodayArea,
  WhatsNewHint,
  useDestinationPreload,
} from "@/app/destinations/area-parts/lazy-areas";
import type { DrawTile, TodayTile } from "@/app/destinations/today-area/today-area";
import {
  simpleRoutes,
  socialRoutes,
  todaySectionRoutes,
} from "@/app/destinations/area-parts/simple-routes/simple-routes";
import { legacyRoutes } from "@/app/legacy-routes/legacy-routes";
import {
  IMPORT_PATH,
  LABELS_PATH,
  MILESTONES_PATH,
  PATHS,
  type LinkTarget,
  type View,
} from "../shared/patterns/navigation/navigation/navigation";
import { destinationHeading } from "../shared/patterns/navigation/nav-item";
type Token = () => Promise<string | undefined>;
type SignedIn = Extract<State, { kind: "signedIn" }>["account"];
/**
 * The sub-pages of the Sammlung that a keeper switch turns off (US-BES-17, US-BES-18): each page sends its address to the
 * collection while its switch is off (P-12), or shows the lock page of the function when it is locked.
 */
function collectionSubRoutes(api: string, token: Token, locks: ReturnType<typeof useLockPages>) {
  return (
    <>
      <Route
        path={LABELS_PATH}
        element={
          locks.page("pot_labels") ?? (
            <PrintLabelsPage api={api} token={token} {...labelFormatProps()} />
          )
        }
      />
      <Route path={MILESTONES_PATH} element={<MilestonesPage api={api} token={token} />} />
      <Route
        path={IMPORT_PATH}
        element={locks.page("csv_import") ?? <ImportPage api={api} token={token} />}
      />
    </>
  );
}

/**
 * "Heute" with the introduction around its sections (US-QS-16): the app wires the shell into the area, and while
 * "social" is on the new plants of friends, and the locked functions, as tiles with their pages (issue 1156).
 */
function TodayRoute(props: { api: string; token: Token; onOpen: (v: LinkTarget) => void }) {
  // While Freunde is locked its news stay out: the address `/today/news` then shows the lock line of Freunde (US-QS-32, F-0103).
  const friendsLocked = useFunctionLocked("friends");
  const social = useFeature("social") && !friendsLocked;
  // A task that leads into a function the page calls locked stays out of the list (US-QS-32, F-0099).
  const withheld = useWithheldTasks();
  const { api, token } = props;
  const tiles: TodayTile[] = [
    anniversaryTile({ api, token }),
    ...(social
      ? [
          {
            id: "news" as const,
            tile: (draw: DrawTile) => <FriendsNewsTile api={api} token={token} tile={draw} />,
            page: <FriendsNewsPage api={api} token={token} />,
          },
        ]
      : []),
    { id: "locked", tile: (draw: DrawTile) => <LockedTile tile={draw} />, page: <LockedPage /> },
  ];
  return (
    <TodayArea
      api={props.api}
      token={props.token}
      onOpen={props.onOpen}
      tiles={tiles}
      withheld={withheld}
      notice={<NoticeSlot />}
      lead={
        <Suspense fallback={null}>
          <WhatsNewHint api={api} token={token} />
        </Suspense>
      }
      intro={(sections, fallback) => (
        <TodayIntro
          lookup={SPECIES_LOOKUP}
          api={props.api}
          token={props.token}
          onOpen={props.onOpen}
          fallback={fallback}
        >
          {sections}
        </TodayIntro>
      )}
    />
  );
}

/** What the account may open: the role-bound views and, while "social" is on, "Freunde" (US-DEV-06, US-ONB-09). */
const rolesOf = (account: SignedIn, friends: boolean): Partial<Record<View, boolean>> => ({
  review: account.reviewer === true,
  operator: account.operator === true,
  friends,
});

/** "Freunde" and the exchange have routes only while "social" is on for the account (US-DEV-06); otherwise the address leads to "Heute" without a hint. */
export function AppRoutes(props: {
  api: string;
  session: ReturnType<typeof useSession>;
  account: SignedIn;
  error?: string;
  /** "Auf allen Geräten abmelden" runs (US-ACC-01): its control shows busy. */
  everywhereBusy?: boolean;
  /** Its failure, with the retry that repeats it (US-QS-32). */
  everywhereError?: string;
  onOpen: (v: LinkTarget) => void;
  onOpenProfile: (id: string) => void;
  handOver: HandOver;
}) {
  const { api, session: s, account, handOver: h } = props;
  // The pages of the destinations load while the shell is idle, so their first visit renders without a fallback (issue 1645).
  useDestinationPreload();
  // "Freunde" follows the operator's switch of the account and the keeper's switch (US-ONB-09, via the features).
  const keeperSocial = useFeature("social");
  const roles = rolesOf(account, account.features?.social !== false && keeperSocial);
  const achievements = useFeature("achievement_views");
  const { pathname, search } = useLocation();
  const locks = useLockPages(api, s.token);
  const fallback = useRouteFallback(pathname, search);
  const today = <TodayRoute api={api} token={s.token} onOpen={props.onOpen} />;
  return (
    <RouteBoundary resetKey={pathname} heading={destinationHeading(pathname)} fallback={fallback}>
      {achievements ? <AchievementNewsBanner api={api} token={s.token} /> : null}
      <LockNotices>
        <Routes>
          <Route
            path={`${PATHS.account}/*`}
            element={
              <AccountArea
                api={api}
                token={s.token}
                account={account}
                onSignOut={s.signOut}
                onEverywhereSignOut={() => void s.everywhereSignOut()}
                overview={<FunctionOverview api={api} token={s.token} />}
                locks={(ids) => <LockedRows only={ids} />}
                {...(props.error ? { error: props.error } : {})}
                {...(props.everywhereBusy ? { everywhereBusy: true } : {})}
                {...(props.everywhereError ? { everywhereError: props.everywhereError } : {})}
              />
            }
          />
          {/* "Heute" is the home screen: the root address, old bookmarks and the brand lead there (US-QS-16). */}
          <Route path="/" element={<HomeRedirect accountId={account.id} />} />
          <Route path="/unlock/:id" element={<UnlockPage api={api} token={s.token} />} />
          {/* A scanned pot label opens its plant (US-BES-17); the id is opaque and the page asks the server as the keeper. */}
          <Route path="/label/:id" element={<PotLabelPage api={api} token={s.token} />} />
          {collectionSubRoutes(api, s.token, locks)}
          {roles.friends !== false && socialRoutes(api, s.token, locks.page, locks.lock)}
          <Route path={PATHS.today} element={today} />
          {todaySectionRoutes(today)}
          {legacyRoutes()}
          {simpleRoutes(api, s.token, roles)}
          {handOverRoutes(api, s.token, { ...h, account: account.id }, props.onOpenProfile)}
          <Route path="*" element={<NotFoundView />} />
        </Routes>
      </LockNotices>
    </RouteBoundary>
  );
}
