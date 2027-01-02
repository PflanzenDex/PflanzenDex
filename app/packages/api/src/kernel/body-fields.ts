import {
  appError,
  jsonSchemaOf,
  type AppError,
  type Operation,
  type Schema,
} from "@pflanzendex/core";

// US-QS-32 (P-03, P-10): a write route refuses a body field it does not know, before any write. The check runs here, at
// the HTTP boundary, not in core `shape()`: core drops unknown keys on purpose (its own composition adds keys, and stored
// drafts are parsed again), and the operation stays the one that validates what it knows (P-03).

/** The most field names one refusal names; more unknown fields are still refused, the answer stops listing them. */
export const MAX_REFUSED_FIELDS = 20;
/** The longest field name an answer repeats; a longer name is cut and ends with an ellipsis (an answer carries no value). */
export const MAX_FIELD_NAME = 64;

/**
 * What a write's body may carry: the fields of an operation (its input schema, whose JSON Schema names them), or an explicit
 * list of names for a route that has no operation (hand-picked or hand-written bodies). `[]` is a route that takes no body.
 */
export type Known = readonly string[] | Pick<Operation<unknown, unknown>, "name" | "schema">;

export interface BodyOptions {
  /**
   * Values the server sets (a path parameter, the account, a fixed flag): merged after the body. A body key of the same name
   * is refused as unknown, unless it is listed in `accepted` and carries the very same value.
   */
  readonly server?: Readonly<Record<string, unknown>>;
  /**
   * Body keys a route passes over and leaves out of the result: a field an older client sends that the operation does not
   * know, or the server value of the same name when the client sends that very value (the snapshot of a restore carries the
   * specimen of its path). Each name needs a comment at its route, with the client that sends it.
   */
  readonly accepted?: readonly string[];
}

/**
 * The refusal of a body with unknown fields: thrown by `body()` before the route goes on, so no write can follow. The app
 * answers it with `failure` (`input.invalid`, one detail per field) in the one error handler (`failureAnswer`).
 */
export class UnknownBodyFields extends Error {
  readonly failure: AppError;

  constructor(fields: readonly string[]) {
    super("The body carries fields the route does not know");
    this.name = "UnknownBodyFields";
    const details = fields
      .slice(0, MAX_REFUSED_FIELDS)
      .map((field) => ({ field: shortName(field), code: "input.invalid" as const }));
    this.failure = appError("input.invalid", { details });
  }
}

type Json = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const shortName = (name: string): string =>
  name.length > MAX_FIELD_NAME ? `${name.slice(0, MAX_FIELD_NAME - 1)}…` : name;

const joined = (path: string, key: string): string => (path === "" ? key : `${path}.${key}`);

/** The JSON Schema the body is checked against: the operation's, or the one the explicit list describes. */
function schemaOf(known: Known): Json {
  if (Array.isArray(known)) {
    const names = known as readonly string[];
    return {
      type: "object",
      properties: Object.fromEntries(names.map((name) => [name, {}])),
      additionalProperties: false,
    };
  }
  const json = jsonSchemaOf((known as { schema: Schema<unknown> }).schema);
  // A schema that names no fields would accept everything: that is a programming error, and it fails loudly.
  if (!json || !isObject(json["properties"])) {
    throw new Error(
      `body: ${(known as { name: string }).name} has no JSON Schema with fields; the route must name its fields`,
    );
  }
  return json;
}

/**
 * Collects the paths of unknown fields below a value, by its JSON Schema: an object whose schema declares `properties` and
 * `additionalProperties: false` refuses keys it does not declare; arrays are checked item by item, unless they are longer
 * than their `maxItems` (the operation refuses that length, not this check). Free maps (no `additionalProperties: false`)
 * are not checked. A name is looked up as an own property only, so `constructor`, `toString` and `__proto__` are unknown
 * when the schema does not declare them. The walk stops once `MAX_REFUSED_FIELDS` names are collected.
 */
function unknownBelow(value: unknown, schema: Json, path: string, out: string[]): void {
  if (out.length >= MAX_REFUSED_FIELDS) return;
  if (Array.isArray(value)) {
    const items = schema["items"];
    const maxItems = schema["maxItems"];
    if (typeof maxItems === "number" && value.length > maxItems) return;
    if (isObject(items)) value.forEach((item, i) => unknownBelow(item, items, `${path}.${i}`, out));
    return;
  }
  const properties = schema["properties"];
  if (!isObject(value) || !isObject(properties)) return;
  for (const key of Object.keys(value)) {
    if (out.length >= MAX_REFUSED_FIELDS) return;
    if (Object.hasOwn(properties, key)) {
      const child = properties[key];
      if (isObject(child)) unknownBelow(value[key], child, joined(path, key), out);
    } else if (schema["additionalProperties"] === false) {
      out.push(joined(path, key));
    }
  }
}

/**
 * The body as the route may use it (P-03): the JSON object with every field checked against `known`. A non-object counts as
 * an empty body (the operation then names what is missing). Throws `UnknownBodyFields` for any unknown field, and the
 * result is merged with the server values, which win over the body.
 */
export function checkedBody(
  raw: unknown,
  known: Known,
  options: BodyOptions = {},
): Record<string, unknown> {
  const schema = schemaOf(known);
  const properties = schema["properties"] as Json;
  const server = options.server ?? {};
  const accepted = new Set(options.accepted ?? []);
  const input: Json = isObject(raw) ? raw : {};
  const unknown: string[] = [];
  const kept: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    if (unknown.length >= MAX_REFUSED_FIELDS) break;
    const answered = accepted.has(key);
    // A server value is never the client's to set. The same value passes when the route accepts the name; any other value is
    // refused by name, never replaced without a word (P-03, P-10).
    if (Object.hasOwn(server, key)) {
      if (!answered || input[key] !== server[key]) unknown.push(key);
    } else if (Object.hasOwn(properties, key)) {
      const field = properties[key];
      unknownBelow(input[key], isObject(field) ? field : {}, key, unknown);
      kept[key] = input[key];
    } else if (!answered) unknown.push(key);
  }
  if (unknown.length > 0) throw new UnknownBodyFields(unknown);
  return { ...kept, ...server };
}
