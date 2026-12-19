import { isId } from "../../../kernel";
import { SPECIES_LIMITS, type SpeciesPosition, type SpeciesSearchOptions } from "../types";

// The parameters of the species search as the URL carries them (FR-BES-24): the filters difficulty, own and uncaught and
// the cursor of the next part. Checked here, so the API only maps a refusal to its answer; nothing is corrected.

/**
 * The cursor is opaque text for clients: the URI-encoded JSON of the Latin name and the ID of the last species of a part.
 * Only those two fields are read back, and the ID must be a UUID; anything else is no cursor of this search.
 */
export function encodeSpeciesCursor(position: SpeciesPosition): string {
  return encodeURIComponent(JSON.stringify({ latinName: position.latinName, id: position.id }));
}

/** The position of a cursor made by `encodeSpeciesCursor`; any other text, and a name with a NUL character, is `null`. */
export function decodeSpeciesCursor(text: string): SpeciesPosition | null {
  try {
    const value = JSON.parse(decodeURIComponent(text)) as {
      latinName?: unknown;
      id?: unknown;
    } | null;
    const latinName = value?.latinName;
    const id = value?.id;
    // PostgreSQL cannot store a NUL character, so such a cursor would end as a server error instead of a refusal.
    return typeof latinName === "string" &&
      typeof id === "string" &&
      isId(id) &&
      !latinName.includes("\u0000")
      ? { latinName, id: id.toLowerCase() }
      : null;
  } catch {
    // Not a URI-encoded JSON: the caller answers the refusal of the parameter, nothing is hidden (P-10).
    return null;
  }
}

/** The query parameters of the search as the URL carries them; an absent one is `undefined`. */
export interface SpeciesSearchParams {
  readonly difficulty?: string | undefined;
  readonly own?: string | undefined;
  readonly uncaught?: string | undefined;
  readonly after?: string | undefined;
}

export type SpeciesSearchField = "difficulty" | "own" | "uncaught" | "after";

export type SpeciesSearchParse =
  | { readonly ok: true; readonly options: SpeciesSearchOptions }
  | { readonly ok: false; readonly field: SpeciesSearchField };

/** The difficulty of the catalog (DM-BES-01) as one digit; `null` for anything else, also "03" and "1.0". */
function difficultyOf(text: string): number | null {
  const n = /^\d$/.test(text) ? Number(text) : 0;
  return n >= SPECIES_LIMITS.difficulty.min && n <= SPECIES_LIMITS.difficulty.max ? n : null;
}
const flagOf = (text: string): true | null => (text === "1" ? true : null);

/** `undefined` when the parameter is absent, `null` when it is present and refused, else the value. */
function read<T>(
  text: string | undefined,
  parse: (text: string) => T | null,
): T | null | undefined {
  return text === undefined ? undefined : parse(text);
}

/** Checks the parameters of the species search (FR-BES-24). A present parameter that is refused names its field. */
export function parseSpeciesSearchParams(params: SpeciesSearchParams): SpeciesSearchParse {
  const difficulty = read(params.difficulty, difficultyOf);
  const own = read(params.own, flagOf);
  const uncaught = read(params.uncaught, flagOf);
  const after = read(params.after, decodeSpeciesCursor);
  if (difficulty === null) return { ok: false, field: "difficulty" };
  if (own === null) return { ok: false, field: "own" };
  if (uncaught === null) return { ok: false, field: "uncaught" };
  if (after === null) return { ok: false, field: "after" };
  return { ok: true, options: { difficulty, own, uncaught, after } };
}
