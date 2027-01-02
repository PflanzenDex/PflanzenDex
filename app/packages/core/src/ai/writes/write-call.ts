// One write through the AI client (US-KI-14, US-KI-15, KI-R10): the references are resolved within the account,
// then the very operation of the app's form runs (FR-KI-14) with the same idempotency key, error codes and date rules.
// With the right "write" it runs at once; with "create drafts" only a draft of the same content arises and the answer
// names the right to request (step-up, US-KI-07). A value the client declares as judged by the AI is a draft with either
// right (KI-R3, US-KI-14). Every call is logged with ids and codes, never content (FR-KI-19).
import { appError, failed, ok, type Result } from "../../kernel";
import type { AiDraft, DraftStore } from "../drafts";
import { checkClientText } from "../results/client-text";
import type { CollectionReadSource } from "../reads/types";
import { AI_SCOPES, mayCall, type AiRights } from "../rights";
import type { AiLogStore } from "../status";
import { resolveWrite } from "./resolve-write";
import { isLightWrite } from "./specs/light-write-specs";
import { WRITE_SPECS, type ClientWrite } from "./specs/write-specs";
import { storeDraft } from "./store-draft";
import {
  dataFieldsOf,
  draftContentOf,
  targetsOf,
  watchWrite,
  type LastWateredPort,
} from "./write-state";
import type { TreatmentPort } from "./refs/treatment-ref";
import { preparedDraft, type ClientWriteSource } from "./write-runner";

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
      /** The draft counts only after the keeper adopts it in the app (US-KI-09). */
      readonly waitsFor: "keeper";
      /**
       * Writing needs this right; the keeper confirms it in the app (US-KI-07). Missing when the AI judged a value: such a
       * call is a draft with every right, so there is none to ask for (US-KI-14).
       */
      readonly stepUp?: { readonly right: "write"; readonly scope: string };
    };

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
  const judged = isJudged(write, input);
  if (judged || !mayCall(call.rights, write)) {
    const content = draftContentOf(write, input, call.now);
    return draftOf(deps, call, { write, content, targetId, judged }, record);
  }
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

/** Whether the client declared that the AI judged a value of this call itself (US-KI-14). */
function isJudged(write: ClientWrite, input: Readonly<Record<string, unknown>>): boolean {
  const { judged } = WRITE_SPECS[write];
  return judged !== undefined && input[judged] === true;
}

/** A log entry names a drafted new entry by its kind: it has no id yet (FR-KI-19). */
const newEntry = (write: ClientWrite) => (isLightWrite(write) ? "new entry" : "new specimen");

/** With "create drafts" only, or for a judgement of the AI: the resolved content becomes a draft the keeper adopts through the same operation. */
async function draftOf(
  deps: WriteDependencies,
  call: WriteCall,
  draft: {
    readonly write: ClientWrite;
    readonly content: Readonly<Record<string, unknown>>;
    readonly targetId: string | null;
    readonly judged: boolean;
  },
  record: (effect: string) => Promise<void>,
): Promise<Result<WriteOutcome>> {
  const { write, targetId, judged } = draft;
  const form = deps.writes[write].draft;
  const prepared = await preparedDraft(deps.writes[write], call.userId, {
    content: draft.content,
    check: judged || WRITE_SPECS[write].checksDraft === true,
  });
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
  const entry = { type: write, reference: targetId, content };
  const stored = await storeDraft(deps.drafts, call, entry, {
    parts: [write, key],
    renews: !!form || judged,
  });
  if (!stored.created) await form?.release(call.userId, content);
  const targets = targetsOf(write, content, undefined).join(" ") || newEntry(write);
  await record(`draft${stored.created ? "" : " (already open)"}: ${targets}`);
  const stepUp = judged ? {} : { stepUp: { right: "write", scope: AI_SCOPES.write } as const };
  return ok({ mode: "draft", ...stored, waitsFor: "keeper", ...stepUp });
}
