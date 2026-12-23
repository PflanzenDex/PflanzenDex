// Public interface of the stack (US-ENT-12): the stream mode of `GET /discover/suggestions` and the tool
// `get_discover_suggestions`. The cards are drawn per page from the learning mix (no stored order, no cursor).
export {
  STREAM_DEFAULT_LIMIT,
  STREAM_HOLD_MAX,
  STREAM_HOLD_NAME_MAX,
  STREAM_MAX_LIMIT,
} from "./types";
export type { StreamDependencies, StreamOptions, SuggestionPage } from "./types";
export { streamRequestOf } from "./query";
export type { StreamQuery, StreamRequest } from "./query";
export { suggestionStream } from "./stream";
