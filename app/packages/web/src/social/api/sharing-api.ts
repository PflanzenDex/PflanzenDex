import { createWrite, type Response, type WriteOptions } from "../../shared/data";

// The writes of the keeper's own sharing (US-SOZ-04, US-SOZ-14). `friends-api.ts` re-exports them, so its importers keep
// their paths; the module is split only to stay under the file size limit.

/** What `PUT /sharing/specimens/:id` stored: the share and the photo choice (`photos` is off for a private specimen). */
export type SpecimenSharing = { share: "private" | "friends"; photos: boolean };

/**
 * Shares or withdraws one specimen (US-SOZ-04); private is the default. With `photos` the write also sets `Share_Photos`
 * (US-SOZ-14 SP-2, owner decision d-208): the body then names the choice, and without it the core operation starts the
 * photo off (SP-1). The photo switch sends `share: true` with the new `photos`, so it keeps the share and changes the photo.
 */
export async function setSpecimenSharing(
  api: string,
  token: string,
  target: { specimenId: string; share: boolean; photos?: boolean },
  options: WriteOptions,
): Promise<Response<SpecimenSharing>> {
  const r = await createWrite(api, token, options)(
    "PUT",
    `/sharing/specimens/${encodeURIComponent(target.specimenId)}`,
    {
      share: target.share ? "friends" : "private",
      ...(target.photos === undefined ? {} : { photos: target.photos }),
    },
  );
  return r.ok ? { ok: true, value: r.value as SpecimenSharing } : r;
}

/**
 * Switches the photo choice of a plant that is shared already (US-SOZ-14 SP-2): `PUT /sharing/specimens/:id/photos`
 * changes `Share_Photos` only and never shares. A plant that is not shared any more is refused with `sharing.not_shared`,
 * so a stale tab cannot share a withdrawn plant again.
 */
export async function setSpecimenPhotos(
  api: string,
  token: string,
  target: { specimenId: string; photos: boolean },
  options: WriteOptions,
): Promise<Response<SpecimenSharing>> {
  const r = await createWrite(api, token, options)(
    "PUT",
    `/sharing/specimens/${encodeURIComponent(target.specimenId)}/photos`,
    { photos: target.photos },
  );
  return r.ok ? { ok: true, value: r.value as SpecimenSharing } : r;
}

/**
 * Shares or withdraws every active specimen of a species (US-SOZ-04); the answer says how many were touched. The photo
 * choice is not part of it: a plant that is shared already keeps its choice and a new share starts with the photo off
 * (US-SOZ-14 SP-9, owner decision d-209).
 */
export async function setSpeciesSharing(
  api: string,
  token: string,
  target: { speciesId: string; share: boolean },
  options: WriteOptions,
): Promise<Response<{ changed: number }>> {
  const r = await createWrite(api, token, options)(
    "PUT",
    `/sharing/species/${encodeURIComponent(target.speciesId)}`,
    { share: target.share ? "friends" : "private" },
  );
  return r.ok ? { ok: true, value: r.value as { changed: number } } : r;
}
