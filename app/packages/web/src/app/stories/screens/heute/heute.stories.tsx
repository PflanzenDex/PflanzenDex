import type { Meta } from "@storybook/react-vite";
import { TodayArea } from "@/app/destinations/area-parts/lazy-areas";
import { NoPlantState } from "@/app/flows/onboarding/today-intro/no-plant-state/no-plant-state";
import { LockedRows } from "@/app/flows/unlock/locked-rows/locked-rows";
import { UnlocksProvider } from "@/app/flows/unlock/model/unlocks/unlocks";
import { todayEmpty, todayPhaseFirst, todayRoutes } from "../../data/today-data";
import { API, token } from "../../harness/fake-api.fixtures";
import { pageParameters, screenStory, variants } from "../../harness/screen-story/screen-story";

// Page stories of "Heute" (US-QS-14): "Jetzt dran", treatments and hints in the page frame, at 360 and 1280 px, light and dark.
const meta = {
  title: "Seiten/Heute",
  component: TodayArea,
  parameters: pageParameters,
} satisfies Meta;
export default meta;

const screen = <TodayArea api={API} token={token} onOpen={() => undefined} />;
const heute = variants(screenStory({ path: "/today", routes: todayRoutes, screen }));

export const Phone = heute.phone;
export const PhoneDark = heute.phoneDark;
export const Desktop = heute.desktop;
export const DesktopDark = heute.desktopDark;

/** The lists of "Heute" are pages of its stack (US-QS-18, DS-58): the title in the bar, the chevron "Zurück zu Heute". */
const treatments = variants(
  screenStory({ path: "/today/treatments", routes: todayRoutes, screen }),
);
export const TreatmentsPhone = treatments.phone;
export const TreatmentsPhoneDark = treatments.phoneDark;
/** The page "Gießen": plants grouped by Überfällig, Heute and Später, one button per row (US-MON-05, WL-1 to WL-7). */
const watering = variants(screenStory({ path: "/today/watering", routes: todayRoutes, screen }));
export const WateringPhone = watering.phone;
export const WateringPhoneDark = watering.phoneDark;
export const WateringDesktop = watering.desktop;
export const WateringDesktopDark = watering.desktopDark;
const hints = variants(screenStory({ path: "/today/hints", routes: todayRoutes, screen }));
export const HintsPhone = hints.phone;
export const HintsPhoneDark = hints.phoneDark;
export const NothingDue = screenStory({ path: "/today", routes: todayEmpty, screen });
export const PhaseFirst = screenStory({ path: "/today", routes: todayPhaseFirst, screen });
/** Without a single plant Heute names what is missing and offers the first plant, with no tile and no count (US-QS-32, F-0335). */
export const NoPlant = screenStory({
  path: "/today",
  routes: {},
  screen: <NoPlantState onCreate={() => undefined} />,
});

/** The locked functions of "Heute" as flat rows: the name, the condition as one sentence and the chevron (US-QS-32, F-0031). */
const locked = (id: string, ways: unknown[]) => ({
  id,
  state: "locked",
  announced: true,
  reasons: [],
  ways,
  mayUnlockNow: true,
});
export const LockedFunctions = screenStory({
  path: "/today",
  routes: {
    "/onboarding/unlocks": {
      functions: [
        locked("swapping", [{ kind: "add_specimens", missing: 3 }]),
        locked("year_in_review", [{ kind: "wait", days: 112 }]),
        locked("friends", [
          { kind: "add_specimens", missing: 4 },
          { kind: "wait", days: 28 },
        ]),
      ],
    },
  },
  screen: (
    <UnlocksProvider api={API} token={token}>
      <LockedRows />
    </UnlocksProvider>
  ),
});
