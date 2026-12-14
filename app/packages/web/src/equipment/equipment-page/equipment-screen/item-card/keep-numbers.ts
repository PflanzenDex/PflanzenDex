const NBSP = " ";
const UNITS = "W|V|lx|Lux|cm|mm|ml|l|kg|g|€";

/**
 * A word and the number after it ("Grow 100") and a number and its unit ("100 W") are one piece: a value breaks between
 * words, never inside the name of a model (F-0228, SG-TYPE-07, US-QS-32). A word wider than its column still breaks, at a
 * syllable (`overflow-wrap: break-word`).
 */
export const keepNumbers = (text: string): string =>
  text
    .replace(/(\p{L}) (\d)/gu, `$1${NBSP}$2`)
    .replace(new RegExp(`(\\d) (${UNITS})(?![\\p{L}])`, "gu"), `$1${NBSP}$2`);
