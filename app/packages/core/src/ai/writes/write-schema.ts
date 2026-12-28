// The input schema of a write tool, derived from the check of the operation it runs (FR-KI-17): the id fields become
// reference arguments, the passed fields keep their schema, every other field is left out.
import { jsonSchemaOf, type JsonSchema } from "../../kernel";
import { REFERENCE_LENGTH, type Ref } from "./specs/write-refs";
import { WRITE_SPECS, type ClientWrite } from "./specs/write-specs";

/**
 * The tool's input schema: each id field becomes its reference argument (a string, required and nullable exactly as the
 * id; a list of references where the id field is a list, with the bounds of the operation's own list check). A change that
 * keeps what the client leaves out requires its target only.
 */
export function writeInputSchema(write: ClientWrite, opSchema: object): JsonSchema {
  const op = (jsonSchemaOf(opSchema) ?? {}) as {
    properties?: Record<string, JsonSchema>;
    required?: readonly string[];
  };
  const props = op.properties ?? {};
  const { refs, pass, keeps } = WRITE_SPECS[write];
  const required = new Set(keeps ? ["id"] : (op.required ?? []));
  const refEntries = Object.entries(refs).map(([k, r]) => [k, refJson(r, props[r.to])] as const);
  const passEntries = pass.filter((k) => props[k]).map((k) => [k, props[k] as JsonSchema] as const);
  return {
    type: "object",
    properties: Object.fromEntries([...refEntries, ...passEntries]),
    required: [
      ...Object.entries(refs)
        .filter(([, r]) => required.has(r.to))
        .map(([k]) => k),
      ...pass.filter((k) => required.has(k)),
    ],
    additionalProperties: false,
  };
}

/** The JSON of one reference argument; `idJson` is the operation's own schema of the id field it fills. */
function refJson(ref: Ref, idJson: JsonSchema | undefined): JsonSchema {
  const text = { type: "string", minLength: REFERENCE_LENGTH.min, maxLength: REFERENCE_LENGTH.max };
  if (ref.list) {
    const bounds = idJson ?? {};
    return {
      type: "array",
      items: text,
      minItems: bounds["minItems"],
      maxItems: bounds["maxItems"],
    };
  }
  const nullable = ([] as unknown[]).concat(idJson?.["type"]).includes("null");
  return { ...text, type: nullable ? ["string", "null"] : "string" };
}
