import type { Meta } from "@storybook/react-vite";
import { AccountArea } from "@/app/destinations/area-parts/lazy-areas";
import { account, accountIndexRoutes, accountRoutes } from "../../data/account-data";
import { API, token } from "../../harness/fake-api.fixtures";
import { pageParameters, screenStory, variants } from "../../harness/screen-story/screen-story";

// Page stories of "Konto" (US-QS-17): the index with the profile row and the values, at 360 and 1280 px, light and dark.
// `Phone` and its variants have no mock for the achievements and the AI clients, so the rows "Erfolge und Rückblick" and
// "KI-Clients" are the state of a summary that failed to load: no value, no dash and no retry line under the row, the rows still
// open their pages (issue 2800, SG-STATE-03). `PhoneRoles` has the complete mocks and shows every value.
const meta = {
  title: "Seiten/Konto",
  component: AccountArea,
  parameters: pageParameters,
} satisfies Meta;
export default meta;

const konto = variants(
  screenStory({
    path: "/account",
    routes: accountRoutes,
    screen: (
      <AccountArea
        api={API}
        token={token}
        account={account}
        onSignOut={() => undefined}
        onEverywhereSignOut={() => undefined}
      />
    ),
  }),
);

// An account with both roles (SG-NAV-01): the group "Verwaltung" with "Prüfliste" and "Betreiber" after the sections, no tab for them.
// Its mocks are complete: every row shows its value (the earned achievements, the connected AI clients), none "Nicht geladen".
const roles = variants(
  screenStory({
    path: "/account",
    routes: accountIndexRoutes,
    screen: (
      <AccountArea
        api={API}
        token={token}
        account={{ ...account, reviewer: true, operator: true }}
        onSignOut={() => undefined}
        onEverywhereSignOut={() => undefined}
      />
    ),
  }),
);

export const Phone = konto.phone;
export const PhoneDark = konto.phoneDark;
export const Desktop = konto.desktop;
export const DesktopDark = konto.desktopDark;
export const PhoneRoles = roles.phone;
