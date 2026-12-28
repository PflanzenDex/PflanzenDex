// The picture of a drafted measurement photo for the keeper (US-KI-14, KI-R3): the inbox shows what adopting attaches. Only
// the own account's draft is found (P-04), and the picture is there as long as the draft is open.
import { appError, failed, idField, photoSize, type PhotoSize, type Result } from "../../kernel";
import type { DraftStore } from "../drafts";
import { PHOTO_WRITE } from "../writes/specs/care-write-specs";
import type { PhotoFile } from "./photo";

/** Port: a stored image of the account by its object name (the media module behind the app's wiring). */
export type DraftImages = (
  userId: string,
  name: string,
  size: PhotoSize,
) => Promise<Result<PhotoFile>>;

const checkId = idField("id");

export async function aiDraftPhoto(
  deps: { readonly drafts: Pick<DraftStore, "find">; readonly images: DraftImages },
  call: {
    readonly userId: string;
    readonly id: string;
    readonly sizes: readonly string[];
    readonly now: Date;
  },
): Promise<Result<PhotoFile>> {
  const size = photoSize(call.sizes);
  if (!size.ok) return size;
  const id = checkId(call.id);
  const draft = typeof id === "string" ? await deps.drafts.find(call.userId, id, call.now) : null;
  if (!draft) return failed(appError("ai.draft_not_found"));
  const { photo } = (draft.content ?? {}) as { photo?: unknown };
  return draft.type === PHOTO_WRITE && draft.status === "open" && typeof photo === "string"
    ? deps.images(call.userId, photo, size.value)
    : failed(appError("media.not_found"));
}
