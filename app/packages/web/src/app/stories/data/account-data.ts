import type { Account } from "@/account";

// Fixture data of the account screens (US-QS-14). Texts the user sees are German.
export const account: Account = {
  id: "konto-1",
  email: "mara.beispiel@example.org",
  displayName: "Mara",
  timeZone: "Europe/Berlin",
  emailConfirmed: true,
  mayShareWithFriends: true,
};

export const accountRoutes = {
  "/account/profile": {
    displayName: "Mara",
    timeZone: "Europe/Berlin",
    everythingPrivate: false,
    noRecommendations: true,
    notifications: {
      phase: true,
      treatment: true,
      measurement: false,
      watering: true,
      swap: false,
      friends: true,
      equipment: true,
    },
    keyboardShortcuts: "plain",
    motion: "system",
  },
};

/**
 * What the Konto index and the section Einstellungen beside it (from 1024 px) read besides the profile of the story above
 * (US-QS-17): the earned achievements, the connected AI clients, the style, the calm mode and the fields of the profile that
 * its rows show, so each row shows its value and none "Nicht geladen" or "undefined" (P-10, P-08). A revoked client is not counted.
 */
export const accountIndexRoutes = {
  ...accountRoutes,
  "/account/profile": {
    ...accountRoutes["/account/profile"],
    replenishBuffer: 2,
    rarityConsent: false,
    positionThresholds: null,
  },
  "/achievements": { calmMode: false, earnedCount: 4, newCount: 0, firstStep: null, groups: [] },
  "/achievements/settings": { calmMode: false },
  "/ai/connections": {
    connections: [
      { id: "client-1", revokedAt: null },
      { id: "client-2", revokedAt: "2026-11-02T08:00:00.000Z" },
    ],
  },
  "/onboarding/style": { style: "few", chosen: true },
};
