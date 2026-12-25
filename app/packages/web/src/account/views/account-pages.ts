import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";

/**
 * The ids and the lazy pages that only "Konto" and the onboarding use (the public names are in `../index.ts`). They are a
 * module of their own: a module that the first load needs for one export is in the first load as a whole (DS-08, QG-U6).
 */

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

export const SettingsPage = lazyPage(() =>
  import("../settings-page/settings-page").then((m) => ({ default: m.SettingsPage })),
);

/** Parts of "Konto" only: they load with their section (DS-08, QG-U6). */
export const ProfilePage = lazyPage(() =>
  import("../profile-page/profile-page").then((m) => ({ default: m.ProfilePage })),
);

/** The question after the first plant (US-ONB-03): its code loads only when the first plant was saved (DS-08). */
export const KeeperStyleQuestion = lazyPage(() =>
  import("../settings-page/keeper-style/keeper-style").then((m) => ({
    default: m.KeeperStyleQuestion,
  })),
);
