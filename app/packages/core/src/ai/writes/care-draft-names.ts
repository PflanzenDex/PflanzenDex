// The names the inbox shows for a drafted write of the care (US-KI-09, US-KI-14): the treatment a tick-off names, where a
// confirmed care phase move takes each plant, and the measurement a correction changes, as it stands now.
import type { AiDraft } from "../drafts";
import type { MeasurementItem } from "./refs/measurement-ref";
import type { TreatmentItem, TreatmentPort } from "./refs/treatment-ref";
import { COMPLETE_WRITE, CORRECT_WRITE, MOVE_WRITE } from "./specs/care-write-specs";

export interface CareNameSource {
  readonly treatments: Pick<TreatmentPort, "findMany">;
  /** The measurements of each named specimen of the account; a foreign specimen is missing (P-04). */
  measured(
    userId: string,
    specimenIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly MeasurementItem[]>>;
  /** The target location of each plant with a care phase on the local calendar date `day`; `null` = unknown (US-PHA-03). */
  moveTargets(userId: string, day: string): Promise<ReadonlyMap<string, string | null>>;
}

type Drafts = readonly AiDraft[];
type Named = readonly { readonly id: string; readonly name: string }[];
type StoredId = (value: unknown) => string | undefined;

const contentOf = (draft: AiDraft) =>
  (draft.content ?? {}) as {
    id?: unknown;
    date?: unknown;
    specimenIds?: unknown;
    specimenId?: unknown;
    measurementId?: unknown;
  };

/** Only an open correction still has a day and a value to replace: a decided one has written its own, or nothing. */
const isOpenCorrection = (d: AiDraft) => d.type === CORRECT_WRITE && d.status === "open";

/**
 * The open corrections with the day and the value their measurement has now, so the keeper sees what adopting replaces
 * (US-WAC-08, KI-R3); `null` = not at this plant of the account (P-04, P-08). One read for all of them (NFR-12).
 */
export async function withCorrected(
  source: Pick<CareNameSource, "measured">,
  userId: string,
  drafts: Drafts,
  storedId: StoredId,
): Promise<Drafts> {
  const held = drafts.filter(isOpenCorrection).map((d) => contentOf(d).specimenId);
  const ids = [...new Set(held.flatMap((id) => storedId(id) ?? []))];
  const rows = ids.length > 0 ? await source.measured(userId, ids) : null;
  return drafts.map((d) => {
    if (!isOpenCorrection(d)) return d;
    const { specimenId, measurementId } = contentOf(d);
    const own = rows?.get(storedId(specimenId) ?? "") ?? [];
    const found = own.find((m) => m.id === storedId(measurementId));
    return { ...d, measurement: found ? { date: found.date, value: found.value } : null };
  });
}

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
