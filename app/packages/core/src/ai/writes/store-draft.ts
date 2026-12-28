// Storing the draft of a write (US-KI-14, US-KI-09): one open draft per content.
import type { DraftStore } from "../drafts";

type Entry = Parameters<DraftStore["create"]>[1];

/** The source a draft of a write names in the inbox (shown to the keeper, German). */
const DRAFT_SOURCE = "Eingabe über den KI-Client";

/**
 * Stores the draft. An expired one still holds its key in the store, so the same content would get that draft back, which
 * nobody can adopt. With `renews` (a photo, a judgement of the AI) the key then names the expired draft too, and a new draft arises (P-10). Every
 * other draft waits for issue 3405.
 */
export async function storeDraft(
  drafts: DraftStore,
  call: { readonly userId: string; readonly connectionId: string; readonly now: Date },
  entry: Pick<Entry, "type" | "reference" | "content">,
  key: { readonly parts: readonly unknown[]; readonly renews: boolean },
): ReturnType<DraftStore["create"]> {
  const contentKey = JSON.stringify(key.parts);
  const { userId, connectionId, now } = call;
  const draft = { ...entry, connectionId, contentKey, source: DRAFT_SOURCE };
  const stored = await drafts.create(userId, draft, now);
  // The store answers an open draft or one that expired while it was open.
  if (!key.renews || stored.draft.status === "open") return stored;
  return storeDraft(drafts, call, entry, { ...key, parts: [...key.parts, stored.draft.id] });
}
