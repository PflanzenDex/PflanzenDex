import { PATHS } from "./paths";

/** Where the wishlist lives now, and where the "to the wishlist" actions lead (US-POK-09, US-WUN-01). */
export const WISHLIST_MODE_ADDRESS = `${PATHS.collection}?view=wishlist`;
/** The pages of the wishes, pushed in the stack of the Sammlung: `/collection/wish/<id>` (US-QS-32, F-0163, SG-NAV-04). */
export const COLLECTION_WISH_BASE = `${PATHS.collection}/wish`;
/** The address of one wish: its page in the stack of the Sammlung, the id URI-encoded, at every width. */
export const wishAddress = (id: string, search = ""): string =>
  `${COLLECTION_WISH_BASE}/${encodeURIComponent(id)}${search}`;
/**
 * The ID of the wish whose page the path names (`/collection/wish/<id>`), decoded; `null` for any other path and for an id
 * that does not decode: the page then shows its state for no wish, never a raw segment as an id (SG-NAV-09).
 */
export function wishIdOfPath(pathname: string): string | null {
  const prefix = `${COLLECTION_WISH_BASE}/`;
  if (!pathname.startsWith(prefix)) return null;
  const id = pathname.slice(prefix.length).split("/")[0] ?? "";
  try {
    return id === "" ? null : decodeURIComponent(id);
  } catch {
    return null;
  }
}
/** The query parameter of the sub-page of the wishlist: `list=bought` or `list=discarded` (Q-109, F-0167). */
export const WISH_LIST_PARAM = "list";
export type WishSubPage = "bought" | "discarded";
/** The address of a sub-page of the wishlist: the bought or the discarded wishes, below the list of the Sammlung. */
export const wishSubPageAddress = (kind: WishSubPage): string =>
  `${WISHLIST_MODE_ADDRESS}&${WISH_LIST_PARAM}=${kind}`;

/** The mode of the list in the address, read from the address itself, so no literal of a status stands in a comparison. */
const LIST_MODE = new URL(WISHLIST_MODE_ADDRESS, "http://app.invalid").searchParams.get("view");
const SUB_PAGES = new Map<string, WishSubPage>([
  ["bought", "bought"],
  ["discarded", "discarded"],
]);
/** The sub-page that a value of the address names (`list=bought`, the old `sheet=bought`), or `null` for any other value. */
export const wishSubPageOf = (value: string | null): WishSubPage | null =>
  (value === null ? undefined : SUB_PAGES.get(value)) ?? null;

/**
 * Where an old address of the wishlist's layers leads (US-QS-32, F-0163, Q-109, Q-110): `?sheet=wish-<id>` to the page of
 * that wish, `?sheet=hints` to the list (the hints dissolved into it), `?sheet=bought` and `?sheet=discarded` to their
 * sub-pages. `null` for every other address. The redirect replaces the entry, so Back does not return to the old address.
 */
export function legacyWishAddress(pathname: string, search: string): string | null {
  if (pathname !== PATHS.collection) return null;
  const params = new URLSearchParams(search);
  if (params.get("view") !== LIST_MODE) return null;
  const sheet = params.get("sheet");
  if (sheet === "hints") return WISHLIST_MODE_ADDRESS;
  const sub = wishSubPageOf(sheet);
  if (sub) return wishSubPageAddress(sub);
  const id = /^wish-(.+)$/.exec(sheet ?? "")?.[1];
  return id ? wishAddress(id) : null;
}
