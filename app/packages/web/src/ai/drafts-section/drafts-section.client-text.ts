// Text the AI client wrote, as the inbox shows it (US-KI-09, KI-R3): always between „ and “, with any double quote inside
// made single, so it can neither end its quotation nor pass for a value the app names beside it.
import { readableText } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";

const ui = texts(table);
/** The double quotes and the marks that look like one: primes, wide and ornamental forms (issue 3410). */
const DOUBLE_QUOTES =
  /["„“”‟«»\u02BA\u02DD\u2033\u2034\u2036\u2037\u2057\u275D\u275E\u2760\u2E42\u301D-\u301F\uFF02]/g;

/** For a table text that brings its own quotation marks. */
export const unquoted = (text: string) => readableText(text).replace(DOUBLE_QUOTES, "'");
export const quoted = (text: string) => ui("drafts.clientText", { text: unquoted(text) });
