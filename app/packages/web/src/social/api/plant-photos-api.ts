import { loadCardPage } from "@/collection";
import type { Response } from "../../shared/data";

type FetchFn = typeof fetch;

/** The cards are read this many at a time for the photos of the switch rows (the largest page the server allows). */
const PHOTO_PAGE_SIZE = 200;

/** The private address of the latest photo of each of the keeper's plants that has one, by specimen id (US-WAC-05). */
export type PlantPhotos = Readonly<Record<string, string>>;

/**
 * The keeper's own photos for the switch rows "Was Freunde sehen" (US-QS-32, SG-LIST-03): the address of the latest photo
 * of every plant, taken from the cards of the plants (`GET /specimens/cards`, the picture the plant's own row shows). It is
 * the keeper's own account, private plants too; nothing of it reaches a friend. A plant without a photo is missing from the
 * answer (P-08), and its row keeps the drawn placeholder. The pages are read to the end; a failed page fails the read.
 */
export async function loadPlantPhotos(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<PlantPhotos>> {
  const photos: Record<string, string> = {};
  let after: string | undefined;
  do {
    const page = await loadCardPage(
      api,
      token,
      { limit: PHOTO_PAGE_SIZE, ...(after === undefined ? {} : { after }) },
      fetchFn,
    );
    if (!page.ok) return page;
    for (const card of page.value.cards) if (card.photo) photos[card.id] = card.photo.url;
    after = page.value.next ?? undefined;
  } while (after !== undefined);
  return { ok: true, value: photos };
}
