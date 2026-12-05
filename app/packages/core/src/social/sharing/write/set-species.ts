import { defineOperation, idField, ok, shape } from "../../../kernel";
import { SPECIMEN_STATUS_ARCHIVED } from "../../../collection";
import { SHARE_PRIVATE, type Share } from "../types";
import { photosField, shareField, type SetDependencies } from "./set";

/**
 * Bulk action "Share all specimens of this species" (US-SOZ-04, P-03): applies one decision to every active specimen of
 * the keeper's own with this species, in one transaction (all or nothing). Archived specimens are left out: they are
 * missing from every evaluation (US-BES-07). The answer says how many specimens the species has, so a species the keeper
 * has no specimen of is visible as 0 instead of a silent success (P-10). Withdrawing (`private`) works the same way.
 *
 * The photo choice stays per specimen (US-SOZ-14 SP-9): a specimen that is already shared keeps its
 * `Share_Photos` value, because the action does not write it again, and a specimen that becomes shared by the action starts
 * with the photo off. A bulk action never switches a photo on, so `photos` of the call is checked but changes nothing; only
 * `sharing.set` for one specimen does (P-05). Withdrawing drops the choice of every specimen it touches, as for one specimen.
 */
export const sharingSetSpecies = (deps: SetDependencies) =>
  defineOperation<
    { speciesId: string; share: Share; photos: boolean },
    { changed: number; share: Share }
  >({
    name: "sharing.set_species",
    schema: shape({
      speciesId: idField("speciesId"),
      share: shareField("share"),
      photos: photosField("photos"),
    }),
    run: async ({ userId }, input) => {
      const all = await deps.specimens.list(userId);
      const ids = all
        .filter((s) => s.speciesId === input.speciesId && s.status !== SPECIMEN_STATUS_ARCHIVED)
        .map((s) => s.id);
      if (input.share === SHARE_PRIVATE) {
        if (ids.length > 0) await deps.sharing.setMany(userId, ids, false, false);
      } else {
        const shared = new Set((await deps.sharing.list(userId)).map((r) => r.specimenId));
        const fresh = ids.filter((id) => !shared.has(id));
        // `shareMany` keeps a row that another tab shares with its photo meanwhile (US-SOZ-14 SP-9, P-10).
        if (fresh.length > 0) await deps.sharing.shareMany(userId, fresh);
      }
      return ok({ changed: ids.length, share: input.share });
    },
  });
