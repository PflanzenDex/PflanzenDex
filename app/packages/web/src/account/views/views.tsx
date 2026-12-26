import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { DISPLAY_NAME } from "@/shared/patterns/navigation/nav-item";
import { texts } from "@/shared/lib/text-rules/texts";
import { useKeptFriendCode } from "@/shared/platform/browser/use-kept-friend-code";
import { AuthFrame } from "./auth-frame/auth-frame";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "./views.de.json";

const t = texts(table);

type Action = () => void;

const CARD = "w-full max-w-md min-w-0 rounded-2xl border border-border bg-card p-6";

/** "Demo ausprobieren" (US-ACC-07): the secondary action after registration; the page shows it only when the server offers it. */
function DemoAction(props: { onDemo: Action }) {
  return (
    <Button
      type="button"
      variant="tinted"
      size="touch"
      needsNetwork
      onClick={props.onDemo}
      className="text-base"
    >
      {t("welcome.demo")}
    </Button>
  );
}

/**
 * The welcome page in the frame of the sign-in pages (US-QS-14): the wordmark, one line of text, the filled sign-in
 * button and the tinted registration button, in that order, as on the sign-in service. Below them, only while this tab
 * knows of a live session at the sign-in service (`canSwitch`), the text action "Konto wechseln" (US-ACC-01, US-QS-32):
 * it ends that session, so another person can sign in.
 */
export function Welcome(props: {
  onRegister: Action;
  onSignIn: Action;
  onSwitchAccount: Action;
  /** "Demo ausprobieren" (US-ACC-07): offered only where the server offers the demo account; without it no button shows. */
  onDemo?: Action | undefined;
  /** The tab knows of a live session at the sign-in service; without it the switch is not offered (US-QS-32). */
  canSwitch?: boolean | undefined;
  hint?: string | undefined;
  /**
   * The error of a failed press on this page (US-ACC-01): "Anmelden", "Konto anlegen" or "Konto wechseln". It says what
   * to do, and the buttons stay for another try.
   */
  error?: string | undefined;
}) {
  // The code of an invitation link survives the sign-in: the page says so (US-SOZ-01 IL-7).
  const linkKept = useKeptFriendCode() !== null;
  return (
    <AuthFrame>
      <section aria-labelledby="title">
        <Stack>
          <h1 id="title" className="text-xl leading-tight font-semibold">
            {DISPLAY_NAME}
          </h1>
          <p className="text-muted-foreground">{t("welcome.tagline")}</p>
          {props.hint && (
            <p role="status" className="rounded-lg border border-border p-3">
              {props.hint}
            </p>
          )}
          {linkKept && (
            <p role="status" className="rounded-lg border border-border p-3">
              {t("welcome.friendLink")}
            </p>
          )}
          {props.error && <Banner variant="error">{props.error}</Banner>}
          <Stack>
            <Button type="button" size="touch" onClick={props.onSignIn} className="text-base">
              {t("welcome.signIn")}
            </Button>
            <Button
              type="button"
              variant="tinted"
              size="touch"
              onClick={props.onRegister}
              className="text-base"
            >
              {t("welcome.register")}
            </Button>
            {props.onDemo && <DemoAction onDemo={props.onDemo} />}
            {props.canSwitch && (
              <Button
                type="button"
                variant="link"
                size="touch"
                onClick={props.onSwitchAccount}
                className="text-base"
              >
                {t("welcome.switchAccount")}
              </Button>
            )}
          </Stack>
        </Stack>
      </section>
    </AuthFrame>
  );
}

/** Placeholder with the layout of the signed-in card while the session is checked (DS-52, DS-53). */
export function Loading() {
  return (
    <SkeletonGroup label={t("loading.label")} className={CARD}>
      <Stack>
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-12 w-full" />
      </Stack>
    </SkeletonGroup>
  );
}

/**
 * A failed load says what happened. "Erneut versuchen" asks again; with `reloadPage` (the sign-in library did not load,
 * US-ACC-01) the button reloads the page, because a retry in the same page load cannot load the library.
 */
export function AppError(props: {
  text: string;
  onReload: Action;
  reloadPage?: boolean | undefined;
}) {
  return (
    <EmptyState
      variant="error"
      title={props.text}
      action={
        props.reloadPage
          ? { label: t("error.reloadPage"), onClick: () => window.location.reload() }
          : { label: t("error.retry"), onClick: props.onReload }
      }
      className="w-full max-w-md"
    />
  );
}
