import { withoutLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";

/**
 * The address part that holds the text the keeper typed to search: the catalog search of "Entdecken" and the search of the
 * browse of the Sammlung. A stored place keeps no search text (owner decision 2026-12-15, issue 2932), so a start opens the
 * page without the old search.
 */
export const SEARCH_TEXT_PARAM = "q";

/**
 * The search a stored place keeps (SG-SYS-02, US-QS-32): the address without an open layer and without the search text. The
 * other parts stay as they are: the mode, the filter and the sorting.
 */
export function placeSearch(search: string): string {
  const params = new URLSearchParams(withoutLayer(search));
  params.delete(SEARCH_TEXT_PARAM);
  const text = params.toString();
  return text ? `?${text}` : "";
}
