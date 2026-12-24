// Public interface of the `light` module (ADR 0003): page for light zones and locations.
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const LightPage = lazyPage(() =>
  import("./light-page/light-page").then((m) => ({ default: m.LightPage })),
);
// "Lichtbedarf und Einstufung", a page of its own (US-LIC-06, SG-NAV-04).
export const LightReferencePage = lazyPage(() =>
  import("./views/light-reference-page/light-reference-page").then((m) => ({
    default: m.LightReferencePage,
  })),
);
export { loadZones } from "./shared/light-api/light-api";
// The next step of an unknown light need, shared by every view that derives a zone (US-LIC-01, P-09).
export {
  LightNeedAction,
  useLightNeedLanding,
} from "./shared/ui/light-need-action/light-need-action";
export {
  ZONES_KEY,
  refreshLight,
  sharedLocations,
  sharedZones,
} from "./shared/light-api/light-shared";
// The skeleton of the locations and light zones, shown while they are managed in "Sammlung" (US-QS-14, issue 1727).
export { LightPageSkeleton } from "./light-page/light-page.skeleton";
