// Public interface of the module `monitoring` (ADR 0003): the reminders of an account (inbox, settings, push devices; US-MON-01, US-MON-08) and watering without a sensor (US-MON-05), also as the button "Gießen" of a plant (US-QS-23).
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
export const RemindersSection = lazyPage(() =>
  import("./reminders-section/reminders-section").then((m) => ({ default: m.RemindersSection })),
);
export const WateringList = lazyPage(() =>
  import("./watering/watering-list/watering-list").then((m) => ({ default: m.WateringList })),
);
export const WaterAction = lazyPage(() =>
  import("./watering/water-action/water-action").then((m) => ({ default: m.WaterAction })),
);
/** "Gegossen" and "Gedüngt" of one plant from the outside, e.g. the scanned pot label (US-BES-17, US-MON-09); "Gegossen" is the same write as the list on "Heute". */
export {
  loadLastFertilized,
  loadReminderSettings,
  markFertilized,
  markWatered,
} from "./api/reminders-api";
// The latest watering and whether it is due, for the lines and the filled action of a pot label (US-BES-17, Q-136).
export { useLastWatered } from "./watering/water-action/use-last-watered";
// The skeleton of the watering list in the shape of its rows, the layer's skeleton on "Heute" (US-QS-14, issue 1697).
export { WateringListSkeleton } from "./watering/watering-list/watering-list.skeleton";
// The plants due for watering as a count, the same request and key as the list: the app icon's number (US-QS-29).
export { useDueCount, useWateringDue } from "./api/due-count/due-count";
// "Mehrere eintragen": water or fertilize several plants at once (US-BES-20), and its shape while its code loads.
export const BatchPage = lazyPage(() =>
  import("./batch-page/batch-page").then((m) => ({ default: m.BatchPage })),
);
export { BatchWaiting } from "./batch-page/batch-page.waiting";
