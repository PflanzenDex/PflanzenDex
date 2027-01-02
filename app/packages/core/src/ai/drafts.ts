// Drafts of the AI client (US-KI-09, DM-KI-03, KI-R3): content results are proposals. The client delivers them with the
// right "create drafts"; nothing counts until the keeper adopts it, and adopting runs through the same validating
// operation as the form (KI-R1, P-03). Incomplete content is never stored (US-KI-03).
import {
  appError,
  defineOperation,
  failed,
  idField,
  ok,
  shape,
  type Result,
  type Schema,
} from "../kernel";
import {
  withDecisionPreviews,
  type DecisionPreview,
  type DecisionPreviewSource,
} from "./results/decision-preview";
import { withDraftNames, type DraftNameSource } from "./writes/draft-names";

export type DraftStatus = "open" | "adopted" | "discarded" | "expired";

export interface AiDraft {
  readonly id: string;
  readonly connectionId: string;
  readonly clientName: string;
  readonly type: string;
  readonly reference: string | null;
  readonly content: unknown;
  readonly source: string;
  readonly status: DraftStatus;
  readonly createdAt: string;
  readonly decidedAt: string | null;
  /**
   * Only in the inbox, only for a draft that changes a plant: its current name (a watering: the first of the watered
   * ones); `null` = unknown (P-08).
   */
  readonly plantName?: string | null;
  /** Only in the inbox, only for a drafted new plant: the name of its species; `null` = unknown (P-08). */
  readonly speciesName?: string | null;
  /** With `speciesName`: the scientific name, so a client sets a name that is that name in italics (SG-TYPE-06). */
  readonly speciesLatinName?: string | null;
  /** Only in the inbox, only for a draft that changes a location or light zone: its current name; `null` = unknown (P-08). */
  readonly placeName?: string | null;
  /** Only in the inbox, only for a draft that gives a light zone: the name of that zone; `null` = unknown (P-08). */
  readonly lightZoneName?: string | null;
  /** Only in the inbox, only for a draft that gives a plant a location: its name; `null` = unknown (P-08). */
  readonly locationName?: string | null;
  /** Only in the inbox, only for a repot that names a pot: the pot's name; `null` = unknown (P-08). */
  readonly potName?: string | null;
  /**
   * Only in the inbox, only for a draft that lists plants: the name of every watered, treated or moved plant (each once),
   * or of the existing plants that get a marker with a new one, in the order of the content; `null` = unknown (P-08).
   */
  readonly plantNames?: readonly (string | null)[];
  /** Only in the inbox, only for a drafted tick-off: the treatment it ticks off; `null` = unknown (P-08). */
  readonly treatment?: {
    readonly reason: string;
    readonly agent: string | null;
    readonly dueAt: string;
    /** Set when the treatment is ticked off already: adopting keeps this day (KI-R3). */
    readonly doneAt: string | null;
  } | null;
  /** Only in the inbox, only for an open care phase move: where each plant of `plantNames` goes; `null` = unknown (P-08). */
  readonly targetNames?: readonly (string | null)[];
  /**
   * Only in the inbox, only for a photo assessment or an open correction: the measurement it judges, or the one it changes as
   * it stands now; `null` = unknown (P-08).
   */
  readonly measurement?: { readonly date: string; readonly value: number } | null;
  /**
   * Only in the inbox, only for an open new plant without a location: the name of the one adopting gives it today; `null` =
   * it stays unknown (US-BES-02, P-08).
   */
  readonly addedLocationName?: string | null;
  /** Only in the inbox, only for an open Discover draft: what adopting it writes today (issue 3450). */
  readonly decisionPreview?: DecisionPreview;
}

/** A kind of draft: the schema of the target operation and the way to adopt it through that operation. */
export interface DraftType {
  readonly schema: Schema<unknown>;
  /** Runs the validating operation of the form as the keeper; the key makes a repeat write once. */
  readonly adopt: (userId: string, content: unknown, key: string) => Promise<Result<unknown>>;
  /**
   * A refusal the operation would give anyway, checked before the draft is stored (species: `species.duplicate` with
   * the existing species, US-KI-11), so the client learns it at once instead of the keeper on adoption.
   */
  readonly check?: (userId: string, content: unknown) => Promise<Result<unknown>>;
  /** Gives up what the stored content names outside the draft, once it is adopted or discarded (a photo, US-KI-14). */
  readonly release?: (userId: string, content: unknown) => Promise<void>;
  /** Fields the server sets itself (US-KI-09); a client that delivers one is refused like an unknown field. */
  readonly serverSet?: readonly string[];
}
export type DraftTypes = Readonly<Record<string, DraftType>>;

