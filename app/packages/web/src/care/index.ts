// Public interface of the module `care` (ADR 0003): page "Measure" of a specimen, and the parts of the plant layer (US-QS-23).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const MeasurePage = lazyPage(() =>
  import("./measure/measure-page/measure-page").then((m) => ({ default: m.MeasurePage })),
);
export const CarePhasesPage = lazyPage(() =>
  import("./phases/care-phases-page/care-phases-page").then((m) => ({ default: m.CarePhasesPage })),
);
export const TreatmentsPage = lazyPage(() =>
  import("./treatments/treatments-page/treatments-page").then((m) => ({
    default: m.TreatmentsPage,
  })),
);
/** The stack "Behandlungen" of "Heute": the list and the page of one treatment, `/today/treatments/<id>` (US-BEH-01). */
export const TreatmentStack = lazyPage(() =>
  import("./treatments/treatment-stack/treatment-stack").then((m) => ({
    default: m.TreatmentStack,
  })),
);
/** The layer "Behandlung planen" above "Heute" (`?sheet=plan`, US-QS-18); it loads its plants only while open. */
export const PlanLayer = lazyPage(() =>
  import("./treatments/planning/plan-layer/plan-layer").then((m) => ({
    default: m.PlanLayer,
  })),
);
export const PlantGrowth = lazyPage(() =>
  import("./plant-detail/plant-growth/plant-growth").then((m) => ({ default: m.PlantGrowth })),
);
/**
 * The tab "Verlauf" of a plant: the measurements, and behind a switch the leaf log (US-WAC-07) and the variegation events
 * (US-VAR-07). With `archived` it is the read-only history on the page of an archived plant (US-QS-32, issue 1912).
 */
export const PlantCourse = lazyPage(() =>
  import("./plant-course/plant-course").then((m) => ({ default: m.PlantCourse })),
);
/** The warnings of a variegated plant above a part of its page (US-VAR-08), read with its events. */
export const VariegationWarningGate = lazyPage(() =>
  import("./plant-variegation/variegation-warning/variegation-warning").then((m) => ({
    default: m.VariegationWarningGate,
  })),
);
/** The page "Verlauf" of a plant (`?page=verlauf`): the growth line, the curve and the readings (US-QS-32, F-0204). */
export const PlantGrowthPage = lazyPage(() =>
  import("./plant-detail/plant-growth-page/plant-growth-page").then((m) => ({
    default: m.PlantGrowthPage,
  })),
);
export const PlantCare = lazyPage(() =>
  import("./plant-detail/plant-care/plant-care").then((m) => ({ default: m.PlantCare })),
);
// The skeleton of the open treatments in the shape of two entries, the layer's skeleton on "Heute" (US-QS-14, issue 1697).
export { OpenTreatmentsSkeleton } from "./treatments/open-treatments/open-treatments.skeleton";
// The page of one treatment while its chunk or its list loads: the fallback of its route and of its lazy part (US-QS-14).
export { TreatmentPageSkeleton } from "./treatments/treatment-page/treatment-page.skeleton";
// The growth line while its chunk loads, in the height of the loaded line: the fallback of the growth slot (US-QS-32, issue 2318).
export { PlantGrowthSkeleton } from "./plant-detail/plant-growth/plant-growth.skeleton";
// The sections of "Pflege" while their chunk loads, in the boxes of the part's loading state: the fallback of the care slot (US-QS-14, issue 1646).
export { PlantCareSkeleton } from "./plant-detail/plant-care/plant-care.skeleton";
// The open treatments as a count, the same request and key as the layer: the app icon's number (US-QS-29).
export { useOpenCount } from "./shared/api/open-count/open-count";
// The measurements of one plant, for the state line of a pot label (US-BES-17, Q-136).
export { loadMeasurementView } from "./shared/api/measurements-api";
// The query key of the open treatments and the treatments of the account: a write of them changes "Heute" (SG-FEED-01).
export { TREATMENTS } from "./shared/api/query-keys";
// The German names of the variegation events, for the history a friend sees of a shared plant (US-VAR-07, US-SOZ-04).
export { VARIEGATION_TYPE_NAME } from "./shared/text";
