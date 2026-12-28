// One write through the AI client (US-KI-14, US-KI-15, KI-R10): the references are resolved within the account,
// then the very operation of the app's form runs (FR-KI-14) with the same idempotency key, error codes and date rules.
// With the right "write" it runs at once; with "create drafts" only a draft of the same content arises and the answer
// names the right to request (step-up, US-KI-07). Every call is logged with ids and codes, never content (FR-KI-19).
import { appError, failed, ok, type Result, type Schema } from "../../kernel";
import type { AiDraft, DraftStore } from "../drafts";
import { checkClientText } from "../results/client-text";
import type { CollectionReadSource } from "../reads/types";
import { AI_SCOPES, mayCall, type AiRights } from "../rights";
import type { AiLogStore } from "../status";
import { resolveWrite } from "./resolve-write";
import { isLightWrite, type LightWrite } from "./specs/light-write-specs";
import type { SpecimenWrite } from "./specs/specimen-write-specs";
import type { CareWrite } from "./specs/care-write-specs";
import type { ClientWrite } from "./specs/write-specs";
import {
  dataFieldsOf,
  draftContentOf,
  targetsOf,
  watchWrite,
  type LastWateredPort,
} from "./write-state";
import type { TreatmentPort } from "./treatment-ref";

/**
 * How a write drafts whose input a draft must not hold as it is: a photo is processed and stored first, and the draft names it
 * (US-KI-14, QG-D3). Without it a draft holds the input itself.
 */
export interface DraftForm {
  /** The check of the content a draft stores; it runs again when the keeper adopts it. */
  readonly schema: Schema<unknown>;
  /** Prepares the content; `key` tells two drafts of the same content apart from two different ones. */
  readonly prepare: (
    userId: string,
    input: Readonly<Record<string, unknown>>,
  ) => Promise<
    Result<{ readonly content: Readonly<Record<string, unknown>>; readonly key: unknown }>
  >;
  readonly adopt: (userId: string, content: unknown, key: string) => Promise<Result<unknown>>;
  /** Gives up what `prepare` stored: the draft is adopted, discarded or a repeat of an open one. */
  readonly release: (userId: string, content: unknown) => Promise<void>;
}

/** The app's operation behind a write tool, bound to its idempotency store (P-03): the one the app route runs. */
export interface WriteRunner {
  /** `<domain>.<verb>` of the operation, e.g. `specimen.create`. */
  readonly name: string;
  readonly schema: Schema<unknown>;
  readonly run: (userId: string, input: unknown, key: string) => Promise<Result<unknown>>;
  readonly draft?: DraftForm;
}
export type SpecimenWriteSource = Readonly<Record<SpecimenWrite, WriteRunner>>;
export type LightWriteSource = Readonly<Record<LightWrite, WriteRunner>>;
export type CareWriteSource = Readonly<Record<CareWrite, WriteRunner>>;
export type ClientWriteSource = SpecimenWriteSource & CareWriteSource & LightWriteSource;

export interface WriteDependencies {
  readonly source: CollectionReadSource;
  readonly writes: ClientWriteSource;
  readonly drafts: DraftStore;
  readonly log: AiLogStore;
  /** The last watering per specimen, read before and after a watering (US-MON-05). */
  readonly watering: LastWateredPort;
  /** The treatments a reference can name and a tick-off shows before and after (US-BEH-03). */
  readonly treatments: TreatmentPort;
}

export interface WriteCall {
  readonly userId: string;
  readonly connectionId: string;
  readonly rights: AiRights;
  readonly now: Date;
  readonly input: unknown;
  readonly key: string;
}

export type WriteOutcome =
  | {
      readonly mode: "written";
      readonly operation: string;
      readonly result: unknown;
      /** What the write shows before and after; its shape depends on the write (write-state.ts, US-KI-14). */
      readonly before: unknown;
      readonly after: unknown;
      readonly dataFields: readonly string[];
    }
  | {
      readonly mode: "draft";
      readonly draft: AiDraft;
      readonly created: boolean;
      /** Writing needs this right; the keeper confirms it in the app (US-KI-07). */
      readonly stepUp: { readonly right: "write"; readonly scope: string };
    };

