// Public interface of the `collection` module (ADR 0003): page for collection and create specimen, and the parts of the
// plants that the app wires around it.
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const CollectionPage = lazyPage(() =>
  import("./collection-page/collection-page").then((m) => ({ default: m.CollectionPage })),
);
/** The long form "Pflanze anlegen" for a chosen species, the content of the create sheet (US-QS-32, SG-SHEET-09): its own chunk. */
export const CreatePlant = lazyPage(() =>
  import("./specimens/create/create-plant/create-plant").then((m) => ({ default: m.CreatePlant })),
);
/** The page "Lichtzonen" of the Sammlung (`/collection/zones`, US-QS-19, US-QS-32). */
export const ZonesPage = lazyPage(() =>
  import("./insights/zones-page/zones-page").then((m) => ({ default: m.ZonesPage })),
);
export const HintsPage = lazyPage(() =>
  import("./other-pages/hints-page/hints-page").then((m) => ({ default: m.HintsPage })),
);
export const CareProfileSection = lazyPage(() =>
  import("./care-profile-page/care-profile-page").then((m) => ({ default: m.CareProfileSection })),
);
/** The care values of a species page (US-BES-09, issue 1985): those of the keeper's care profile where there is one. */
export const SpeciesCare = lazyPage(() =>
  import("./care-profile-page/species-care/species-care").then((m) => ({ default: m.SpeciesCare })),
);
/** The page a scanned pot label opens (US-BES-17): the plant with its quick actions, its own address `/label/:id`. */
export const PotLabelPage = lazyPage(() =>
  import("./other-pages/pot-label-page/pot-label-page").then((m) => ({
    default: m.PotLabelPage,
  })),
);
/** The print of the QR pot labels (US-BES-17, FR-BES-25): its own address `/collection/labels`, shown while "pot_labels" is on. */
export const PrintLabelsPage = lazyPage(() =>
  import("./other-pages/print-labels-page/print-labels-page").then((m) => ({
    default: m.PrintLabelsPage,
  })),
);
/** The format the labels were printed in last on this device, and its callback (US-QS-32): the route gives them to the page. */
export { labelFormatProps } from "./other-pages/print-labels-page/label-sheet/label-format";
/** The archive while the code of the Sammlung is on its way (US-QS-14, issue 1697). */
export { ArchivePageSkeleton } from "./archived/archive-page/archive-page.skeleton";
/** The import of plants from a CSV file (US-BES-18, FR-BES-26): its own address `/collection/import`, shown while "csv_import" is on. */
export const ImportPage = lazyPage(() =>
  import("./other-pages/import-page/import-page").then((m) => ({ default: m.ImportPage })),
);
/** The entry "Aus Datei importieren" where plants are added (US-BES-18); hidden while "csv_import" is off. */
export { ImportEntry } from "./other-pages/import-page/views/import-entry/import-entry";
export {
  loadAllCards,
  loadCardPage,
  loadCardSummary,
  loadSpecimenCount,
} from "./specimens/cards/cards-api";
// The plants as check rows and the key of the plant list, for "Mehrere eintragen" (US-BES-20).
export { PlantRows } from "./specimens/plant-rows/plant-rows";
// The one rule that titles a plant in a row (SG-TYPE-08), for the plant picker of a treatment (US-BEH-01).
export { plantLines, speciesAndPlace } from "./specimens/model/plant-lines/plant-lines";
export { COLLECTION_KEY } from "./specimens/hooks/use-collection";
export { createSpecimen, setSpecimenLocation } from "./specimens/model/specimens-api";
/**
 * The marker step of a further plant (US-BES-03, US-QS-15): its own chunk, loaded with step 2 of the first plant. It
 * reads the rule of the chosen species and reports it to the flow, so neither the sibling read nor the field reach the
 * barrel's static graph (issue 1638). Lazy like the pages.
 */
export const MarkerSection = lazyPage(() =>
  import("./markers/marker/marker-section/marker-section").then((m) => ({
    default: m.MarkerSection,
  })),
);
export type { MarkerSectionProps } from "./markers/marker/marker-section/marker-section";
/**
 * The further fields of step 2 behind "Mehr Angaben" (US-QS-32, F-0194): the cutting, the catch date and the light need of a
 * species with a value. Its own chunk, loaded with step 2 like the marker; lazy like the pages.
 */
export const CreateMore = lazyPage(() =>
  import("./specimens/create/create-more/create-more").then((m) => ({ default: m.CreateMore })),
);
export { furtherInputOf } from "./specimens/create/create-input";
export {
  markerFormStart,
  markerInputOf,
  markerRefusalFields,
  refusesMarker,
  type MarkerRule,
} from "./markers/marker/marker-rule";
export { createStart } from "./specimens/model/create-start";
export type { CreateFields } from "./specimens/model/schemas";
export { createSchema } from "./specimens/model/schemas";
export type { MeasureStart, PlantSlots } from "./plants-screen/plant-layers/layer-ids";
export {
  type FormAddress,
  type FormPlant,
} from "./plants-screen/plant-layers/plant-forms/address/form-address";
export { usePlantForm } from "./plants-screen/plant-layers/plant-forms/address/use-plant-form";
export { FormGuard } from "./plants-screen/plant-layers/plant-forms/form-guard/form-guard";
export { UnsavedInputDialog } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog";
// The skeleton of the hints in the shape of their cards, the layer's skeleton on "Heute" (US-QS-14, issue 1697).
export { HintsPageSkeleton } from "./other-pages/hints-page/hints-page.skeleton";
// The skeleton of the care profile in the shape of its card, the section's skeleton on a species profile (US-QS-14, issue 1697).
export { CareProfileSectionSkeleton } from "./care-profile-page/care-profile-page.skeleton";
// The page of a plant while its code is on its way: the route's fallback and the Sammlung's (US-QS-14, issue 1697).
export { PlantPageSkeleton } from "./plants-screen/plant-page/plant-page.skeleton";
// The pages with an address of their own while their code is on its way: the route's fallback (US-QS-14, issue 1697).
export { ZonesWaiting } from "./insights/zones-page/zones-page.waiting";
export { ImportWaiting } from "./other-pages/import-page/import-page.waiting";
export { PotLabelWaiting } from "./other-pages/pot-label-page/pot-label-page.waiting";
export { PrintLabelsWaiting } from "./other-pages/print-labels-page/print-labels-page.waiting";
// The hints about incomplete specimens as a count, the same request and key as the layer: the app icon's number (US-QS-29).
export { useHintCount } from "./insights/api/hint-count/hint-count";
