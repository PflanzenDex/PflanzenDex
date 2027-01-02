import { describe, expect, it } from "vitest";
import {
  checkMedia,
  classify,
  errorStatus,
  headerValue,
  LEGACY_VERSIONS,
  MODERN_VERSION,
  negotiate,
  RPC,
  statedClientInfo,
  type Call,
  type Reply,
} from "./protocol";
import { LIGHT_WRITES, NOT_RELEASED_CALLS, ZONE_DEFAULT } from "@pflanzendex/core";
import { checkArguments, describeTool, MCP_TOOLS, NOT_RELEASED_TOOLS, toolRight } from "./tools";

// FR-KI-03, FR-KI-06: contract tests of the MCP wire format (JSON-RPC 2.0, Streamable HTTP, dual-era versioning).
const meta = (version = MODERN_VERSION) => ({
  "io.modelcontextprotocol/protocolVersion": version,
  "io.modelcontextprotocol/clientCapabilities": {},
});
const modernHeaders = (method: string, name?: string) => ({
  version: MODERN_VERSION,
  method,
  ...(name ? { name } : {}),
});
const tool = (name: string) => {
  const t = MCP_TOOLS.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};
const reply = (r: Call | Reply) => r as Reply & { body: { error: { code: number } } };

describe("US-KI-07 FR-KI-06 MCP messages", () => {
  it("US-KI-07 a legacy request runs with the header's version or 2025-03-26", () => {
    expect(classify({ jsonrpc: "2.0", id: 1, method: "tools/list" }, {})).toMatchObject({
      kind: "call",
      modern: false,
      version: "2025-03-26",
    });
    const unknown = reply(
      classify({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { version: "1900-01-01" }),
    );
    expect([unknown.status, unknown.body.error.code]).toEqual([400, RPC.unsupportedVersion]);
  });

  it("US-KI-07 a modern request needs matching headers, a version we speak and the client capabilities", () => {
    const body = (version?: string, extra = {}) => ({
      jsonrpc: "2.0",
      id: "a",
      method: "tools/call",
      params: { name: "get_status", _meta: meta(version), ...extra },
    });
    expect(classify(body(), modernHeaders("tools/call", "get_status"))).toMatchObject({
      kind: "call",
      modern: true,
    });
    const encoded = `=?base64?${Buffer.from("get_status").toString("base64")}?=`;
    expect(classify(body(), modernHeaders("tools/call", encoded))).toMatchObject({ modern: true });
    for (const h of [
      modernHeaders("tools/call"),
      modernHeaders("tools/list", "get_status"),
      { method: "tools/call", name: "get_status" },
    ])
      expect(reply(classify(body(), h)).body.error.code).toBe(RPC.headerMismatch);
    const old = reply(classify(body("2025-11-25"), modernHeaders("tools/call", "get_status")));
    expect(old.status).toBe(400);
    expect(old.body).toMatchObject({
      error: { code: RPC.unsupportedVersion, data: { requested: "2025-11-25" } },
    });
    const noCaps = reply(
      classify(
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/list",
          params: { _meta: { "io.modelcontextprotocol/protocolVersion": MODERN_VERSION } },
        },
        modernHeaders("tools/list"),
      ),
    );
    expect([noCaps.status, noCaps.body.error.code]).toEqual([400, RPC.invalidParams]);
  });

  it("US-KI-07 notifications and responses are accepted with 202, batches and broken messages refused", () => {
    expect(classify({ jsonrpc: "2.0", method: "notifications/initialized" }, {})).toEqual({
      status: 202,
    });
    expect(classify({ jsonrpc: "2.0", id: 9, result: {} }, {})).toEqual({ status: 202 });
    for (const raw of [
      [{ jsonrpc: "2.0", id: 1, method: "ping" }],
      { id: 1, method: "ping" },
      { jsonrpc: "2.0", id: 1 },
      { jsonrpc: "2.0", id: null, method: "ping" },
      { jsonrpc: "2.0", id: 1.5, method: "ping" },
    ])
      expect(reply(classify(raw, {})).body.error.code).toBe(RPC.invalidRequest);
    const params = reply(classify({ jsonrpc: "2.0", id: 1, method: "ping", params: [] }, {}));
    expect(params.body.error.code).toBe(RPC.invalidParams);
  });

  it("US-KI-07 initialize settles on the client's legacy version or our newest one", () => {
    expect(negotiate("2025-06-18")).toBe("2025-06-18");
    expect(negotiate("2024-11-05")).toBe(LEGACY_VERSIONS[0]);
    expect(negotiate(MODERN_VERSION)).toBe(LEGACY_VERSIONS[0]);
    expect(negotiate(undefined)).toBe(LEGACY_VERSIONS[0]);
  });

  it("US-KI-07 media types and HTTP statuses of errors follow the transport", () => {
    expect(checkMedia({ contentType: "application/json; charset=utf-8" })).toBeNull();
    expect(checkMedia({ contentType: "text/plain" })?.status).toBe(415);
    expect(checkMedia({ contentType: "application/json", accept: "text/html" })?.status).toBe(406);
    expect(
      checkMedia({
        contentType: "application/json",
        accept: "application/json, text/event-stream",
      }),
    ).toBeNull();
    expect(errorStatus({ modern: true }, RPC.methodNotFound)).toBe(404);
    expect(errorStatus({ modern: true }, RPC.invalidParams)).toBe(400);
    expect(errorStatus({ modern: true }, RPC.internalError)).toBe(200);
    expect(errorStatus({ modern: false }, RPC.methodNotFound)).toBe(200);
    expect(headerValue(undefined)).toBeUndefined();
    expect(headerValue("plain")).toBe("plain");
  });
});

