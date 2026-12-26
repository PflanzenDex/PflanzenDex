// The name key of an entry (FR-BES-29, DM-BES-01): the same normalization as the duplicate rule of the review
// (`normalize` of `core`, US-BES-10). Two names with one key are one entry.
import { normalize } from "@pflanzendex/core";

/** The name key of a Latin name, a trade name or a synonym. */
export const nameKey = (text: string): string => normalize(text);
