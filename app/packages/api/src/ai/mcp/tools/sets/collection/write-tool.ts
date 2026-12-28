// One write tool of the AI client (US-KI-14, US-KI-15): it runs the operation of the app's form through its route (KI-R10).
// The input schema comes from the operation's check, with references by id or name in place of the id fields (FR-KI-15,
// FR-KI-17); a field without a description fails at start.
import { writeInputSchema, type ClientWrite, type JsonSchema } from "@pflanzendex/core";
import { WRITE_PATHS } from "../../../../drafts/client-write-routes";
import { IDEMPOTENCY, seg, type Json, type McpTool } from "../../schema";

const rights = (shown: string) =>
  ` With the right 'write' it is saved at once and the answer shows ${shown} before and after; with 'drafts' ` +
  "only, it becomes a draft the keeper adopts in the app and the answer names the right to request (stepUp).";

function inputFor(
  write: ClientWrite,
  check: object,
  descriptions: Readonly<Record<string, string>>,
): Json {
  const json = writeInputSchema(write, check) as {
    properties: Record<string, JsonSchema>;
    required: string[];
  };
  const properties = Object.fromEntries(
    Object.entries(json.properties).map(([k, schema]) => {
      const description = descriptions[k];
      if (!description) throw new Error(`No description for the argument ${k} of ${write}`);
      return [k, { ...schema, description }];
    }),
  );
  return {
    ...json,
    properties: { ...properties, idempotencyKey: IDEMPOTENCY },
    required: [...json.required, "idempotencyKey"],
  };
}

interface WriteToolSpec {
  readonly title: string;
  readonly description: string;
  /** The check of the app operation the tool runs (FR-KI-17). */
  readonly check: object;
  readonly fields: Readonly<Record<string, string>>;
}

const PARAMETER = /:(\w+)/g;

/** The write tools of one area; `shown` says what the answer shows before and after. */
export const writeTool =
  (shown: string) =>
  (write: ClientWrite, spec: WriteToolSpec): McpTool => {
    const template = WRITE_PATHS[write];
    const inPath = new Set([...template.matchAll(PARAMETER)].map(([, name]) => name));
    return {
      name: write,
      title: spec.title,
      description: spec.description + rights(shown),
      operation: write,
      inputSchema: inputFor(write, spec.check, spec.fields),
      readOnly: false,
      request: ({ idempotencyKey, ...args }) => ({
        method: "POST",
        path: template.replace(PARAMETER, (_, name: string) => seg(args[name])),
        body: Object.fromEntries(Object.entries(args).filter(([name]) => !inPath.has(name))),
        ...(typeof idempotencyKey === "string" ? { idempotencyKey } : {}),
      }),
    };
  };