describe("US-KI-07 the name a call states (clientInfo, issue 3397)", () => {
  const info = { name: "claude-code", title: "Claude Code (pflanzendex)", version: "1" };
  const asCall = (r: Call | Reply): Call => {
    if (!("kind" in r)) throw new Error("not a call");
    return r;
  };
  const legacy = (method: string, params: Record<string, unknown>) =>
    asCall(classify({ jsonrpc: "2.0", id: 1, method, params }, {}));
  const modern = (method: string, params: Record<string, unknown>, name?: string) =>
    asCall(
      classify(
        {
          jsonrpc: "2.0",
          id: 2,
          method,
          params: { ...params, _meta: { ...meta(), "io.modelcontextprotocol/clientInfo": info } },
        },
        modernHeaders(method, name),
      ),
    );

  it("US-KI-07 a legacy initialize states the clientInfo of its params", () => {
    const call = legacy("initialize", { protocolVersion: "2025-11-25", clientInfo: info });
    expect(statedClientInfo(call)).toEqual(info);
  });

  it("US-KI-07 a modern request, also a tool call, states the clientInfo of its _meta", () => {
    expect(statedClientInfo(modern("server/discover", {}))).toEqual(info);
    expect(
      statedClientInfo(modern("tools/call", { name: "get_session", arguments: {} }, "get_session")),
    ).toEqual(info);
  });

  it("US-KI-07 a legacy call other than initialize states nothing, even with a clientInfo in its params", () => {
    expect(statedClientInfo(legacy("tools/call", { name: "get_session", clientInfo: info }))).toBe(
      undefined,
    );
  });

  it("US-KI-07 a call without clientInfo, or with one that is no object, states nothing", () => {
    for (const params of [
      { protocolVersion: "2025-11-25" },
      { protocolVersion: "2025-11-25", clientInfo: "Claude Code" },
      { protocolVersion: "2025-11-25", clientInfo: null },
      { protocolVersion: "2025-11-25", clientInfo: ["Claude Code"] },
    ])
      expect(statedClientInfo(legacy("initialize", params))).toBeUndefined();
    const bad = asCall(
      classify(
        {
          jsonrpc: "2.0",
          id: 3,
          method: "ping",
          params: { _meta: { ...meta(), "io.modelcontextprotocol/clientInfo": "Claude" } },
        },
        modernHeaders("ping"),
      ),
    );
    expect(statedClientInfo(bad)).toBeUndefined();
  });
});

