import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  described,
  idField,
  integerField,
  orNull,
  shape,
  textField,
  type JsonSchema,
} from "@pflanzendex/core";
import { failureAnswer } from "../failure-answer";
import {
  MAX_FIELD_NAME,
  MAX_REFUSED_FIELDS,
  UnknownBodyFields,
  checkedBody,
  type Known,
} from "./body-fields";
import { body } from "./route-helpers";

// US-QS-32 (P-03, P-10): a write body carries only the fields its route knows. An unknown field is refused with
// `input.invalid` naming the field, never its value, before any write. The helper decides this, not the operation.

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const note = { name: "note.add", schema: shape({ text: textField("text", { min: 1, max: 20 }) }) };
const named: Known = ["a", "b"];

/** The refusal of a check; `null` when the body passes. */
function refusalOf(raw: unknown, known: Known, options?: Parameters<typeof checkedBody>[2]) {
  try {
    checkedBody(raw, known, options);
    return null;
  } catch (error) {
    if (error instanceof UnknownBodyFields) return error;
    throw error;
  }
}

/** A field that passes its value through and carries a JSON Schema, for arrays and free maps. */
const raw = (json: JsonSchema) => described((value: unknown) => value, json);

describe("US-QS-32 unknown top-level fields", () => {
  it("refuses a field the operation does not know, names it and never repeats its value", () => {
    const refused = refusalOf({ text: "ok", date: "secret-2020-01-01" }, note);
    expect(refused).toBeInstanceOf(UnknownBodyFields);
    const answer = JSON.stringify(refused?.failure);
    expect(answer).toContain('"field":"date"');
    expect(answer).toContain('"code":"input.invalid"');
    expect(answer).not.toContain("secret-2020-01-01");
  });

  it("passes a body whose fields the operation knows and returns them", () => {
    expect(checkedBody({ text: "ok" }, note)).toEqual({ text: "ok" });
  });

  it("refuses every field of a route that takes no body, given the explicit empty list", () => {
    const refused = refusalOf({ anything: 1 }, []);
    expect(refused?.failure.details).toEqual([{ field: "anything", code: "input.invalid" }]);
    expect(checkedBody({}, [])).toEqual({});
  });

  it("checks a hand-written list of names like the fields of an operation", () => {
    expect(checkedBody({ a: 1, b: 2 }, named)).toEqual({ a: 1, b: 2 });
    expect(refusalOf({ a: 1, c: 3 }, named)?.failure.details).toEqual([
      { field: "c", code: "input.invalid" },
    ]);
  });

  it("counts a non-object body as empty, so the operation names what is missing", () => {
    expect(checkedBody([1, 2], named)).toEqual({});
    expect(checkedBody("text", named)).toEqual({});
    expect(checkedBody(null, named)).toEqual({});
  });

  it("refuses prototype names (constructor, toString, __proto__) unless they are declared", () => {
    const parsed = JSON.parse('{"constructor":1,"toString":2,"__proto__":3}');
    expect(refusalOf(parsed, named)?.failure.details?.map((d) => d.field)).toEqual([
      "constructor",
      "toString",
      "__proto__",
    ]);
  });
});

describe("US-QS-32 nested objects and arrays", () => {
  const rows = {
    name: "rows.set",
    schema: shape({ rows: orNull(shape({ zone: integerField("zone", { min: 1, max: 4 }) })) }),
  };

  it("refuses an unknown field inside a nested object, named by its path", () => {
    const refused = refusalOf({ rows: { zone: 2, colour: "red" } }, rows);
    expect(refused?.failure.details).toEqual([{ field: "rows.colour", code: "input.invalid" }]);
  });

  it("checks a nullable nested object as well, and a null passes", () => {
    expect(checkedBody({ rows: null }, rows)).toEqual({ rows: null });
    expect(refusalOf({ rows: { zone: 2, x: 1 } }, rows)).toBeInstanceOf(UnknownBodyFields);
  });

  it("checks an array of nested objects item by item, named by its index", () => {
    const entries = {
      name: "entries.set",
      schema: shape({
        entries: raw({
          type: "array",
          items: { type: "object", properties: { a: {} }, additionalProperties: false },
        }),
      }),
    };
    const refused = refusalOf({ entries: [{ a: 1 }, { a: 2, b: 3 }] }, entries);
    expect(refused?.failure.details).toEqual([{ field: "entries.1.b", code: "input.invalid" }]);
  });

  it("does not check a free map below a field (no additionalProperties: false)", () => {
    const labels = {
      name: "labels.set",
      schema: shape({
        labels: raw({ type: "object", additionalProperties: { type: "string" } }),
      }),
    };
    expect(checkedBody({ labels: { anything: "x" } }, labels)).toEqual({
      labels: { anything: "x" },
    });
  });
});

