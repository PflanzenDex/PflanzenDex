// Public interface of the module `privacy` (ADR 0003): download of all own data and deleting the account (US-ACC-04).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const PrivacySection = lazyPage(() =>
  import("./privacy-section/privacy-section").then((m) => ({ default: m.PrivacySection })),
);
/** The notice of a requested account deletion on every page (US-ACC-04, issue 2056): the signed-in frame mounts it once. */
export const DeletionNotice = lazyPage(() =>
  import("./deletion-notice/deletion-notice").then((m) => ({ default: m.DeletionNotice })),
);
/** The day of a requested deletion for the row "Daten und Datenschutz" in "Konto" (US-ACC-04, issue 2056). */
export { useDeletionDue } from "./deletion-card/use-deletion-due/use-deletion-due";
