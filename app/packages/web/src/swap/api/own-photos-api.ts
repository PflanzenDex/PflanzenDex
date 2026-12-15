import { loadCardPage } from "@/collection";
import type { Response } from "../../shared/data";

type FetchFn = typeof fetch;

/** The cards are read this many at a time (the largest page the server allows). */
const PAGE_SIZE = 200;

/**
 * The private address of the newest own photo of each plant that has one, by specimen id (US-QS-32, SG-LIST-03, #2050): the
 * thumbnails of the keeper's own offers. It is the keeper's own account; nothing of it reaches a friend. A plant without a
 * photo is missing from the answer (P-08), and its row keeps the drawn placeholder (SG-PHOTO-02). The pages are read to the
 * end; a failed page fails the read.
 */
export async function loadOfferPhotos(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<Readonly<Record<string, string>>>> {
  const photos: Record<string, string> = {};
  let after: string | undefined;
  do {
    const page = await loadCardPage(
      api,
      token,
      { limit: PAGE_SIZE, ...(after === undefined ? {} : { after }) },
      fetchFn,
    );
    if (!page.ok) return page;
    for (const card of page.value.cards) if (card.photo) photos[card.id] = card.photo.url;
    after = page.value.next ?? undefined;
  } while (after !== undefined);
  return { ok: true, value: photos };
}
