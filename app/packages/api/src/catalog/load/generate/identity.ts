// Identity of a catalog entry (#2967, US-BES-12, US-VAR-01/02): the name key and the reading of a text as a species,
// a cultivar or a genus. The name rule is the rule of the proposal path (`checkSpeciesName`, US-POK-02), so a name
// the generator writes is a name the catalog accepts. #2968 (versioned seeds) uses this key to skip duplicates.
import { checkSpeciesName, normalize } from "@pflanzendex/core";

export interface NameParts {
  readonly genus: string;
  readonly epithet: string;
  readonly cultivar: string | null;
}

export type NameReading =
  | { readonly kind: "name"; readonly parts: NameParts; readonly display: string }
  | { readonly kind: "genus-only"; readonly genus: string }
  | { readonly kind: "invalid"; readonly code: string; readonly text: string };

const QUOTE_START = /\s['‘"„]/u;
const QUOTED_CULTIVAR = /^\s['‘"„]([^'’"”]+)['’"”]/u;
/** A binomial keeps its genus and its epithet; any word after them is an author or a note. */
const GENUS_AND_EPITHET = 2;

/**
 * Keeps the genus, the epithet and a quoted cultivar; drops authors and other words (`Monstera deliciosa Liebm.`,
 * `Monstera deliciosa 'Albo Variegata' Hort.`). A quote that never closes is kept as it is, so the name rule judges it.
 */
export function binomialText(text: string): string {
  const quote = text.search(QUOTE_START);
  const head = quote >= 0 ? text.slice(0, quote) : text;
  const words = head.trim().split(/\s+/u).filter(Boolean).slice(0, GENUS_AND_EPITHET);
  return [...words, cultivarTail(quote >= 0 ? text.slice(quote) : "")].filter(Boolean).join(" ");
}

/** The quoted cultivar as `'name'`; the raw tail when its quote never closes. */
function cultivarTail(tail: string): string {
  if (tail === "") return "";
  const closed = QUOTED_CULTIVAR.exec(tail);
  return closed ? `'${(closed[1] ?? "").trim()}'` : tail.trim();
}

/** Reads a text as a catalog name; never guesses a missing part (P-08). */
export function readName(text: string): NameReading {
  const check = checkSpeciesName(binomialText(text));
  if (!check.valid) return { kind: "invalid", code: String(check.code), text };
  if (!check.epithet) return { kind: "genus-only", genus: check.genus };
  const parts: NameParts = {
    genus: check.genus,
    epithet: check.epithet,
    cultivar: check.cultivar ?? null,
  };
  return { kind: "name", parts, display: check.normalized };
}

/** The species part of a name: genus and epithet, the cultivar left out. */
export function speciesText(parts: NameParts): string {
  return `${parts.genus} ${parts.epithet}`;
}

/**
 * The name key (genus, epithet, cultivar), normalized: case, spacing, quotes and accents do not matter. A cultivar gets
 * the marker `cv`, so `Monstera deliciosa` and `Monstera deliciosa 'Albo Variegata'` never share a key.
 */
export function nameKey(parts: NameParts): string {
  const base = normalize(speciesText(parts));
  return parts.cultivar ? `${base} cv ${normalize(parts.cultivar)}` : base;
}
