// The picture an open draft would attach to a measurement (US-KI-14, KI-R3): the keeper sees it before adopting it.
import { PHOTO_WRITE } from "@pflanzendex/core";
import { useStoredPhoto, type PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../ai.de.json";
import type { AiDraftRow } from "../api/connections-api";

const ui = texts(table);

/** A picture that cannot be loaded says so (P-10): the keeper would otherwise adopt it unseen. */
export function DraftPhoto({ api, token, row }: PhotoAccess & { readonly row: AiDraftRow }) {
  const waits = row.type === PHOTO_WRITE && row.status === "open";
  const state = useStoredPhoto({ api, token }, waits ? `/ai/drafts/${row.id}/photo` : undefined);
  if (!waits || state === null) return null;
  if (typeof state !== "string") return <p className="m-0 text-sm">{ui("drafts.photo.failed")}</p>;
  return (
    <img
      src={state}
      alt={ui("drafts.photo.alt")}
      className="max-h-40 w-auto max-w-full self-start rounded-lg object-contain"
    />
  );
}
