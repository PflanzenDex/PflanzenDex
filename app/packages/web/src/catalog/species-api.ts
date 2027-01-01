import type { FieldSource, Species, SpeciesHit, SpeciesSearchPage } from "@pflanzendex/core";
import { call, createWrite, type Response, type WriteOptions } from "../shared/data";

type FetchFn = typeof fetch;

/**
 * A species as the profile loads it: `reproposeAvailable` is true only for the creator's own rejected proposal, which
 * may be proposed again (US-BES-10); `fieldSources` names where each filled field comes from (US-POK-09). Older answers
 * carry neither.
 */
export type SpeciesView = Species & {
  /** Set when the address named a cultivar entry that was merged into this one (US-VAR-03). */
  readonly mergedFrom?: string;
  readonly reproposeAvailable?: boolean;
  readonly fieldSources?: readonly FieldSource[];
};

/**
 * One search of the catalog (FR-BES-24): the text and the filters go to the server, which answers one part. `after` is
 * the cursor of the part before (`next` of its answer), absent for the first part.
 */
export type SpeciesQuery = {
  text: string;
  difficulty?: number | null | undefined;
  own?: boolean | undefined;
  uncaught?: boolean | undefined;
  after?: string | undefined;
};

/** The address of a search: an unset filter sends nothing, the text and the cursor are encoded. */
function searchPath(query: SpeciesQuery): string {
  const parts = [`q=${encodeURIComponent(query.text)}`];
  if (query.difficulty != null) parts.push(`difficulty=${query.difficulty}`);
  if (query.own) parts.push("own=1");
  if (query.uncaught) parts.push("uncaught=1");
  if (query.after !== undefined) parts.push(`after=${encodeURIComponent(query.after)}`);
  return `/species?${parts.join("&")}`;
}

/**
 * One part of a search (FR-BES-24): the hits of the part, whether more species match, and the cursor of the next part
 * (`next`, `null` on the last). Species the account may see (approved and own proposals); an empty text lists all.
 */
export const searchSpeciesPage = (
  api: string,
  token: string,
  query: SpeciesQuery,
  fetchFn: FetchFn = fetch,
): Promise<Response<SpeciesSearchPage>> =>
  call<SpeciesSearchPage>(fetchFn, `${api}${searchPath(query)}`, token);

/** The hits of the first part of a search only (the add-plant flow, the wish and the onboarding read no more). */
export async function searchSpecies(
  api: string,
  token: string,
  text: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly SpeciesHit[]>> {
  const r = await searchSpeciesPage(api, token, { text }, fetchFn);
  return r.ok ? { ok: true, value: r.value.species } : r;
}

export const loadSpecies = (
  api: string,
  token: string,
  id: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<SpeciesView>> =>
  call<SpeciesView>(fetchFn, `${api}/species/${encodeURIComponent(id)}`, token);

/** Creates the proposal; the repeat-guard key is the caller's (`options.key`, US-QS-03). */
export async function propose(
  api: string,
  token: string,
  input: Record<string, unknown>,
  options: WriteOptions,
): Promise<Response<Species>> {
  const r = await createWrite(api, token, options)("POST", "/species", input);
  return r.ok ? { ok: true, value: r.value as Species } : r;
}

/**
 * Proposes the rejected species `target.id` again with the values in `target.input` (US-BES-10): the species keeps its id and
 * is a proposal again. The repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
export async function reproposeSpecies(
  api: string,
  token: string,
  target: { id: string; input: Record<string, unknown> },
  options: WriteOptions,
): Promise<Response<Species>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/species/${encodeURIComponent(target.id)}/repropose`,
    target.input,
  );
  return r.ok ? { ok: true, value: r.value as Species } : r;
}
