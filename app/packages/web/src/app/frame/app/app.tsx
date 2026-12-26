import { Suspense, useEffect } from "react";
import {
  AppError,
  Loading,
  Welcome,
  apiUrl,
  useSession,
  InvitationPage,
  keptSub,
  likelySignedIn,
  useDemoOffered,
  type State,
} from "../../../account";
import { useClearOnSignOut } from "../../../shared/data";
import {
  ChunkErrorBoundary,
  RouteBoundary,
} from "@/shared/platform/routing/route-boundary/route-boundary";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
import { pageTitle } from "@/shared/patterns/navigation/nav-item";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./app.de.json";
import { useAccountMotion } from "@/shared/platform/device/motion/motion-setting";
import { StartFrame } from "./start-frame/start-frame";

/** The route table is its own chunk: the sign-in screens do not carry it (DS-08, US-QS-14). */
const loadRoutes = () => import("../../routes").then((m) => ({ default: m.AppRoutes }));

/** The code of "Heute", the landing page; `App` asks for it early, the route still loads it on its own (DS-08). */
const loadToday = () => import("@/app/destinations/today-area/today-area");

/**
 * The signed-in frame (the shell, its shortcuts, the unlocks and the routes) is its own chunk (issue 1728): the sign-in
 * page is the first paint of a signed-out visitor and must not wait for the shell's modules to download.
 */
const SignedInFrame = lazyPage(() =>
  import("./signed-in-frame/signed-in-frame").then((m) => ({ default: m.SignedInFrame })),
);

/** What waits on the device, named where a start failed (US-QS-30): its own chunk, which the worker holds for a start without network. */
const WaitingNotice = lazyPage(() =>
  import("@/shared/platform/outbox/waiting-notice/waiting-notice").then((m) => ({
    default: m.WaitingNotice,
  })),
);

const api = apiUrl(import.meta.env as Record<string, string | undefined>);

type Session = ReturnType<typeof useSession>;
type SignedOut = Extract<State, { kind: "signedOut" }>;

const ui = texts(table);

/** The page title before there is an account to work with (US-QS-09, WCAG 2.4.2); signed in, the shell sets it per view. */
const ENTRY_TITLES: Record<Exclude<State["kind"], "signedIn">, string | undefined> = {
  loading: undefined,
  error: ui("error"),
  signedOut: ui("signedOut"),
  invitationNeeded: ui("invitationNeeded"),
};

function useEntryTitle(kind: State["kind"]) {
  useEffect(() => {
    if (kind !== "signedIn") document.title = pageTitle(ENTRY_TITLES[kind]);
  }, [kind]);
}

/** Motion (US-QS-33): the account choice once known, the device alone without an account; while loading the copy stays. */
function motionOf(z: State) {
  if (z.kind === "signedIn") return z.account.motion ?? "system";
  return z.kind === "loading" ? undefined : "device";
}

/** A failed load of the account, with what still waits on this device above it (US-QS-30, P-10). */
function LoadError(props: { text: string; reloadPage?: boolean | undefined; session: Session }) {
  return (
    <div className="w-full max-w-md">
      <Stack state>
        <ChunkErrorBoundary resetKey="waiting-notice" errorView={() => null}>
          <Suspense fallback={null}>
            <WaitingNotice />
          </Suspense>
        </ChunkErrorBoundary>
        <AppError
          text={props.text}
          reloadPage={props.reloadPage}
          onReload={() => void props.session.reload()}
        />
      </Stack>
    </div>
  );
}

/** What shows before there is an account to work with: loading, an error, the invitation code (the welcome page has its own frame). */
function EntryStates({ state: z, session: s }: { state: State; session: Session }) {
  return (
    <>
      {z.kind === "loading" && <Loading />}
      {z.kind === "error" && <LoadError text={z.text} reloadPage={z.reloadPage} session={s} />}
      {z.kind === "invitationNeeded" && (
        <RouteBoundary resetKey="invitation">
          <InvitationPage
            api={api}
            token={s.token}
            onRegistered={() => void s.reload()}
            onSignOut={s.signOut}
            {...(z.error ? { error: z.error } : {})}
          />
        </RouteBoundary>
      )}
    </>
  );
}

/** The welcome page with the session's actions: sign in, register, switch the account (US-ACC-01, US-QS-32). */
function SignedOutWelcome({ session: s, state: z }: { session: Session; state: SignedOut }) {
  // "Demo ausprobieren" shows only where the server offers the demo account (US-ACC-07).
  const demo = useDemoOffered();
  return (
    <Welcome
      onRegister={s.register}
      onSignIn={s.signIn}
      onSwitchAccount={s.switchAccount}
      onDemo={demo ? s.demoSignIn : undefined}
      canSwitch={z.canSwitch}
      hint={z.hint}
      error={z.error}
    />
  );
}

export function App() {
  const s = useSession();
  const z = s.state;
  // A sign-in kept on this device fetches the frame and the route table while the account loads, so the page opens without
  // a wait; a failure shows at the routes, with "Erneut versuchen" (P-10). A signed-out visitor fetches neither: their
  // downloads would compete with the sign-in check on the first screen (issue 1728, NFR-12). Only the storage is read: a
  // token asked for here would renew an expired sign-in while the return of another one is processed (US-QS-30).
  useEffect(() => {
    if (keptSub() === undefined) return;
    void SignedInFrame.load().catch(() => undefined);
    void loadRoutes().catch(() => undefined);
  }, []);
  // Heute is the landing page: once the account is known its code is fetched in parallel with the routes (NFR-12).
  const signedIn = z.kind === "signedIn";
  useEffect(() => {
    if (signedIn) void loadToday().catch(() => undefined);
  }, [signedIn]);
  useClearOnSignOut(signedIn);
  useEntryTitle(z.kind);
  useAccountMotion(motionOf(z));
  // The welcome page is the sign-in frame of its own (US-QS-14); loading, errors and the invitation keep the padded main.
  if (z.kind === "signedOut") return <SignedOutWelcome session={s} state={z} />;
  // A keeper who was signed in on this device sees the signed-in frame with the page skeleton from the first paint, through
  // the session check and the shell's code, without an empty frame (SG-STATE-02, issue 1876); the card stays for sign-in.
  if (z.kind === "loading" && likelySignedIn()) return <StartFrame />;
  // A keeper who was signed in on this device sees a failed account load inside both bars, where the page would be (F-0059, Q03).
  if (z.kind === "error" && !z.reloadPage && likelySignedIn())
    return <StartFrame body={<LoadError text={z.text} session={s} />} />;
  if (z.kind !== "signedIn")
    return (
      <main className="flex min-h-dvh flex-col items-center px-4 py-6 md:pt-20">
        <EntryStates state={z} session={s} />
      </main>
    );
  return (
    <RouteBoundary resetKey="signed-in" fallback={<StartFrame />}>
      <SignedInFrame
        session={s}
        account={z.account}
        {...(z.error ? { error: z.error } : {})}
        {...(z.everywhereBusy ? { everywhereBusy: true } : {})}
        {...(z.everywhereError ? { everywhereError: z.everywhereError } : {})}
      />
    </RouteBoundary>
  );
}
