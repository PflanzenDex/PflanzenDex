/**
 * The loaders of the pages that only "Konto", "Betreiber" and the onboarding open (the pages are declared in
 * `../index.ts`). `../index.ts` reaches this module with `import()` only: a list of the files of a page travels with the
 * module that asks for it, and here no first view pays for these lists (DS-08, QG-U6, issue 3392).
 */

export const loadSettingsPage = () =>
  import("../settings-page/settings-page").then((m) => ({ default: m.SettingsPage }));

export const loadProfilePage = () =>
  import("../profile-page/profile-page").then((m) => ({ default: m.ProfilePage }));

/** The question after the first plant (US-ONB-03): its code loads only when the first plant was saved (DS-08). */
export const loadKeeperStyleQuestion = () =>
  import("../settings-page/keeper-style/keeper-style").then((m) => ({
    default: m.KeeperStyleQuestion,
  }));

export const loadOperatorPage = () =>
  import("../operator/operator-page/operator-page").then((m) => ({ default: m.OperatorPage }));

/** The read views below "Betreiber" (`/operator/zahlen`, `/operator/einstieg`, `/operator/fristen`), pages of their own. */
export const loadOperatorSectionPage = () =>
  import("../operator/operator-section/operator-section").then((m) => ({
    default: m.OperatorSectionPage,
  }));
