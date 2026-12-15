import type { Meta } from "@storybook/react-vite";
import { FriendsPage, SharingPage } from "@/social";
import { socialEmpty, socialRoutes } from "../../data/social-data";
import { API, token } from "../../harness/fake-api.fixtures";
import { pageParameters, screenStory, variants } from "../../harness/screen-story/screen-story";

// Page stories of "Freunde" (US-QS-14, US-QS-20): the one-screen overview (its layers open from the buttons), at 360 and 1280 px, light and dark.
const meta = {
  title: "Seiten/Freunde",
  component: FriendsPage,
  parameters: pageParameters,
} satisfies Meta;
export default meta;

const screen = <FriendsPage api={API} token={token} />;
const freunde = variants(screenStory({ path: "/friends", routes: socialRoutes, screen }));

export const Phone = freunde.phone;
export const PhoneDark = freunde.phoneDark;
export const Desktop = freunde.desktop;
export const DesktopDark = freunde.desktopDark;
export const NoFriendsYet = screenStory({ path: "/friends", routes: socialEmpty, screen });

// The page "Was Freunde sehen" (US-QS-32, Q-147): the plants as rows with their switches, the other shares as rows, what friends see.
const sharingRoutes = {
  ...socialRoutes,
  "/specimens/cards": {
    cards: [
      {
        id: "s-a",
        name: "Aloe",
        speciesName: "Aloe vera",
        location: "Fensterbank Süd",
        photo: null,
      },
      {
        id: "s-b",
        name: "Monstera",
        speciesName: "Monstera deliciosa",
        location: null,
        photo: null,
      },
    ],
    total: 2,
    next: null,
  },
  "/sharing/preview": {
    everythingPrivate: false,
    specimens: [
      {
        id: "s-a",
        speciesLatin: "Aloe vera",
        speciesGerman: "Echte Aloe",
        name: "Aloe",
        caughtAt: "2026-03-12",
        isCutting: false,
        photoShared: false,
        photo: null,
      },
    ],
  },
};
const sharing = variants(
  screenStory({
    path: "/friends/sharing",
    routes: sharingRoutes,
    screen: <SharingPage api={API} token={token} />,
  }),
);

export const Sharing = sharing.phone;
export const SharingDark = sharing.phoneDark;
