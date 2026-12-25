// Public interface of the `account` module (ADR 0003): sign-in, session, account view.
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
/** Ids and lazy pages that only "Konto" uses: their own module, so the first load keeps none of them (DS-08). */
export {
  KeeperStyleQuestion,
  PROFILE_LAYER,
  ProfilePage,
  SETTINGS_LAYER,
  SettingsPage,
} from "./views/account-pages";
export { PRIVACY_SWITCH_ADDRESS } from "./settings-page/privacy-switch-address";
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
