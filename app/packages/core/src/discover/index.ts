// Public interface of the module `discover` (ADR 0003): the suggestions of the catalog for the wishlist (US-ENT-01).
export {
  DECK_NUMBER_MAX,
  DECK_SIZE,
  ZONE_FILTER_MAX,
  ZONE_FILTER_MIN,
  candidatesFor,
  candidatesOf,
  deckOf,
  STREAM_DEFAULT_LIMIT,
  STREAM_HOLD_MAX,
  STREAM_HOLD_NAME_MAX,
  STREAM_MAX_LIMIT,
  streamRequestOf,
  suggestions,
  suggestionStream,
} from "./suggestions";
export type {
  StreamDependencies,
  StreamOptions,
  StreamQuery,
  StreamRequest,
  SuggestionPage,
} from "./suggestions";
export type { Postponement, PostponementStore } from "./postponement";
export {
  discoverDecide,
  discoverDecideSchema,
  discoverDecisionDraftSchema,
  discoverPreview,
  discoverUndo,
  discoverUndoSchema,
} from "./decide";
export type {
  DecideDependencies,
  DecideResult,
  DiscoverPreview,
  DiscoverPreviewValues,
  UndoDecisionDependencies,
  UndoDecisionResult,
} from "./decide";
export type {
  NoSuggestions,
  Suggestion,
  SuggestionAttributes,
  SuggestionDeck,
  SuggestionOptions,
  ZoneFilter,
  SuggestionsDependencies,
} from "./suggestions";
export {
  ATTRIBUTE_FIELDS,
  ATTRIBUTE_LICENSES,
  ATTRIBUTE_SOURCES,
  attributesOf,
  checkAttributeFact,
  sourcesOf,
} from "./attributes";
export type {
  AttributeCheck,
  AttributeFact,
  AttributeField,
  AttributeProblem,
  AttributeSource,
} from "./attributes";
export {
  ATTRIBUTE_FILL_JOB_TYPE,
  deriveGrowthSize,
  GROWTH_SIZE_LIMITS_M,
  orderAttributeFill,
  runAttributeFill,
} from "./attributes/fill";
export type { AttributeFillStore, HeightCandidate } from "./attributes/fill";