describe("US-QS-32 server values and accepted fields", () => {
  const withId = { name: "specimen.edit", schema: shape({ id: idField("id") }) };

  it("refuses a body key that carries a server value's name", () => {
    const refused = refusalOf({ id: ID }, withId, { server: { id: ID } });
    expect(refused?.failure.details).toEqual([{ field: "id", code: "input.invalid" }]);
  });

  it("merges a server value after the body, so the server value wins", () => {
    const op = {
      name: "note.edit",
      schema: shape({ text: textField("text", { min: 1, max: 20 }), id: idField("id") }),
    };
    expect(checkedBody({ text: "ok" }, op, { server: { id: ID } })).toEqual({ text: "ok", id: ID });
  });

  it("passes an accepted field an older client sends, and leaves it out of the result", () => {
    expect(
      checkedBody({ text: "ok", timeZone: "Europe/Berlin" }, note, { accepted: ["timeZone"] }),
    ).toEqual({ text: "ok" });
  });

  it("accepts a body key of a server value's name when it is accepted and carries the same value, the server value wins", () => {
    expect(checkedBody({ id: ID }, withId, { server: { id: ID }, accepted: ["id"] })).toEqual({
      id: ID,
    });
  });

  it("refuses a body key of a server value's name that carries another value, even when it is accepted", () => {
    const refused = refusalOf({ id: "client" }, withId, { server: { id: ID }, accepted: ["id"] });
    expect(refused?.failure.details).toEqual([{ field: "id", code: "input.invalid" }]);
    expect(JSON.stringify(refused?.failure)).not.toContain("client");
  });
});

describe("US-QS-32 programmer errors and caps", () => {
  it("fails loudly for an operation whose schema names no fields, never accepts everything", () => {
    const bare = {
      name: "bare.op",
      schema: (input: unknown) => ({ ok: true as const, value: input }),
    };
    expect(() => checkedBody({ anything: 1 }, bare)).toThrow(
      /bare.op has no JSON Schema with fields/,
    );
    expect(() => checkedBody({ anything: 1 }, bare)).not.toThrow(UnknownBodyFields);
  });

  it("names at most MAX_REFUSED_FIELDS unknown fields and still refuses", () => {
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`f${i}`, i]));
    const refused = refusalOf(many, []);
    expect(refused).toBeInstanceOf(UnknownBodyFields);
    expect(refused?.failure.details).toHaveLength(MAX_REFUSED_FIELDS);
  });

  it("US-QS-32 stops collecting at MAX_REFUSED_FIELDS, also below a nested object, and still refuses", () => {
    const nested = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`f${i}`, i]));
    const top = refusalOf(nested, []);
    expect(top).toBeInstanceOf(UnknownBodyFields);
    expect(top?.failure.details).toHaveLength(MAX_REFUSED_FIELDS);
    const strict = {
      name: "strict.set",
      schema: shape({
        rows: raw({
          type: "object",
          properties: {},
          additionalProperties: false,
        }),
      }),
    };
    const below = refusalOf({ rows: nested }, strict);
    expect(below).toBeInstanceOf(UnknownBodyFields);
    expect(below?.failure.details).toHaveLength(MAX_REFUSED_FIELDS);
  });

  it("US-QS-32 an array longer than its maxItems is not walked: the operation refuses its length, not this check", () => {
    const rows = {
      name: "rows.set",
      schema: shape({
        rows: raw({
          type: "array",
          maxItems: 2,
          items: { type: "object", properties: { a: {} }, additionalProperties: false },
        }),
      }),
    };
    // The third item carries an unknown field, but the array is already too long: this check does not walk it.
    expect(refusalOf({ rows: [{ a: 1 }, { a: 2 }, { a: 3, b: 4 }] }, rows)).toBeNull();
    // Within maxItems the same unknown field is refused by name.
    const refused = refusalOf({ rows: [{ a: 1 }, { a: 2, b: 4 }] }, rows);
    expect(refused?.failure.details).toEqual([{ field: "rows.1.b", code: "input.invalid" }]);
  });

  it("cuts a field name longer than MAX_FIELD_NAME and ends it with an ellipsis", () => {
    const refused = refusalOf({ [`x${"y".repeat(200)}`]: 1 }, []);
    const field = refused?.failure.details?.[0]?.field ?? "";
    expect(field.length).toBe(MAX_FIELD_NAME);
    expect(field.endsWith("…")).toBe(true);
  });
});

describe("US-QS-32 body() in a route", () => {
  const app = new Hono();
  app.onError((error, c) => failureAnswer(error, c));
  app.post("/note", async (c) => c.json(await body(c, note)));
  app.post("/note/:id", async (c) =>
    c.json(await body(c, note, { server: { id: c.req.param("id") } })),
  );
  const post = (path: string, json: unknown) =>
    app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(json),
    });

  it("answers an unknown field with 400 input.invalid naming it", async () => {
    const res = await post("/note", { text: "ok", date: "2020-01-01" });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: { code: string; details: { field: string }[] } };
    expect(json.error.code).toBe("input.invalid");
    expect(json.error.details.map((d) => d.field)).toEqual(["date"]);
  });

  it("passes a known body through", async () => {
    const res = await post("/note", { text: "ok" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "ok" });
  });

  it("refuses a body key that repeats a path parameter, and passes without it", async () => {
    const refused = await post(`/note/${ID}`, { text: "ok", id: ID });
    expect(refused.status).toBe(400);
    expect(
      ((await refused.json()) as { error: { details: { field: string }[] } }).error.details,
    ).toEqual([{ field: "id", code: "input.invalid" }]);
    const passed = await post(`/note/${ID}`, { text: "ok" });
    expect(await passed.json()).toEqual({ text: "ok", id: ID });
  });
});
