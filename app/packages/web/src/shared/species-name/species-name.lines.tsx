import type { ReactNode } from "react";
import { familyName } from "@pflanzendex/core";
import { germanNameOf, SCIENTIFIC } from "./species-name";

/** One further part of a meta line; an empty or missing one is left out, so no gap and no stray dot shows (P-08, P-10). */
export type MetaExtra = string | null | undefined | false;

/** The title and the meta line of a species row, ready for `ObjectRow` (`undefined` meta: no meta line). */
export interface SpeciesLines {
  title: ReactNode;
  meta: ReactNode;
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
  const rest = extras.filter((part): part is string => typeof part === "string" && part !== "");
  const tail = rest.join(" · ");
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

/** The family of a species as a keeper reads it: the German name, else the Latin one, else `null` (the one rule of core). */
export const familyOf = familyName;

/**
 * The family where both of its names are shown (F-0222, issue 1985): `name` as everywhere, and `scientific` for the meta line
 * below it, the scientific name in italics; `undefined` without a second name. Never both on one line, never in brackets.
 */
export function familyLines(
  familyGerman: string | null | undefined,
  familyLatin: string | null | undefined,
): { name: string | null; scientific: ReactNode } {
  const second = familyLatin && germanNameOf(familyLatin, familyGerman ?? null) !== null;
  return {
    name: familyName(familyGerman, familyLatin),
    scientific: second ? <i className={SCIENTIFIC}>{familyLatin}</i> : undefined,
  };
}

/**
 * `speciesLines` for a species whose scientific name may be unknown (a swap side, a friend's offer, the swap history): the
 * German name, else `unknown`, is then the title, and the meta line holds the `extras` only; nothing is invented (P-08).
 */
export function speciesLinesOr(
  unknown: string,
  scientific: string | null,
  german: string | null,
  ...extras: MetaExtra[]
): SpeciesLines {
  if (scientific) return speciesLines(scientific, german, ...extras);
  const rest = extras.filter((part): part is string => typeof part === "string" && part !== "");
  return { title: german ?? unknown, meta: rest.length === 0 ? undefined : rest.join(" · ") };
}
