// Delivering a draft from the AI client (US-KI-09, US-KI-08): checks right, type, source, content and task, then stores.
import {
  appError,
  canonical,
  failed,
  idField,
  ok,
  orNull,
  shape,
  textField,
  type Result,
} from "../../kernel";
import type { AiDraft, DraftDependencies, DraftType, DraftTypes } from "../drafts";
import { mayCall, type AiRights } from "../rights";
import { checkClientText, checkKnownFields } from "./client-text";
import type { AiLogStore } from "../status";
import { TASK_DRAFT_TYPE, type AiTask, type TaskStore } from "../tasks/model";
import { CLIENT_WRITES } from "../writes/specs/write-specs";

export interface ProposeCall {
  readonly userId: string;
  readonly connectionId: string;
  readonly rights: AiRights;
  readonly input: unknown;
  readonly now: Date;
}

const envelope = shape({
  type: textField("type", { min: 1, max: 50 }),
  reference: orNull(textField("reference", { min: 1, max: 200 })),
  source: textField("source", { min: 1, max: 1000 }),
  taskId: orNull(idField("taskId")),
});

/** A change of the collection arises only through its write tool, which looks up the plant and checks it (US-KI-14). */
const TOOL_ONLY: ReadonlySet<string> = new Set(CLIENT_WRITES);

/**
 * The type a client may propose: an own entry of the registry (every object also has `constructor` and the like) that no
 * write tool owns. The write tools resolve the plant references (and stamp a watering's day) before they store a draft,
 * so such a type is refused like an unknown one (US-KI-14).
 */
const proposable = (types: DraftTypes, type: string) =>
  Object.hasOwn(types, type) && !TOOL_ONLY.has(type) ? types[type] : undefined;

const invalid = (field: string) =>
  failed(appError("input.invalid", { details: [{ field, code: "input.invalid" }] }));

/**
 * The task a draft belongs to (US-KI-08): the account's own, of the matching type and still to do; a finished task takes
 * further drafts only from the connection that finished it (several wish candidates). `null` without a task id.
 */
async function taskOf(
  tasks: TaskStore | undefined,
  call: ProposeCall,
  draftType: string,
  taskId: string | null,
): Promise<Result<AiTask | null>> {
  if (!taskId) return ok(null);
  const task = (await tasks?.find(call.userId, taskId, call.now)) ?? null;
  if (!task) return failed(appError("ai.task_not_found"));
  if (TASK_DRAFT_TYPE[task.type] !== draftType) return invalid("taskId");
  const todo = task.status === "open" || task.status === "in_progress";
  const mine = task.status === "done" && task.connectionId === call.connectionId;
  return todo || mine ? ok(task) : failed(appError("ai.task_closed"));
}

/** The first draft of a task completes it and is linked to it (US-KI-08); later drafts leave it as it is. */
async function completeTask(
  tasks: TaskStore | undefined,
  call: ProposeCall,
  task: AiTask | null,
  draftId: string,
): Promise<void> {
  if (!task || task.status === "done") return;
  const change = {
    from: ["open", "in_progress"],
    to: "done",
    connectionId: call.connectionId,
    draftId,
  } as const;
  await tasks?.transition(call.userId, task.id, change, call.now);
}

/**
 * The content to store: it passes the schema of the target operation, holds no field the type does not take (US-KI-09,
 * issue 3540), its text is readable and the type's own check passes (US-KI-11: no duplicate species). The delivered
 * content is stored as it is.
 */
async function contentOf(
  type: DraftType,
  userId: string,
  content: unknown,
): Promise<Result<unknown>> {
  const checked = type.schema(content);
  if (!checked.ok) return checked;
  const fields = checkKnownFields(content, checked.value, type.serverSet);
  if (!fields.ok) return fields;
  const readable = checkClientText(content as Readonly<Record<string, unknown>>);
  if (!readable.ok) return readable;
  const allowed = (await type.check?.(userId, content)) ?? ok(null);
  return allowed.ok ? ok(content) : allowed;
}

/**
 * Stores a draft from the client (KI-R3, KI-R8): the right "create drafts" is checked here again, the type must be
 * known and not a change of the collection (such a draft comes only from its write tool, US-KI-14), the source is
 * mandatory, and the content must pass the schema of the target operation and hold no field that operation does not
 * take (US-KI-09, issue 3540). Otherwise nothing is stored and the refusal names the fields. With a task id the first
 * draft completes the task. The call is logged with type only (P-10).
 */
export async function aiProposeDraft(
  deps: DraftDependencies & { readonly log: AiLogStore; readonly tasks?: TaskStore },
  call: ProposeCall,
): Promise<Result<{ draft: AiDraft; created: boolean }>> {
  if (!mayCall(call.rights, "propose_draft")) return failed(appError("ai.scope_insufficient"));
  const input = (call.input ?? {}) as Record<string, unknown>;
  const head = envelope(input);
  if (!head.ok) return head;
  const source = checkClientText({ source: head.value.source });
  if (!source.ok) return source;
  const type = proposable(deps.types, head.value.type);
  if (!type) return invalid("type");
  const content = await contentOf(type, call.userId, input["content"]);
  if (!content.ok) return content;
  const task = await taskOf(deps.tasks, call, head.value.type, head.value.taskId);
  if (!task.ok) return task;
  const stored = await deps.drafts.create(
    call.userId,
    {
      connectionId: call.connectionId,
      type: head.value.type,
      reference: head.value.reference,
      // The delivered content is stored: adopting runs the operation on the same input as the form.
      content: content.value,
      contentKey: canonical(content.value),
      source: head.value.source,
    },
    call.now,
  );
  await completeTask(deps.tasks, call, task.value, stored.draft.id);
  const effect = `draft: ${head.value.type}${stored.created ? "" : " (already open)"}${task.value ? " for a task" : ""}`;
  await deps.log.record(
    call.userId,
    { connectionId: call.connectionId, operation: "propose_draft", effect },
    call.now,
  );
  return ok(stored);
}
