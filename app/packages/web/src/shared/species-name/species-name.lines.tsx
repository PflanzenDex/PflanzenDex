import type { ReactNode } from "react";
import { germanNameOf, SCIENTIFIC } from "./species-name";

/** One further part of a meta line; an empty or missing one is left out, so no gap and no stray dot shows (P-08, P-10). */
export type MetaExtra = string | null | undefined | false;

/** The title and the meta line of a species row, ready for `ObjectRow` (`undefined` meta: no meta line). */
export interface SpeciesLines {
  title: ReactNode;
  meta: ReactNode;
}

/** The extra parts of a meta line, the empty and missing ones left out, joined by " · ". */
function tailOf(extras: readonly MetaExtra[]): string {
  return extras
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join(" · ");
}

/**
 * The two lines of a species row in `ObjectRow`, by the one rule of SG-TYPE-08 (US-QS-32, SG-LIST-03). With a German name the
 * German name is the title, upright, and the scientific name leads the meta line in italics, then the `extras` ("Maulbeergewächse",
 * "doppelter Name"). Without one the scientific name is the title, in italics, and the meta line holds the `extras` only. A
 * "German" name equal to the scientific one is none (F-0067). The meta line is a string or a fragment that `metaParts` splits at
 * each " · ", so it breaks between its parts and never inside one (SG-TYPE-05).
 */
export function speciesLines(
  scientific: string,
  german: string | null,
  ...extras: MetaExtra[]
): SpeciesLines {
  const tail = tailOf(extras);
  if (germanNameOf(scientific, german) === null) {
    return {
      title: <i className={SCIENTIFIC}>{scientific}</i>,
      meta: tail === "" ? undefined : tail,
    };
  }
  return {
    title: german,
    meta: (
      <>
        <i className={SCIENTIFIC}>{scientific}</i>
        {tail === "" ? null : ` · ${tail}`}
      </>
    ),
  };
}

/**
 * The visible text of `speciesLines` as one string, the title and then the meta line, in that order: the part of an accessible name
 * that a row which adds a word to its text (the `label` of `ObjectRow`) must hold whole (WCAG 2.5.3, US-QS-32).
 */
export function speciesText(
  scientific: string,
  german: string | null,
  ...extras: MetaExtra[]
): string {
  const tail = tailOf(extras);
  const shown = germanNameOf(scientific, german);
  if (shown === null) return tail === "" ? scientific : `${scientific} ${tail}`;
  return `${shown} ${tail === "" ? scientific : `${scientific} · ${tail}`}`;
}

/** The family of a species as a keeper reads it: the German name, else the Latin one, else `null` (P-08: never invented). */
export function familyOf(
  familyGerman: string | null | undefined,
  familyLatin: string | null | undefined,
): string | null {
  if (familyGerman) return familyGerman;
  return familyLatin ? familyLatin : null;
}
