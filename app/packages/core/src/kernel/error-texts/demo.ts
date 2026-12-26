// German texts of the demo account errors (US-ACC-07): the demo account of a test host refuses what would remove it or
// end its sign-in. Kept apart from `error.ts`, which stays under the file size limit.

export const DEMO_ERROR_TEXTS = {
  "demo.not_available":
    "Das Demo-Konto lässt das nicht zu. Es wurde nichts geändert. Zum Ausprobieren ist es da; für deine eigenen Daten melde dich mit deinem Konto an.",
  "demo.reset_unavailable":
    "Die Demo lässt sich gerade nicht zurücksetzen. Tippe in einer halben Minute noch einmal auf „Demo ausprobieren“.",
} as const;
