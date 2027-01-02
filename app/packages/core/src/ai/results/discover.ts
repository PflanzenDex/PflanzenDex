// Discover through the AI client (US-ENT-08): the client reads the same suggestions as the view (order and reasons are
// computed by the code, KI-R1, KI-R2) and sends "Yes" or "No" like the swipe buttons. With the right "write" the decision
// runs at once through `discover.decide`, with "create drafts" it arrives as a draft the keeper adopts (KI-R3, KI-R8).
import { appError, failed, MATCH_ANSWER_LATER, ok, type Result } from "../../kernel";
import type { AiDraft, DraftStore } from "../drafts";
import { mayCall, type AiRights } from "../rights";
import type { AiLogStore } from "../status";
import { checkClientText } from "./client-text";
import type { DecisionPreviewSource } from "./decision-preview";

/**
 * The stream request as the route has read and checked it (US-ENT-12): the page size and the Latin names of the cards
 * the client holds, in stack order. The structure matches the `StreamRequest` of the module `discover` (the port does
 * not import it).
 */
export interface DiscoverStreamOptions {
  readonly limit: number;
  readonly hold: readonly string[];
  readonly zone?: number;
}

/** The discover operations behind a port, so `ai` does not depend on the module `discover`. */
export interface DiscoverSource extends DecisionPreviewSource {
  suggestions(
    userId: string,
    timeZone: string,
    options: { deck: number; zone?: number },
  ): Promise<unknown>;
  /** One page of the continuous stream (US-ENT-12), for the same account state as the deck of the view. */
  stream(userId: string, timeZone: string, options: DiscoverStreamOptions): Promise<unknown>;
  /** Validates the input like the swipe buttons; the same schema checks a draft of the type `discover_decision`. */
  readonly schema: (
    input: unknown,
  ) => Result<{ species: string; decision: "yes" | "no" | "later" }>;
  decide(userId: string, input: unknown, key: string): Promise<Result<unknown>>;
}

export interface DiscoverCall {
  readonly userId: string;
  readonly connectionId: string;
  readonly rights: AiRights;
  readonly now: Date;
}

const SUGGESTION_FIELDS = [
  "suggestions[].species",
  "suggestions[].germanName",
  "suggestions[].reasons",
  // Foreign text of the sources: the Wikipedia summary and the author of the picture (FR-KI-07).
  "suggestions[].summary",
  "suggestions[].imageCredit.author",
];

/** The deck of the account for the client; read right, logged without content. */
export async function aiDiscoverSuggestions(
  deps: { readonly discover: DiscoverSource; readonly log: AiLogStore },
  call: DiscoverCall & { timeZone: string; deck: number; zone?: number },
): Promise<Result<{ deck: unknown; dataFields: readonly string[] }>> {
  if (!mayCall(call.rights, "discover_suggestions"))
    return failed(appError("ai.scope_insufficient"));
  const deck = await deps.discover.suggestions(call.userId, call.timeZone, {
    deck: call.deck,
    ...(call.zone === undefined ? {} : { zone: call.zone }),
  });
  await deps.log.record(
    call.userId,
    {
      connectionId: call.connectionId,
      operation: "discover_suggestions",
      effect: "read: one deck",
    },
    call.now,
  );
  return ok({ deck, dataFields: SUGGESTION_FIELDS });
}

/**
 * One page of the continuous stream for the client, when `limit` or `hold` is sent (US-ENT-08, US-ENT-12): the same
 * right and the same log as the deck, with the effect "read: one stream page".
 */
export async function aiDiscoverStream(
  deps: { readonly discover: DiscoverSource; readonly log: AiLogStore },
  call: DiscoverCall & { timeZone: string; stream: DiscoverStreamOptions },
): Promise<Result<{ page: unknown; dataFields: readonly string[] }>> {
  if (!mayCall(call.rights, "discover_suggestions"))
    return failed(appError("ai.scope_insufficient"));
  const page = await deps.discover.stream(call.userId, call.timeZone, call.stream);
  await deps.log.record(
    call.userId,
    {
      connectionId: call.connectionId,
      operation: "discover_suggestions",
      effect: "read: one stream page",
    },
    call.now,
  );
  return ok({ page, dataFields: SUGGESTION_FIELDS });
}

export type DiscoverOutcome =
  | { readonly mode: "written"; readonly result: unknown }
  | { readonly mode: "draft"; readonly draft: AiDraft; readonly created: boolean }
  | { readonly mode: "none" };

/**
 * "Yes", "No" or "Later" for a suggested species. With the right "write" the decision runs through `discover.decide`
 * (same effect as US-ENT-04; "Later" stores the postponement of US-ENT-12). Without "write", "Later" writes nothing and
 * creates no draft, and "Yes" or "No" with "create drafts" is stored as a draft of the type `discover_decision` that the
 * keeper adopts in the app. The call is logged either way (P-10).
 */
export async function aiDiscoverDecide(
  deps: {
    readonly discover: DiscoverSource;
    readonly drafts: DraftStore;
    readonly log: AiLogStore;
  },
  call: DiscoverCall & { input: unknown; key: string },
): Promise<Result<DiscoverOutcome>> {
  if (!mayCall(call.rights, "discover_draft")) return failed(appError("ai.scope_insufficient"));
  const input = deps.discover.schema(call.input);
  if (!input.ok) return input;
  const record = (effect: string) =>
    deps.log.record(
      call.userId,
      { connectionId: call.connectionId, operation: "discover_decide", effect },
      call.now,
    );
  const writes = mayCall(call.rights, "discover_decide");
  // "Later" is a write only with the right "write": a draft client never stores a postponement (US-ENT-12).
  if (input.value.decision === MATCH_ANSWER_LATER && !writes) {
    await record("later: nothing written");
    return ok({ mode: "none" });
  }
  if (writes) {
    const done = await deps.discover.decide(call.userId, call.input, call.key);
    if (!done.ok) return done;
    await record(`written: ${input.value.decision}`);
    return ok({ mode: "written", result: done.value });
  }
  const readable = checkClientText({ species: input.value.species });
  if (!readable.ok) return readable;
  const content = call.input as Record<string, unknown>;
  const stored = await deps.drafts.create(
    call.userId,
    {
      connectionId: call.connectionId,
      type: "discover_decision",
      reference: input.value.species,
      content,
      contentKey: JSON.stringify([input.value.species, input.value.decision, content["timeZone"]]),
      source: "Vorschlag der App („Entdecken“)",
    },
    call.now,
  );
  await record(`draft: ${input.value.decision}${stored.created ? "" : " (already open)"}`);
  return ok({ mode: "draft", ...stored });
}
