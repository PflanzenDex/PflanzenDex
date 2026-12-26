import { parseWhole } from "@/shared/lib/text-rules/typed-number";

/**
 * A whole number from a text field, grouped or not ("15.000", SG-FMT-02); empty is `null` (unknown, P-08), anything else,
 * a decimal or more than seven digits included, is `NaN`.
 */
export function wholeNumber(text: string): number | null {
  if (text.trim() === "") return null;
  const n = parseWhole(text);
  return n <= 9_999_999 ? n : Number.NaN;
}

export const lux = (n: number): string => `${n.toLocaleString("de-DE")} lx`;
