// Public interface of the feature `suggestions` (US-ENT-01).
export { candidatesFor, candidatesOf, suggestions } from "./suggestions";
export { deckOf } from "./deck";
export {
  DECK_NUMBER_MAX,
  DECK_SIZE,
  EXPLORATION_PER_DECK,
  ZONE_FILTER_MAX,
  ZONE_FILTER_MIN,
} from "./types";
export type {
  NoSuggestions,
  Suggestion,
  SuggestionAttributes,
  SuggestionDeck,
  SuggestionOptions,
  ZoneFilter,
  SuggestionsDependencies,
} from "./types";
