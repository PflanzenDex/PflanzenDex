import {
  appError,
  defineOperation,
  described,
  failed,
  idField,
  ok,
  shape,
  type ErrorDetail,
} from "../../../kernel";
import { isArchived, ownSpecimen, type SetDependencies } from "./set";

/** The photo choice is required here: a switch always says on or off (US-SOZ-14 SP-2). */
const photoChoiceField = (field: string) =>
  described(
    (value: unknown): boolean | ErrorDetail =>
      typeof value === "boolean" ? value : ({ field, code: "input.invalid" } as ErrorDetail),
    { type: "boolean" },
  );

/**
 * Switches `Share_Photos` of one plant that is shared already (US-SOZ-14 SP-2, P-03): the share stays, only the photo
 * choice changes. A plant that is not shared is `sharing.not_shared` and nothing is written, so a stale tab cannot share
 * a withdrawn plant again. A foreign or unknown plant is `specimen.not_found` (P-04), as in `sharing.set`. Only the
 * keeper's own plant can be shared, so a photo cannot be switched on for an archived plant (`specimen.archived`); it can
 * be switched off, as a withdrawal works for archived plants. The check and the write are one statement
 * (`SharingStore.setPhotos`).
 */
export const sharingSetPhotos = (deps: SetDependencies) =>
  defineOperation<{ specimenId: string; photos: boolean }, { share: "friends"; photos: boolean }>({
    name: "sharing.set_photos",
    schema: shape({
      specimenId: idField("specimenId"),
      photos: photoChoiceField("photos"),
    }),
    run: async ({ userId }, input) => {
      const found = await ownSpecimen(deps.specimens, userId, input.specimenId);
      if (!found.ok) return found;
      const specimen = found.value;
      if (input.photos && isArchived(specimen)) return failed(appError("specimen.archived"));
      const changed = await deps.sharing.setPhotos(userId, specimen.id, input.photos);
      if (!changed) return failed(appError("sharing.not_shared"));
      return ok({ share: "friends", photos: input.photos });
    },
  });
