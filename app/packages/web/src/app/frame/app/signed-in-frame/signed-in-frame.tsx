import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import type { Species } from "@pflanzendex/core";
import { apiUrl, type State, type useSession } from "@/account";
import { AccountIdProvider, useFeature } from "@/shared/data";
import {
  ChunkErrorBoundary,
  RouteBoundary,
} from "@/shared/platform/routing/route-boundary/route-boundary";
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
import { StaleScope } from "@/shared/patterns/states/stale-line/stale-line";
import {
  installStoredAnswers,
  rememberAccount,
} from "@/shared/request/stored-answers/stored-answers";
import { usePlaceMemory } from "@/shared/platform/routing/place-memory/use-place-memory";
import { AppShell } from "@/app/frame/app-shell/app-shell";
import {
  navItems,
  viewAddress,
  NEW_PLANT_LAYER,
  PATHS,
  viewTitle,
  type LinkTarget,
} from "@/shared/patterns/navigation/navigation/navigation";
import { PathNotes } from "@/wishlist";
import { useWishHandOver } from "@/app/flows/add-plant/wish-to-specimen";
import { UnlocksProvider, isShownLocked, lockMark, useUnlocks } from "@/app/flows/unlock";
import { SignedInFeatures } from "@/app/flows/unlock/model/keeper-switches/keeper-switches";
import { StartPageSkeleton } from "../start-frame/start-frame";
import { FrameColumn } from "./frame-column/frame-column";
import { useLeaveGuard } from "./leave-guard/leave-guard";
import { StoredPages } from "./stored-pages/stored-pages";

/** The route table is its own chunk: the sign-in screens do not carry it (DS-08, US-QS-14). */
const AppRoutes = lazyPage(() => import("@/app/routes").then((m) => ({ default: m.AppRoutes })));

/** The number of the app icon (US-QS-29): its own chunk, mounted once for the signed-in shell; it draws nothing. */
const AppBadge = lazyPage(() =>
  import("./app-badge/app-badge").then((m) => ({ default: m.AppBadge })),
);

const api = apiUrl(import.meta.env as Record<string, string | undefined>);

type Session = ReturnType<typeof useSession>;
type SignedInAccount = Extract<State, { kind: "signedIn" }>["account"];

/** The active view comes from the address; going to a view is a navigation, so back and deep links work (US-QS-07). */
function useViews() {
  const navigate = useNavigate();
  const setView = (next: LinkTarget, options?: { replace: boolean }) =>
    void navigate(viewAddress(next), options);
  return { setView };
}

/**
 * The chosen species travels from the catalog or a bought wish to the sheet "Pflanze anlegen",
 * which shows the long form for it: the app wires the modules (US-BES-02, US-QS-32, SG-SHEET-09). From the open sheet the form
 * replaces its entry, so Back leaves the sheet in one step.
 */
function useSpeciesHandOver(setView: (v: LinkTarget, options?: { replace: boolean }) => void) {
  const [newSpecies, setNewSpecies] = useState<Species | null>(null);
  const { pathname, search } = useLocation();
  const onSheet = pathname === PATHS.collection && search.includes(`sheet=${NEW_PLANT_LAYER}`);
  const choose = (species: Species) => {
    setNewSpecies(species);
    setView("addPlant", { replace: onSheet });
  };
  const toTheCatalog = () => {
    setNewSpecies(null);
    setView("species");
  };
  const toAddPlant = () => {
    setNewSpecies(null);
    setView("addPlant");
  };
  return { newSpecies, setNewSpecies, choose, toTheCatalog, toAddPlant };
}

/** The unlock function behind "Freunde" in the core registry: its lock mark is the one the navigation shows (US-ONB-05). */
const FRIENDS_UNLOCK = "friends";

