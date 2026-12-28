// The names the inbox shows for a drafted write of the care (US-KI-09, US-KI-14): the treatment a tick-off names, and where a
// confirmed care phase move takes each plant.
import type { AiDraft } from "../drafts";
import { COMPLETE_WRITE, MOVE_WRITE } from "./specs/care-write-specs";
import type { TreatmentItem, TreatmentPort } from "./treatment-ref";

export interface CareNameSource {
  readonly treatments: Pick<TreatmentPort, "findMany">;
  /** The target location of each plant with a care phase on the local calendar date `day`; `null` = unknown (US-PHA-03). */
  moveTargets(userId: string, day: string): Promise<ReadonlyMap<string, string | null>>;
}

type Drafts = readonly AiDraft[];
type Named = readonly { readonly id: string; readonly name: string }[];
type StoredId = (value: unknown) => string | undefined;

const contentOf = (draft: AiDraft) =>
  (draft.content ?? {}) as { id?: unknown; date?: unknown; specimenIds?: unknown };

/** The treatments the tick-offs of the list name, by id: one read for all of them (NFR-12), none without a tick-off. */
export async function draftedTreatments(
  source: CareNameSource,
  userId: string,
  drafts: Drafts,
  storedId: StoredId,
): Promise<ReadonlyMap<string, TreatmentItem>> {
  const held = drafts.filter((d) => d.type === COMPLETE_WRITE).map((d) => contentOf(d).id);
  const ids = [...new Set(held.flatMap((id) => storedId(id) ?? []))];
  const rows = ids.length > 0 ? await source.treatments.findMany(userId, ids) : [];
  return new Map(rows.map((t) => [t.id, t] as const));
}

/** Only an open move still has a target: where the plant went with a decided one, the phase of today does not say. */
const isOpenMove = (d: AiDraft) =>
  d.type === MOVE_WRITE && d.status === "open" && typeof contentOf(d).date === "string";

/**
 * The open moves with the target of each plant, in the order of the content: the one the operation derives for the draft's
 * day, so the keeper sees where the plants go before adopting it (KI-R3, FR-PHA-03).
 */
export async function withMoveTargets(
  source: CareNameSource & { locations(userId: string): Promise<Named> },
  userId: string,
  drafts: Drafts,
  storedId: StoredId,
): Promise<Drafts> {
  const days = [...new Set(drafts.filter(isOpenMove).map((d) => String(contentOf(d).date)))];
  if (days.length === 0) return drafts;
  const names = new Map((await source.locations(userId)).map((l) => [l.id, l.name] as const));
  const targets = new Map(
    await Promise.all(
      days.map(async (day) => [day, await source.moveTargets(userId, day)] as const),
    ),
  );
  return drafts.map((d) => {
    const { specimenIds, date } = contentOf(d);
    if (!isOpenMove(d) || !Array.isArray(specimenIds)) return d;
    const target = (id: unknown) => targets.get(String(date))?.get(storedId(id) ?? "") ?? "";
    return {
      ...d,
      targetNames: [...new Set(specimenIds)].map((id) => names.get(target(id)) ?? null),
    };
  });
}
