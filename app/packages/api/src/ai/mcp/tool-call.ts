// Running a tool of the MCP endpoint (E-04): structural check of the arguments, then the tool's route with the caller's
// token; the route's answer becomes the tool result (KI-R1, KI-R8). Nothing here touches data itself.
import { appError, rankOf, type NotReleasedCall } from "@pflanzendex/core";
import type { Context, Hono } from "hono";
import {
  errorBody,
  handOverReads,
  holdsUpload,
  INTERNAL_CALL_ENV,
  inReadScope,
  READ_GATE,
  READ_MCP_FACTOR,
  readScope,
} from "../../kernel";
import type { AiEnv } from "../guard/client-auth";
import { RPC } from "./protocol";
import { checkArguments, MCP_TOOLS, NOT_RELEASED_TOOLS, toolRight, type McpTool } from "./tools";
import { notReleasedPath } from "../reads/area-paths";

/** What the endpoint needs besides the guard: the routes the tools call, the allowed origins and the server's version. */
export interface McpOptions {
  /** The client routes of the AI interface (`/mcp/*`); the tools call them with the caller's token. */
  readonly routes: Hono<AiEnv>;
  /** Origins a browser may send (DNS rebinding, transport spec); a request without `Origin` is allowed. */
  readonly origins: readonly string[];
  readonly version: string;
  /** Whether the image check is wired (Commons source client, TE-09). */
  readonly sources: boolean;
}

export type Answer =
  { readonly result: object } | { readonly error: { code: number; message: string } } | Response;

/** A failed route call as a tool error (isError) with the stable code, never as a protocol error. */
const toolError = (body: unknown) => ({
  content: [{ type: "text", text: JSON.stringify(body) }],
  structuredContent: body,
  isError: true,
});

/** The route's answer as a tool result: JSON as text plus structured content, an image as image content. */
async function toolResult(res: Response) {
  const type = res.headers.get("content-type") ?? "";
  if (type.startsWith("image/")) {
    const data = Buffer.from(await res.arrayBuffer()).toString("base64");
    return { content: [{ type: "image", data, mimeType: type.split(";")[0] }], isError: false };
  }
  const body: unknown = await res.json().catch(() => errorBody(appError("system.unexpected")));
  if (!res.ok) return toolError(body);
  return {
    content: [{ type: "text", text: JSON.stringify(body) }],
    structuredContent: body,
    isError: false,
  };
}

/**
 * Runs one tool through its route with the caller's own token, so the route's guard, operation, log and limit apply
 * unchanged (KI-R1, KI-R8). A refusal for want of the token's scope is the HTTP 403 of the route with its
 * `WWW-Authenticate` challenge, so the client can step up; any other refusal is a tool error with its code.
 */
async function runTool(
  c: Context<AiEnv>,
  opt: McpOptions,
  tool: McpTool,
  args: Record<string, unknown>,
) {
  const req = tool.request(args);
  const headers: Record<string, string> = { authorization: c.req.header("authorization") ?? "" };
  if (req.body !== undefined) headers["content-type"] = "application/json";
  if (req.idempotencyKey) headers["idempotency-key"] = req.idempotencyKey;
  const body = req.body === undefined ? undefined : JSON.stringify(req.body);
  if (body !== undefined) headers["content-length"] = String(Buffer.byteLength(body));
  // The route skips its gate only for a call whose outer request really holds its bytes (NFR-12, issue 3437).
  const env = holdsUpload(c) ? INTERNAL_CALL_ENV : {};
  // The call is a separate scope of the photo reads: the app's scope does not reach the client routes it calls. The
  // weight is the answer's base64 size (7.5 times the photo, NFR-12, issue 3459); the answer is read before the scope ends.
  const scope = readScope(READ_MCP_FACTOR, req.method === "GET", READ_GATE, {
    requester: () => c.get("account")?.id,
    signal: c.req.raw.signal,
  });
  try {
    const res = await inReadScope(scope, () =>
      opt.routes.request(
        req.path,
        { method: req.method, headers, ...(body === undefined ? {} : { body }) },
        env,
      ),
    );
    const keeperAllows = rankOf(c.get("ai").connection.rights) >= rankOf(toolRight(tool));
    if (res.status === 403 && keeperAllows && res.headers.has("www-authenticate")) return res;
    return await toolResult(res);
  } finally {
    // The reads end when the /mcp answer has been sent, not here: the answer carries the photo (review round 3).
    handOverReads(scope);
  }
}

/** A call for data or a function that is never released (FR-KI-10, FR-KI-22): its route answers `ai.not_released`, logged. */
async function notReleased(c: Context<AiEnv>, opt: McpOptions, subject: NotReleasedCall) {
  const res = await opt.routes.request(notReleasedPath(subject), {
    headers: { authorization: c.req.header("authorization") ?? "" },
  });
  return toolResult(res);
}

export function available(opt: McpOptions) {
  return MCP_TOOLS.filter((t) => opt.sources || !t.needsSources);
}

export async function callTool(
  c: Context<AiEnv>,
  opt: McpOptions,
  params: Record<string, unknown>,
): Promise<Answer> {
  const { name, arguments: raw = {} } = params;
  const tool = available(opt).find((t) => t.name === name);
  // Own keys only: a name such as `constructor` or `__proto__` is no human-only name (Object.prototype has them).
  const refused = Object.hasOwn(NOT_RELEASED_TOOLS, String(name))
    ? NOT_RELEASED_TOOLS[String(name)]
    : undefined;
  if (!tool && refused) return { result: await notReleased(c, opt, refused) };
  if (!tool)
    return { error: { code: RPC.invalidParams, message: `Unknown tool: ${String(name)}` } };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return { error: { code: RPC.invalidParams, message: "arguments must be an object" } };
  const args = raw as Record<string, unknown>;
  const problems = checkArguments(tool, args);
  if (problems.length) {
    const details = problems.map((p) => ({ field: p.field, code: "input.invalid" as const }));
    const data = { problems: problems.map((p) => `${p.field} ${p.problem}`) };
    return { result: toolError(errorBody(appError("input.invalid", { details, data }))) };
  }
  const r = await runTool(c, opt, tool, args);
  return r instanceof Response ? r : { result: r };
}
