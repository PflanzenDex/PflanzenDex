import {
  aiProposeDraft,
  type AiLogStore,
  type DraftStore,
  type DraftTypes,
  type TaskStore,
  CLIENT_WRITES,
} from "@pflanzendex/core";
import { Hono } from "hono";
import { body, errorBody, keyMissing, statusFor } from "../../kernel";
import { textLimit } from "../guard/message-size";
import { clientAuthentication, type AiEnv, type ClientGuardOptions } from "../guard/client-auth";

/** A change of the collection arises only through its write tool (US-KI-14). */
const TOOL_ONLY: ReadonlySet<string> = new Set(CLIENT_WRITES);

/** The fields of a draft delivery: its envelope (`aiProposeDraft` reads these) and the content of the type. */
const DRAFT_FIELDS = ["type", "reference", "source", "taskId", "content"] as const;

/** Draft routes of the AI client (AI token): deliver a draft (right "create drafts") and list the known types. */
export function clientDraftRoutes(
  guard: ClientGuardOptions,
  stores: { drafts: DraftStore; types: DraftTypes; log: AiLogStore; tasks: TaskStore },
  clock: () => Date,
): Hono<AiEnv> {
  const { drafts, types, log, tasks } = stores;
  const client = new Hono<AiEnv>();
  // US-KI-09: content results arrive as drafts (right "create drafts"); the keeper adopts them in the app (KI-R3).
  client.post("/mcp/drafts", clientAuthentication(guard, "drafts"), textLimit, async (c) => {
    if (!c.req.header("idempotency-key")) return keyMissing(c);
    const { connection, rights } = c.get("ai");
    // The envelope of a draft and its content (US-QS-32); the content's own fields are checked by the type (core propose).
    const input = await body(c, DRAFT_FIELDS);
    const r = await aiProposeDraft(
      { drafts, types, log, tasks },
      { userId: c.get("account").id, connectionId: connection.id, rights, input, now: clock() },
    );
    return r.ok
      ? c.json({ ...r.value.draft, created: r.value.created }, r.value.created ? 201 : 200)
      : c.json(errorBody(r.error), statusFor(r.error));
  });
  // The types a client may propose: a change of the collection is not listed, it arises through its tool (US-KI-14).
  client.get("/mcp/draft-types", clientAuthentication(guard, "read"), (c) =>
    c.json({ types: Object.keys(types).filter((type) => !TOOL_ONLY.has(type)) }),
  );
  return client;
}
