import type { Account } from "@/account";
import type { AccountProfile } from "@/account/api/account-api";

// Fixture data of the account screens (US-QS-14). Texts the user sees are German.
export const account: Account = {
  id: "konto-1",
  email: "mara.beispiel@example.org",
  displayName: "Mara",
  timeZone: "Europe/Berlin",
  emailConfirmed: true,
  mayShareWithFriends: true,
};

/**
 * The profile of the story, typed as the API returns it (FR-QG-26): every field the rows read is here, so none shows
 * "undefined" (the buffer did before). `replenishBuffer` is the default of REPLENISH_BUFFER_LIMITS (2); `positionThresholds`
 * is `null`, the standard lux values ("Standard-Schwellen").
 */
const profile: AccountProfile = {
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
  replenishBuffer: 2,
  rarityConsent: false,
  positionThresholds: null,
  keyboardShortcuts: "plain",
  motion: "system",
};

export const accountRoutes = {
  "/account/profile": profile,
};

/**
 * What the Konto index and the section Einstellungen beside it (from 1024 px) read besides the profile of the story above
 * (US-QS-17): the earned achievements, the connected AI clients, the style and the calm mode, so each row shows its value and
 * none "Nicht geladen" (P-10, P-08). A revoked client is not counted.
 */
export const accountIndexRoutes = {
  ...accountRoutes,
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
