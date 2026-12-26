import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../../../../shared/data";

/** The one hint that may show now (or none) and the stored end of the first-plant guide (US-ONB-07, DM-ONB-03). */
export type HintState = { hint: string | null; guideEnded: boolean };

/**
 * The occasions that have a note in the web (US-ONB-07): the plant occasions at the plant layer ("Messen", the tab "Verlauf"),
 * the function occasion on "Heute", the gesture notes above the card stacks of the two decks (US-ENT-01, US-TAU-02) and the
 * first plant on "Erfolge" (US-ACH-02).
 * Core keeps `plant_without_place` in its list for stored rows; the web shows no note for it.
 */
const NOTE_OCCASIONS = [
  "first_plant_saved",
  "first_measurement",
  "function_unlocked",
  "deck_gestures",
  "match_gestures",
  "achievements_first_plant",
] as const;
export type NoteOccasion = (typeof NOTE_OCCASIONS)[number];
export const isNoteOccasion = (value: unknown): value is NoteOccasion =>
  (NOTE_OCCASIONS as readonly unknown[]).includes(value);
/** The function occasion of "Heute" (US-ONB-07): the note that a rule's unlock names; compared by this constant (FR-QG-12). */
export const FUNCTION_UNLOCKED = "function_unlocked" as const;
/** The occasion of "Erfolge" for an account without a plant (US-ACH-02): its note carries the action "Pflanze anlegen". */
export const ACHIEVEMENTS_FIRST_PLANT = "achievements_first_plant" as const;

/** The gesture notes of the two decks (US-ENT-01 "Entdecken", US-TAU-02 the match deck): each deck asks only for its own. */
export const DECK_GESTURES = "deck_gestures" as const;
export const MATCH_GESTURES = "match_gestures" as const;
export type GestureOccasion = typeof DECK_GESTURES | typeof MATCH_GESTURES;
/** True for the occasions whose note names the swipe gestures, with its three chips (US-ENT-01, US-TAU-02). */
export const isGestureOccasion = (occasion: string): occasion is GestureOccasion =>
  occasion === DECK_GESTURES || occasion === MATCH_GESTURES;

/**
 * The key of the answer for a list of occasions in the data layer (DS-09): read by `ContextHint`, filled early by
 * `prefetchHints`, so both mean the same copy. The occasions are part of the key, as they are of the request.
 */
export const hintsKey = (applicable: readonly string[]) =>
  ["onboarding", "hints", applicable.join(",")] as const;

export function loadHints(
  api: string,
  token: string,
  applicable: readonly string[],
  fetchFn: typeof fetch = fetch,
): Promise<Response<HintState>> {
  const zone = encodeURIComponent(currentTimeZone());
  const list = encodeURIComponent(applicable.join(","));
  return call<HintState>(
    fetchFn,
    `${api}/onboarding/hints?timeZone=${zone}&applicable=${list}`,
    token,
  );
}

/** Stores that a hint was shown or dismissed, or that the guide ended; per account, not per device (DM-ONB-03). */
export function saveHint(
  api: string,
  token: string,
  hint: { occasion: string; state: "shown" | "dismissed" },
  options: WriteOptions,
): Promise<Response<unknown>> {
  const { occasion, state } = hint;
  return createWrite(api, token, options)(
    "PUT",
    `/onboarding/hints/${encodeURIComponent(occasion)}`,
    {
      state,
      timeZone: currentTimeZone(),
    },
  );
}
