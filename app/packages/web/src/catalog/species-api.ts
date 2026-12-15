import type { Species, SpeciesHit, SpeciesSearch } from "@pflanzendex/core";
import { call, createWrite, type Response, type WriteOptions } from "../shared/data";

type FetchFn = typeof fetch;

/**
 * A species as the profile loads it: `reproposeAvailable` is true only for the creator's own rejected proposal, which
 * may be proposed again (US-BES-10). Older answers carry no flag.
 */
export type SpeciesView = Species & { readonly reproposeAvailable?: boolean };

/**
 * The page of a search (FR-BES-24): the shown hits and whether more species match. Species the account may see
 * (approved and own proposals); an empty text lists all.
 */
export const searchSpeciesPage = (
  api: string,
  token: string,
  text: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<SpeciesSearch>> =>
  call<SpeciesSearch>(fetchFn, `${api}/species?q=${encodeURIComponent(text)}`, token);

/** The hits of a search only (the add-plant flow and the onboarding read no more). */
export async function searchSpecies(
  api: string,
  token: string,
  text: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<readonly SpeciesHit[]>> {
  const r = await searchSpeciesPage(api, token, text, fetchFn);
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
