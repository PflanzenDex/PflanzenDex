// Public interface of the `account` module (ADR 0003): sign-in, session, account view.
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
import { accountAddress } from "@/shared/patterns/navigation/navigation/paths";
/**
 * The `?sheet=` ids of the settings layers, one per group (US-QS-17, US-QS-15). Defined here, a light public constant,
 * so the Konto area reads them without loading the settings page (the page is a lazy part). The form of the profile is no
 * settings group: it is the layer of the page "Profil" (`PROFILE_LAYER`, issue 2014).
 */
export const SETTINGS_LAYER = {
  notifications: "notifications",
  privacy: "privacy",
  style: "style",
  control: "control",
  wishlist: "wishlist",
  light: "light",
} as const;
/**
 * "Einstellungen" with the layer open that holds the switch "Alles privat": a link to that switch goes here, not to the page
 * (F-0373, issue 2960).
 */
export const PRIVACY_SWITCH_ADDRESS = `${accountAddress("settings")}?sheet=${SETTINGS_LAYER.privacy}`;
/** The `?sheet=` id of the form that "Bearbeiten" opens on the page "Profil" (US-ACC-02, issue 2014). */
export const PROFILE_LAYER = "profile";
export const SettingsPage = lazyPage(() =>
  import("./settings-page/settings-page").then((m) => ({ default: m.SettingsPage })),
);
// The rows of "Betreiber" while its page loads: the start frame draws the same body (issue 2230).
export { OperatorRouteBody } from "./operator/operator-page/operator-page.skeleton";
export const OperatorPage = lazyPage(() =>
  import("./operator/operator-page/operator-page").then((m) => ({ default: m.OperatorPage })),
);
/** The read views below "Betreiber" (`/operator/zahlen`, `/operator/einstieg`, `/operator/fristen`), pages of their own. */
export const OperatorSectionPage = lazyPage(() =>
  import("./operator/operator-section/operator-section").then((m) => ({
    default: m.OperatorSectionPage,
  })),
);
export { AppError, Loading, Welcome } from "./views/views";
/** Parts of "Konto" only: they load with their section (DS-08, QG-U6). */
export const ProfilePage = lazyPage(() =>
  import("./profile-page/profile-page").then((m) => ({ default: m.ProfilePage })),
);
export { apiUrl } from "./api/account-api";
export { likelySignedIn } from "./api/sign-in-client";
export { useDemoOffered } from "./api/demo-api";
export type { Account } from "./api/account-api";
/** The question after the first plant (US-ONB-03): its code loads only when the first plant was saved (DS-08). */
export const KeeperStyleQuestion = lazyPage(() =>
  import("./settings-page/keeper-style/keeper-style").then((m) => ({
    default: m.KeeperStyleQuestion,
  })),
);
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