/** The shell with its navigation; a destination that is not open yet stays in place, marked with text (US-ONB-05). */
function SignedInShell({ account, children }: { account: SignedInAccount; children: ReactNode }) {
  const friends = useUnlocks().entries.find((e) => e.id === FRIENDS_UNLOCK);
  const social = useFeature("social");
  return (
    <AccountIdProvider account={account.id}>
      <AppShell
        titleOf={viewTitle}
        shortcutMode={account.keyboardShortcuts}
        items={navItems({
          reviewer: account.reviewer === true,
          operator: account.operator === true,
          social,
          locks: friends && isShownLocked(friends) ? { friends: lockMark(friends) } : {},
        })}
      >
        {children}
      </AppShell>
    </AccountIdProvider>
  );
}

/**
 * The pages show their last loaded data without a network (US-QS-30). Installed before the first query of a page exists,
 * and the account is kept with every change of the session, so it also is after a sign-out that failed.
 */
function useStoredPages(account: SignedInAccount, state: State) {
  const client = useQueryClient();
  useState(() => installStoredAnswers(client));
  useEffect(() => rememberAccount(account), [account, state]);
}

/**
 * The page of the address, under the day of its stored data (US-QS-30). While the route table loads, the page skeleton of
 * the start frame stays, so the start is one picture (issue 1876).
 */
function PageArea({ pathname, children }: { pathname: string; children: ReactNode }) {
  return (
    <StaleScope>
      <RouteBoundary resetKey={pathname} fallback={<StartPageSkeleton />}>
        <StoredPages resetKey={pathname}>{children}</StoredPages>
      </RouteBoundary>
    </StaleScope>
  );
}

type FrameProps = {
  session: Session;
  account: SignedInAccount;
  error?: string;
  everywhereError?: string;
  everywhereBusy?: boolean;
};

/**
 * The signed-in frame: the shell, its keyboard shortcuts, the unlocks and the page routes. Its code is its own chunk
 * (issue 1728): the sign-in page is the first paint for a signed-out visitor, and it does not carry any of this.
 */
export function SignedInFrame({
  session: s,
  account,
  error,
  everywhereError,
  everywhereBusy,
}: FrameProps) {
  useStoredPages(account, s.state);
  const { setView } = useViews();
  const { state: navState } = useLocation() as { state: { hint?: string } | null };
  const handOver = useSpeciesHandOver(setView);
  // The way from a bought wish to its specimen (US-WUN-05): wishlist, catalog and collection are wired here.
  const wishPath = useWishHandOver(api, s.token, handOver);
  const { pathname } = useLocation();
  // The place of this keeper for the next cold start (SG-SYS-02, US-QS-32).
  usePlaceMemory(account.id);
  // Signing out with entries that still wait asks first (US-QS-30).
  const guard = useLeaveGuard(s);
  return (
    <UnlocksProvider api={api} token={s.token}>
      <SignedInFeatures features={account.features}>
        {/* The icon is not essential: a failure of its chunk or its render shows nothing and is logged (P-10), it never ends the shell. */}
        <ChunkErrorBoundary resetKey="app-badge" errorView={() => null}>
          <Suspense fallback={null}>
            <AppBadge api={api} token={s.token} />
          </Suspense>
        </ChunkErrorBoundary>
        <SignedInShell account={account}>
          <FrameColumn
            api={api}
            token={s.token}
            hint={navState?.hint}
            notes={
              (wishPath.notes.wish || wishPath.notes.notice) && (
                <Suspense fallback={null}>
                  <PathNotes {...wishPath.notes} />
                </Suspense>
              )
            }
          >
            <PageArea pathname={pathname}>
              <AppRoutes
                api={api}
                session={guard.session}
                account={account}
                {...(error ? { error } : {})}
                {...(everywhereError ? { everywhereError } : {})}
                {...(everywhereBusy ? { everywhereBusy } : {})}
                onOpen={setView}
                handOver={wishPath.handOver}
              />
            </PageArea>
          </FrameColumn>
          {guard.dialog}
        </SignedInShell>
      </SignedInFeatures>
    </UnlocksProvider>
  );
}
