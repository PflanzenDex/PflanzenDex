// Public interface of the `account` module (ADR 0003): sign-in, session, account view.
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";

/**
 * The `?sheet=` ids of the two settings layers that are filled in (US-QS-17, US-QS-15); the other topics are pages. Defined
 * here, a light constant, so the Konto area reads them without loading the settings page (the page is a lazy part).
 * The form of the profile is no settings group: it is the layer of the page "Profil" (`PROFILE_LAYER`, issue 2014).
 */
export const SETTINGS_LAYER = {
  wishlist: "wishlist",
  light: "light",
} as const;
/** The `?sheet=` id of the form that "Bearbeiten" opens on the page "Profil" (US-ACC-02, issue 2014). */
export const PROFILE_LAYER = "profile";
export { PRIVACY_SWITCH_ADDRESS } from "./settings-page/privacy-switch-address";
// The rows of "Betreiber" while its page loads: the start frame draws the same body (issue 2230).
export { OperatorRouteBody } from "./operator/operator-page/operator-page.skeleton";
/** The pages of "Konto", "Betreiber" and the onboarding load in two steps: the list of their loaders, then the page. */
const pages = () => import("./views/account-pages");
export const SettingsPage = lazyPage(() => pages().then((m) => m.loadSettingsPage()));
export const ProfilePage = lazyPage(() => pages().then((m) => m.loadProfilePage()));
export const KeeperStyleQuestion = lazyPage(() => pages().then((m) => m.loadKeeperStyleQuestion()));
export const OperatorPage = lazyPage(() => pages().then((m) => m.loadOperatorPage()));
export const OperatorSectionPage = lazyPage(() => pages().then((m) => m.loadOperatorSectionPage()));
export { AppError, Loading, Welcome } from "./views/views";
export { apiUrl } from "./api/account-api";
export { keptSub, likelySignedIn } from "./api/sign-in-client";
export { useDemoOffered } from "./api/demo-api";
export type { Account, AccountProfile } from "./api/account-api";
export { useSession } from "./session/session";
export type { State } from "./session/session";
/** Needed only while the invitation code is asked for: forms and validation stay out of the entry chunk (#451). */
export const InvitationPage = lazyPage(() =>
  import("./invitation-page/invitation-page").then((m) => ({ default: m.InvitationPage })),
);
export { loadProfile } from "./api/account-api";
export { timeZoneValue } from "./settings-page/groups/group-values";
// The skeleton of the settings in the shape of their six rows, the section's skeleton of "Konto" (US-QS-14, issue 1697).
export { SettingsPageSkeleton } from "./settings-page/settings-page.skeleton";
