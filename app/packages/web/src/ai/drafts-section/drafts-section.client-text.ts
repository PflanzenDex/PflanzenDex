// Text the AI client wrote, as the inbox shows it (US-KI-09, KI-R3): always between „ and “, and unable to pass for a
// quotation mark of the app or for a value the app names beside it. Every double quote shows as a single one, marks that
// would add up to one show as one, and the text stands in its own direction (FSI … PDI), so right-to-left letters turn
// nothing around them (issue 3450).
import { readableText } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";

const ui = texts(table);

/**
 * The double quotes and the marks that look like one: primes, wide, ornamental and foreign forms, and the Greek marks
 * that stack two strokes (issues 3410, 3450).
 */
const DOUBLE_QUOTES =
  /["„“”‟«»\u02BA\u02DD\u02EE\u02F5\u02F6\u05F2\u05F4\u1CD3\u1FCD-\u1FCF\u1FDD-\u1FDF\u2033\u2034\u2036\u2037\u2057\u275D\u275E\u2760\u2E42\u3003\u301D-\u301F\uFF02🙶🙷🙸]/gu;
/** The combining double accents on no letter look like a double quote; on a letter they are part of it (Erdős). */
const DOUBLE_ACCENTS = /[\u030B\u030E]/g;
/** A run of combining marks, with its letter if it has one: read as one piece, so a long run costs no more than text. */
const MARK_RUN = /\p{L}?\p{M}+/gu;
const looseAccents = (run: string) =>
  /^\p{L}/u.test(run) ? run : run.replace(DOUBLE_ACCENTS, "'");
/**
 * The apostrophe and the raised marks that look like one: two of them in a row look like a closing quote. A run also
 * takes what has no visible room between two marks: characters that are not shown, hair, thin and other narrow spaces.
 * The Hebrew yod counts only where no other Hebrew character touches it, so the words that double it stay as written.
 */
const RAISED =
  /(?:['`\u00B4\u02B9\u02BB-\u02BF\u02C8\u02CA\u02CB\u02F4\u0374\u0384\u055A\u055D\u05F3\u07F4\u07F5\u144A\u16CC\u1FBD\u1FBF\u1FEF\u1FFD\u1FFE\u2018\u2019\u201B\u2032\u2035\u275B\u275C\uA78B\uA78C\uFF07\uFF40\p{Default_Ignorable_Code_Point}\u2006\u2009\u200A\u202F\u205F]|(?<![\u0591-\u05D8\u05DA-\u05EA])\u05D9(?![\u0591-\u05D8\u05DA-\u05EA]))+/gu;
/** The same for the comma and its look-alikes at the foot of the line: two of them look like an opening quote. */
const LOW =
  /[,\u02CE\u02CF\u0375\u201A\u275F\u2E41\uFE50\uFF0C\p{Default_Ignorable_Code_Point}\u2006\u2009\u200A\u202F\u205F]+/gu;
const UNSEEN = /^[\p{Default_Ignorable_Code_Point}\u2006\u2009\u200A\u202F\u205F]$/u;

/** One mark of a run stays; a run with one mark or none stays as it is. */
const oneMark = (run: string) => {
  const [first, ...more] = [...run].filter((mark) => !UNSEEN.test(mark));
  return more.length > 0 ? String(first) : run;
};

/** A text of the client with no mark left that could pass for a quote of the app. */
export const clientMarks = (text: string) =>
  readableText(text)
    .replace(DOUBLE_QUOTES, "'")
    .replace(MARK_RUN, looseAccents)
    .replace(RAISED, oneMark)
    .replace(LOW, oneMark);

/** In its own direction, whatever stands around it (first strong isolate, then its end). */
export const isolated = (text: string) => `\u2068${text}\u2069`;

/** A name of the account or the catalog in a line with other values; without one, the words for "unknown" (P-08). */
export const isolatedName = (name: string | null | undefined, unknown: string) =>
  typeof name === "string" ? isolated(name) : unknown;

/** For a table text that brings its own quotation marks. */
export const unquoted = (text: string) => isolated(clientMarks(text));
export const quoted = (text: string) => ui("drafts.clientText", { text: unquoted(text) });

const cleaned = (value: unknown): unknown => {
  if (typeof value === "string") return readableText(value);
  if (Array.isArray(value)) return value.map(cleaned);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, cleaned(part)]));
};

/**
 * A draft with no character that hides or turns text in any of its values, those of the account and of the catalog too.
 * The inbox cleans the values, not the finished lines, so the isolates it sets itself stay.
 */
export const cleanRow = <Row>(row: Row): Row => cleaned(row) as Row;