/** Port: drafts of the own account only (P-04). */
export interface DraftStore {
  /** `created: false` returns the already open draft with the same content; an expired one never blocks a new one. */
  create(
    userId: string,
    draft: {
      connectionId: string;
      type: string;
      reference: string | null;
      content: unknown;
      contentKey: string;
      source: string;
    },
    now: Date,
  ): Promise<{ draft: AiDraft; created: boolean }>;
  /** Newest first; open drafts older than `DRAFT_EXPIRY_DAYS` come back as `expired`. */
  list(userId: string, now: Date): Promise<readonly AiDraft[]>;
  find(userId: string, id: string, now: Date): Promise<AiDraft | null>;
  /** Moves an open, not expired draft to the status; `false` if it is not open any more. */
  decide(
    userId: string,
    id: string,
    status: "adopted" | "discarded" | "open",
    now: Date,
  ): Promise<boolean>;
}

export interface DraftDependencies {
  readonly drafts: DraftStore;
  readonly types: DraftTypes;
}

/** An open draft expires after 14 days (assumption, DM-KI-03). */
export const DRAFT_EXPIRY_DAYS = 14;

/**
 * The drafts of the account for the inbox, newest first, with the connection that delivered them (US-KI-09). With the
 * account's collection as a source, a draft that changes a plant also carries the plant's name (issues 3208, 3233) and a
 * drafted new plant the name of its species (`withDraftNames`, P-04), the locations,
 * light zones and pots a draft changes or sets their names (US-KI-15, issue 3407). With previews, an open Discover draft
 * carries what adopting it writes (issue 3450). Only the keeper's inbox asks for them: they hold account texts the list of
 * the AI client would not mark as data, so the dependency has its own name and no spread of the ports supplies it.
 */
export async function aiDrafts(
  deps: Pick<DraftDependencies, "drafts"> & {
    readonly plants?: DraftNameSource;
    readonly decisionPreviews?: DecisionPreviewSource;
  },
  userId: string,
  now: Date,
): Promise<readonly AiDraft[]> {
  const drafts = await deps.drafts.list(userId, now);
  const named = deps.plants ? await withDraftNames(deps.plants, userId, drafts) : drafts;
  const { decisionPreviews } = deps;
  return decisionPreviews ? withDecisionPreviews(decisionPreviews, userId, named) : named;
}

const decision = shape({ id: idField("id") });

/**
 * Adopts a draft (US-KI-09): the content, or the keeper's changed content, runs through the validating operation of the
 * form. A draft is never adopted automatically. If the operation refuses (for example a duplicate name), the draft
 * stays open and the refusal is returned unchanged.
 */
export const aiAdoptDraft = (deps: DraftDependencies, now: () => Date = () => new Date()) =>
  defineOperation({
    name: "ai.adopt_draft",
    schema: (input: unknown) => {
      const r = decision(input);
      return r.ok ? ok({ ...r.value, changes: (input as { content?: unknown }).content }) : r;
    },
    run: async ({ userId }, input) => {
      const draft = await deps.drafts.find(userId, input.id, now());
      if (!draft) return failed(appError("ai.draft_not_found"));
      const type = deps.types[draft.type];
      if (!type || draft.status !== "open") return failed(appError("ai.draft_closed"));
      const raw = input.changes === undefined ? draft.content : input.changes;
      const content = type.schema(raw);
      if (!content.ok) return content;
      if (!(await deps.drafts.decide(userId, draft.id, "adopted", now())))
        return failed(appError("ai.draft_closed"));
      const done = await type.adopt(userId, raw, `ai-draft:${draft.id}`);
      if (!done.ok) {
        await deps.drafts.decide(userId, draft.id, "open", now());
        return done;
      }
      // The stored content, never the keeper's changed one: only the server names what is given up.
      await type.release?.(userId, draft.content);
      return ok({ id: draft.id, status: "adopted" as const, result: done.value });
    },
  });

/** Discards a draft; it stays viewable as discarded (US-KI-09). */
export const aiDiscardDraft = (deps: DraftDependencies, now: () => Date = () => new Date()) =>
  defineOperation({
    name: "ai.discard_draft",
    schema: decision,
    run: async ({ userId }, input) => {
      const draft = await deps.drafts.find(userId, input.id, now());
      if (!draft) return failed(appError("ai.draft_not_found"));
      if (!(await deps.drafts.decide(userId, draft.id, "discarded", now())))
        return failed(appError("ai.draft_closed"));
      await deps.types[draft.type]?.release?.(userId, draft.content);
      return ok({ id: draft.id, status: "discarded" as const });
    },
  });
