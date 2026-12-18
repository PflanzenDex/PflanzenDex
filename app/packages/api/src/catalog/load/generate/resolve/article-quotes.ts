// Quoted names in article wikitext (TE-12, #2967, US-VAR-01/02): the quotes of a line that carries a variegation marker, and
// the test that a quote reads as a cultivar name. A line that names another species of the run flags all its quotes.
import { VARIEGATION_MARKER } from "./cultivars.ts";

/** A quote in straight single quotes; the doubled quotes of wiki italics ('' ... '') are not quotes. */
const QUOTE = /(?<!')'(?!')([^'\n]+?)'(?!')/gu;
/** A binomial in a line: a capitalised genus and a lower-case epithet. */
const BINOMIAL = /\p{Lu}\p{Ll}+ \p{Ll}+/gu;
/** One word of a cultivar name is capitalised ("Albo", "MEND"); a lower-case word is a Latin epithet, not a cultivar. */
const CULTIVAR_WORD = /^\p{Lu}[\p{L}\p{N}.-]*$/u;
const MAX_CULTIVAR_WORDS = 4;

export interface MarkedQuote {
  readonly quote: string;
  readonly marker: string;
  /** True when the line names another species of this run, so the quote may belong to that species. */
  readonly otherSpecies: boolean;
}

/** A cultivar name has one to four words, each capitalised ("Albo Variegata", "MEND"). */
export const isCultivarName = (name: string): boolean => {
  const words = name.split(" ");
  return words.length <= MAX_CULTIVAR_WORDS && words.every((word) => CULTIVAR_WORD.test(word));
};

/** The quoted names on the lines that carry a variegation marker, with the marker and the other-species check of the line. */
export function markedQuotes(
  wikitext: string,
  species: string,
  genera: ReadonlySet<string>,
): MarkedQuote[] {
  const out: MarkedQuote[] = [];
  for (const line of wikitext.split("\n")) {
    const marker = VARIEGATION_MARKER.exec(line)?.[0];
    if (marker === undefined) continue;
    const otherSpecies = [...line.matchAll(BINOMIAL)].some(
      (hit) => hit[0] !== species && genera.has(hit[0].split(" ")[0] ?? ""),
    );
    for (const hit of line.matchAll(QUOTE)) {
      out.push({ quote: (hit[1] ?? "").trim(), marker, otherSpecies });
    }
  }
  return out;
}