describe("FR-KI-12 FR-KI-03 the tools", () => {
  it("FR-KI-12 every tool has a released class, a snake_case name and a valid object schema", () => {
    const names = MCP_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of MCP_TOOLS) {
      expect(t.name).toMatch(/^[a-z][a-z0-9_]{0,63}$/);
      expect(["read", "drafts", "write"]).toContain(toolRight(t));
      expect(t.readOnly).toBe(toolRight(t) === "read");
      const s = t.inputSchema as {
        type: string;
        properties: Record<string, { type: unknown }>;
        required?: string[];
        additionalProperties: boolean;
      };
      expect([s.type, s.additionalProperties]).toEqual(["object", false]);
      for (const r of s.required ?? []) expect(Object.keys(s.properties)).toContain(r);
      for (const p of Object.values(s.properties)) expect(p.type).toBeDefined();
      expect(describeTool(t)).toMatchObject({ name: t.name, inputSchema: s });
    }
    expect(() => toolRight({ ...tool("get_session"), operation: "manage_connections" })).toThrow();
  });

  it("US-ENT-08 get_discover_suggestions takes the optional limit and hold; timeZone stays the only required argument", () => {
    const t = tool("get_discover_suggestions");
    const s = t.inputSchema as { properties: Record<string, unknown>; required?: string[] };
    expect(Object.keys(s.properties)).toEqual(
      expect.arrayContaining(["timeZone", "deck", "zone", "limit", "hold"]),
    );
    expect(s.required).toEqual(["timeZone"]);
    expect(
      checkArguments(t, { timeZone: "Europe/Berlin", limit: 3, hold: ["Stackus art1"] }),
    ).toEqual([]);
    expect(checkArguments(t, { timeZone: "Europe/Berlin", limit: "3" })).toEqual([
      { field: "limit", problem: "must be integer" },
    ]);
    expect(checkArguments(t, { timeZone: "Europe/Berlin", hold: "Stackus art1" })).toEqual([
      { field: "hold", problem: "must be array" },
    ]);
  });

  it("FR-BES-24 FR-KI-03 search_species tells the model what 'more' means and what to do then", () => {
    const description = tool("search_species").description;
    expect(description).toContain("When more is true, more species match than are listed");
    expect(description).toContain("more exact term");
  });

  it("FR-KI-03 the arguments are checked for required, unknown and wrongly typed fields", () => {
    const decide = tool("decide_discover_suggestion");
    expect(
      checkArguments(decide, { species: "Aloe", decision: "yes", timeZone: "Europe/Berlin" }),
    ).toEqual([]);
    const problems = checkArguments(decide, { species: 3, decision: "maybe", extra: true });
    expect(problems.map((p) => p.field).sort()).toEqual([
      "decision",
      "extra",
      "species",
      "timeZone",
    ]);
    const draft = tool("propose_draft");
    expect(
      checkArguments(draft, { type: "wish", source: "s", content: [], reference: null }),
    ).toEqual([{ field: "content", problem: "must be object" }]);
  });

  it("FR-KI-03 each tool builds the request of its route; ids are encoded", () => {
    const req = (name: string, args: Record<string, unknown>) => tool(name).request(args);
    expect(req("get_status", {})).toEqual({ method: "GET", path: "/mcp/status" });
    expect(req("get_discover_suggestions", { timeZone: "Europe/Berlin", zone: 3 }).path).toBe(
      "/mcp/discover/suggestions?timeZone=Europe%2FBerlin&zone=3",
    );
    expect(
      req("get_discover_suggestions", {
        timeZone: "Europe/Berlin",
        limit: 3,
        hold: ["Stackus art1", "Stackus art2"],
      }).path,
    ).toBe(
      "/mcp/discover/suggestions?timeZone=Europe%2FBerlin&limit=3&hold=Stackus+art1&hold=Stackus+art2",
    );
    expect(req("claim_task", { taskId: "../x" }).path).toBe("/mcp/tasks/..%2Fx/claim");
    expect(
      req("decide_discover_suggestion", {
        species: "A",
        decision: "no",
        timeZone: "UTC",
        idempotencyKey: "k",
      }),
    ).toEqual({
      method: "POST",
      path: "/mcp/discover/decisions",
      body: { species: "A", decision: "no", timeZone: "UTC" },
      idempotencyKey: "k",
    });
    expect(req("propose_draft", { type: "wish", source: "s", content: {} }).body).toEqual({
      reference: null,
      taskId: null,
      type: "wish",
      source: "s",
      content: {},
    });
  });

  it("US-QS-03 the write tools accept the key and forward it to their route; the draft body carries no key", () => {
    const draft = tool("propose_draft");
    const args = { type: "wish", source: "s", content: {}, idempotencyKey: "k" };
    expect(checkArguments(draft, args)).toEqual([]);
    const sent = draft.request(args);
    expect(sent).toMatchObject({ method: "POST", path: "/mcp/drafts", idempotencyKey: "k" });
    expect(sent.body).not.toHaveProperty("idempotencyKey");
    expect(tool("claim_task").request({ taskId: "t", idempotencyKey: "k" })).toMatchObject({
      path: "/mcp/tasks/t/claim",
      idempotencyKey: "k",
    });
    expect(tool("decline_task").request({ taskId: "t", idempotencyKey: "k" })).toMatchObject({
      path: "/mcp/tasks/t/decline",
      idempotencyKey: "k",
    });
    expect(tool("claim_task").request({ taskId: "t" })).not.toHaveProperty("idempotencyKey");
  });

  it("US-BES-03 set_specimen_marker takes a text, null or nothing in it, and requires the argument (issue 2844)", () => {
    const mark = tool("set_specimen_marker");
    const args = { specimen: "Aloe – blau", idempotencyKey: "k" };
    expect(checkArguments(mark, { ...args, marker: null })).toEqual([]);
    expect(checkArguments(mark, { ...args, marker: "" })).toEqual([]);
    expect(checkArguments(mark, args)).not.toEqual([]);
    expect(mark.request({ ...args, marker: null })).toEqual({
      method: "POST",
      path: `/mcp/specimens/${encodeURIComponent("Aloe – blau")}/marker`,
      body: { marker: null },
      idempotencyKey: "k",
    });
    expect(mark.description).toContain("specimen.name_taken");
  });

  it("US-KI-14 FR-KI-14 the measurement and watering tools are class write and build the requests of the app's routes", () => {
    const measure = tool("record_measurement");
    expect([measure.operation, toolRight(measure)]).toEqual(["record_measurement", "write"]);
    const measureArgs = { specimen: "Aloe – blau", timeZone: "Europe/Berlin", value: 12.5 };
    expect(checkArguments(measure, { ...measureArgs, idempotencyKey: "k" })).toEqual([]);
    // A whole centimetre is a number of the schema too (the integer check of JSON types).
    expect(checkArguments(measure, { ...measureArgs, value: 3, idempotencyKey: "k" })).toEqual([]);
    expect(measure.request({ ...measureArgs, idempotencyKey: "k" })).toEqual({
      method: "POST",
      path: `/mcp/specimens/${encodeURIComponent("Aloe – blau")}/measurements`,
      body: { timeZone: "Europe/Berlin", value: 12.5 },
      idempotencyKey: "k",
    });
    const water = tool("record_watering");
    expect([water.operation, toolRight(water)]).toEqual(["record_watering", "write"]);
    expect(
      checkArguments(water, {
        specimens: ["blau"],
        timeZone: "Europe/Berlin",
        idempotencyKey: "k",
      }),
    ).toEqual([]);
    expect(
      checkArguments(water, { specimens: "blau", timeZone: "Europe/Berlin", idempotencyKey: "k" }),
    ).toHaveLength(1);
    expect(
      water.request({ specimens: ["blau"], timeZone: "Europe/Berlin", idempotencyKey: "k" }),
    ).toEqual({
      method: "POST",
      path: "/mcp/watering",
      body: { specimens: ["blau"], timeZone: "Europe/Berlin" },
      idempotencyKey: "k",
    });
    // US-QS-32: the description names the field of the answer that lists the new entries.
    expect(water.description).toContain("createdSpecimenIds");
  });

  it("US-KI-15 the tools of the locations and light zones are class write and build the requests of their routes", () => {
    for (const name of LIGHT_WRITES) expect([name, toolRight(tool(name))]).toEqual([name, "write"]);
    const change = tool("update_location");
    const args = { location: "Regal 2", lightZone: "3", idempotencyKey: "k" };
    expect(checkArguments(change, args)).toEqual([]);
    expect(checkArguments(change, { ...args, lightZone: null })).toEqual([]);
    expect(change.request(args)).toEqual({
      method: "POST",
      path: "/mcp/locations/Regal%202/update",
      body: { lightZone: "3" },
      idempotencyKey: "k",
    });
    expect(tool("apply_default_locations").request({ idempotencyKey: "k" })).toEqual({
      method: "POST",
      path: "/mcp/defaults/locations",
      body: {},
      idempotencyKey: "k",
    });
    const zone = tool("create_light_zone").inputSchema as {
      properties: object;
      required: string[];
    };
    expect(Object.keys(zone.properties)).toEqual([
      "name",
      "luxCeiling",
      "ppfd",
      "daylight",
      "idempotencyKey",
    ]);
    expect(zone.required).toEqual(["name", "luxCeiling", "idempotencyKey"]);
    expect(tool("update_light_zone").inputSchema["required"]).toEqual([
      "lightZone",
      "idempotencyKey",
    ]);
  });

  it("US-KI-15 US-LIC-05 the descriptions say which way the zone numbers run, as the default zones do", () => {
    const ceilings = ZONE_DEFAULT.map((z) => z.luxCeiling);
    expect(ceilings).toEqual([...ceilings].sort((a, b) => a - b));
    for (const name of [
      "list_light_zones",
      "create_location",
      "update_location",
      "create_light_zone",
      "update_light_zone",
      "apply_default_light_zones",
    ]) {
      expect(tool(name).description).toContain("zone 1 is cutting light");
      expect(tool(name).description).toContain("a higher number means more light");
    }
  });

  it("US-KI-15 US-LIC-05 the zone tools say that the first zone is the cutting light and stays first", () => {
    expect(tool("create_light_zone").description).toContain(
      "the first one created becomes zone 1, the cutting light, whatever its lux ceiling",
    );
    expect(tool("create_light_zone").description).toContain("apply_default_light_zones first");
    expect(tool("update_light_zone").description).toContain("Zone 1 keeps its place");
  });

  it("FR-KI-22 no human-only name is a tool, and the decided names are in the map of human-only names", () => {
    const toolNames = MCP_TOOLS.map((t) => t.name);
    const humanOnly = Object.keys(NOT_RELEASED_TOOLS);
    for (const name of humanOnly) expect(toolNames).not.toContain(name);
    for (const name of [
      "update_profile",
      "set_display_name",
      "subscribe_push",
      "unsubscribe_push",
      "set_calm_mode",
      "set_onboarding_style",
      "dismiss_onboarding_hint",
      "switch_feature",
      "account.switch_feature",
      "set_wish_visibility",
      "set_equipment_visibility",
      "decide_proposal",
      "list_review_proposals",
      "set_registration_mode",
      "create_invitation_code",
      "change_connection_rights",
      "revoke_connection",
      "accept_swap",
      "hand_over",
      "delete_account",
      "export_account",
    ])
      expect(humanOnly).toContain(name);
  });

  it("FR-KI-22 every subject of a human-only call has at least one name, so each call is reachable as a tool", () => {
    const subjects = new Set(Object.values(NOT_RELEASED_TOOLS));
    for (const subject of Object.keys(NOT_RELEASED_CALLS)) expect(subjects).toContain(subject);
  });
});
