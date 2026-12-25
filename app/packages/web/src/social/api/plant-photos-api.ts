import { loadCardPage } from "@/collection";
import type { Response } from "../../shared/data";

type FetchFn = typeof fetch;

/** The cards are read this many at a time for the photos of the switch rows (the largest page the server allows). */
const PHOTO_PAGE_SIZE = 200;

/** What a row of "Was Freunde sehen" tells of a plant besides its name: the species and the place, `null` = unknown (P-08). */
export type PlantFacts = {
  readonly speciesName: string | null;
  /** The scientific name, italic where it is the name shown (SG-TYPE-06); absent on a card from before it. */
  readonly speciesLatinName?: string | null;
  readonly location: string | null;
};

/**
 * The keeper's own cards for the rows of "Was Freunde sehen": the private address of the latest photo of each plant that has
 * one (US-WAC-05), and the facts of every plant, both by specimen id.
 */
export type PlantCards = {
  readonly photos: Readonly<Record<string, string>>;
  readonly facts: Readonly<Record<string, PlantFacts>>;
};

/**
 * The keeper's own photos and facts for the rows "Was Freunde sehen" (US-QS-32, SG-LIST-03): the address of the latest photo
 * of every plant and its species and place, taken from the cards of the plants (`GET /specimens/cards`, the picture the plant's own row shows). It is
 * the keeper's own account, private plants too; nothing of it reaches a friend. A plant without a photo is missing from the
 * answer (P-08), and its row keeps the drawn placeholder. The pages are read to the end; a failed page fails the read.
 */
export async function loadPlantPhotos(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<PlantCards>> {
  const photos: Record<string, string> = {};
  const facts: Record<string, PlantFacts> = {};
  let after: string | undefined;
  do {
    const page = await loadCardPage(
      api,
      token,
      { limit: PHOTO_PAGE_SIZE, ...(after === undefined ? {} : { after }) },
      fetchFn,
    );
    if (!page.ok) return page;
    for (const card of page.value.cards) {
      if (card.photo) photos[card.id] = card.photo.url;
      const { speciesName, speciesLatinName = null, location } = card;
      facts[card.id] = { speciesName, speciesLatinName, location };
    }
    after = page.value.next ?? undefined;
  } while (after !== undefined);
  return { ok: true, value: { photos, facts } };
}
