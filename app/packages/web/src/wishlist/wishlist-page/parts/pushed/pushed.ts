import { useSearchParams } from "react-router";
import {
  WISH_LIST_PARAM,
  wishSubPageOf,
  type WishSubPage,
} from "@/shared/patterns/navigation/navigation/navigation";
import { useWishPageId } from "@/shared/patterns/navigation/pushed-page/pushed-page";

/** What the page shows beyond the list: the page of one wish, or the list of the bought or of the discarded wishes. */
export type Pushed = { wish: string; sub: null } | { wish: null; sub: WishSubPage };

/** Which page of the wishlist the address names: the page of a wish, the list of the bought or discarded wishes, or none. */
export function usePushed(): Pushed | null {
  const wish = useWishPageId();
  const [params] = useSearchParams();
  const sub = wishSubPageOf(params.get(WISH_LIST_PARAM));
  if (wish !== null) return { wish, sub: null };
  return sub ? { wish: null, sub } : null;
}
