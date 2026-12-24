import { PATHS } from "./paths";

/** The species pages of the catalog, pushed in the stack of "Entdecken": `/discover/species/<id>` (US-QS-32, SG-NAV-04). */
export const PROFILE_BASE = `${PATHS.discover}/species`;
/** The same pages in the stack of the Sammlung: `/collection/species/<id>`. */
export const COLLECTION_PROFILE_BASE = `${PATHS.collection}/species`;
export const profileAddress = (id: string) => `${PROFILE_BASE}/${encodeURIComponent(id)}`;

const COMPARISON_LAYER = /^compare-(.+)$/;

/**
 * Where the old address of a species of the comparison leads (`/collection?view=species&sort=difficulty&sheet=compare-<id>`,
 * US-BES-05): the page of the species, with the order of the list kept beside it; `null` for every other address.
 */
export function legacyComparisonAddress(pathname: string, search: string): string | null {
  if (pathname !== PATHS.collection) return null;
  const params = new URLSearchParams(search);
  const id = COMPARISON_LAYER.exec(params.get("sheet") ?? "")?.[1];
  if (!id) return null;
  params.delete("sheet");
  const list = params.toString();
  return `${COLLECTION_PROFILE_BASE}/${encodeURIComponent(id)}${list ? `?${list}` : ""}`;
}