/** The source a draft of a write names in the inbox (shown to the keeper, German). */
const DRAFT_SOURCE = "Eingabe über den KI-Client";

/** Draft or write of one operation; the right "create drafts" is the least the route lets through. */
export async function aiClientWrite(
  deps: WriteDependencies,
  write: ClientWrite,
  call: WriteCall,
): Promise<Result<WriteOutcome>> {
  if (!mayCall(call.rights, "propose_draft")) return failed(appError("ai.scope_insufficient"));
  const runner = deps.writes[write];
  const record = (effect: string) =>
    deps.log.record(
      call.userId,
      { connectionId: call.connectionId, operation: write, effect },
      call.now,
    );
  const resolved = await resolveWrite(
    { source: deps.source, log: deps.log, treatments: deps.treatments },
    call.userId,
    write,
    call.input,
  );
  if (!resolved.ok) {
    await record(`refused: ${resolved.error.code}`);
    return resolved;
  }
  // The operation's own check before a draft is stored: a draft that adopting would refuse is no draft (US-KI-03).
  const checked = runner.schema(resolved.value.input);
  if (!checked.ok) {
    await record(`refused: ${checked.error.code}`);
    return checked;
  }
  const { input, targetId } = resolved.value;
  if (!mayCall(call.rights, write))
    return draftOf(
      deps,
      call,
      { write, content: draftContentOf(write, input, call.now), targetId },
      record,
    );
  const shown = await watchWrite(deps, call.userId, write, resolved.value);
  const done = await runner.run(call.userId, input, call.key);
  if (!done.ok) {
    await record(`refused: ${done.error.code}`);
    return done;
  }
  const { before, after } = await shown(done.value);
  const targets = targetsOf(write, input, done.value);
  await record(`written: ${runner.name}${targets.length ? ` ${targets.join(" ")}` : ""}`);
  return ok({
    mode: "written",
    operation: runner.name,
    result: done.value,
    before,
    after,
    dataFields: dataFieldsOf(write),
  });
}

/** A log entry names a drafted new entry by its kind: it has no id yet (FR-KI-19). */
const newEntry = (write: ClientWrite) => (isLightWrite(write) ? "new entry" : "new specimen");

/** With "create drafts" only: the resolved content becomes a draft the keeper adopts through the same operation. */
async function draftOf(
  deps: WriteDependencies,
  call: WriteCall,
  draft: {
    readonly write: ClientWrite;
    readonly content: Readonly<Record<string, unknown>>;
    readonly targetId: string | null;
  },
  record: (effect: string) => Promise<void>,
): Promise<Result<WriteOutcome>> {
  const { write, targetId } = draft;
  const form = deps.writes[write].draft;
  const prepared = form
    ? await form.prepare(call.userId, draft.content)
    : ok({ content: draft.content, key: draft.content });
  if (!prepared.ok) {
    await record(`refused: ${prepared.error.code}`);
    return prepared;
  }
  const { content, key } = prepared.value;
  const readable = checkClientText(content);
  if (!readable.ok) {
    await record(`refused: ${readable.error.code}`);
    return readable;
  }
  const stored = await deps.drafts.create(
    call.userId,
    {
      connectionId: call.connectionId,
      type: write,
      reference: targetId,
      content,
      contentKey: JSON.stringify([write, key]),
      source: DRAFT_SOURCE,
    },
    call.now,
  );
  if (!stored.created) await form?.release(call.userId, content);
  const targets = targetsOf(write, content, undefined).join(" ") || newEntry(write);
  await record(`draft${stored.created ? "" : " (already open)"}: ${targets}`);
  return ok({ mode: "draft", ...stored, stepUp: { right: "write", scope: AI_SCOPES.write } });
}
