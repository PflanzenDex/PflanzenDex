// Text the AI client wrote, as the inbox shows it (US-KI-09, KI-R3): always between „ and “, with any double quote inside
// made single, so it can neither end its quotation nor pass for a value the app names beside it.
import { readableText } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";

const ui = texts(table);
const DOUBLE_QUOTES = /["„“”‟«»]/g;

/** For a table text that brings its own quotation marks. */
export const unquoted = (text: string) => readableText(text).replace(DOUBLE_QUOTES, "'");
export const quoted = (text: string) => ui("drafts.clientText", { text: unquoted(text) });
