import { randomUUID } from "node:crypto";
import { InMemoryObjectStore, SPECIMEN_WRITES } from "@pflanzendex/core";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, type AppOptions } from "../../app";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-KI-07: connect the AI client and manage access (real PostgreSQL, `make db-up`).
let pool: Pool;
let admin: Pool;
const subA = `ki-${randomUUID()}`;
const subB = `ki-${randomUUID()}`;
const subC = `ki-${randomUUID()}`; // never connects a client (US-KI-08)
const subD = `ki-${randomUUID()}`; // connects with declared client names (US-KI-07, issue 3397)
const RESOURCE = "https://pflanzendex.example/mcp";
const CLIENT = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const UNNAMED = "Unbenannter KI-Client"; // US-KI-07 (issue 3397): the name of a client that declares none
// Web tokens: `valid:<sub>`. AI tokens: `ai|<sub>|<client>|<scope with + for space>|<client_name with + for space, optional>`.
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
const aiVerifier: TokenVerifier = async (token) => {
  const [kind, sub, client, scope, declared] = token.split("|");
  return kind === "ai"
    ? {
        sub,
        email: `${sub}@example.test`,
        name: "Test",
        email_verified: true,
        azp: client,
        scope: scope?.replace(/\+/g, " "),
        // The optional fifth segment is the `client_name` claim; without it the token has no such claim (US-KI-07).
        client_name: declared?.replace(/\+/g, " "),
      }
    : null;
};
const photos = new InMemoryObjectStore();
let app: ReturnType<typeof createApp>;
type Response = { status: number; body: Record<string, any>; headers: Headers }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(
  token: string | null,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "idempotency-key": randomUUID(),
  };
  if (token) headers["authorization"] = `Bearer ${token}`;
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined || method === "GET" ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: res.status,
    body: (await res.json()) as Record<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
    headers: res.headers,
  };
}
const web = (sub: string) => `valid:${sub}`;
const ai = (sub: string, scope: string, client = CLIENT, declared?: string) =>
  `ai|${sub}|${client}|${scope}${declared === undefined ? "" : `|${declared.replace(/ /g, "+")}`}`;
const list = async (sub: string) =>
  (await call(web(sub), "GET", "/ai/connections")).body["connections"];

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({
    reviewer,
    pool,
    media: { store: photos, processor: {} as never /* the photo is only read in these tests */ },
    ai: { verifier: aiVerifier, resource: RESOURCE, issuer: "https://login.example/realms/p" },
  });
  for (const sub of [subA, subB, subC, subD]) await call(web(sub), "GET", "/account");
});
afterAll(async () => {
  await admin.query(
    "delete from specimen where account_id in (select id from account where subject = any($1))",
    [[subA, subB, subC, subD]],
  );
  await admin.query(
    `delete from species where id in (select object_id from review_case
       where account_id in (select id from account where subject = any($1)))`,
    [[subA, subB, subC, subD]],
  );
  await admin.query("delete from account where subject = any($1)", [[subA, subB, subC, subD]]);
  await pool.end();
  await admin.end();
});

describe("US-KI-07 the AI interface announces its authorization server", () => {
  it("US-KI-07 serves the protected resource metadata (RFC 9728) with the sign-in service and our scopes", async () => {
    const r = await call(null, "GET", "/.well-known/oauth-protected-resource");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      resource: RESOURCE,
      authorization_servers: ["https://login.example/realms/p"],
      scopes_supported: ["pflanzen:read", "pflanzen:draft", "pflanzen:write"],
    });
  });

  it("US-KI-07 answers 401 with the metadata address for a missing token and for a token of the web app", async () => {
    for (const token of [null, web(subA), "garbage"]) {
      const r = await call(token, "GET", "/mcp/session");
      expect(r.status).toBe(401);
      expect(r.headers.get("www-authenticate")).toContain(
        'resource_metadata="https://pflanzendex.example/.well-known/oauth-protected-resource"',
      );
    }
  });

  it("US-KI-07 a token without one of our scopes is refused with the scope to request", async () => {
    const r = await call(ai(subA, "openid"), "GET", "/mcp/session");
    expect(r.status).toBe(403);
    expect(r.body["error"].code).toBe("ai.scope_insufficient");
    expect(r.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
  });
});

describe("US-KI-07 connect and manage", () => {
  it("US-KI-07 the first call connects the client with 'create drafts', the list shows it, the request is visible", async () => {
    expect(await list(subA)).toEqual([]);
    const r = await call(ai(subA, "pflanzen:write"), "GET", "/mcp/session");
    expect(r.body).toMatchObject({ rights: "drafts" });
    const [row] = await list(subA);
    expect(row).toMatchObject({
      clientId: CLIENT,
      clientName: UNNAMED,
      rights: "drafts",
      requestedRights: "write",
      revokedAt: null,
    });
    expect(row.lastUse).not.toBeNull();
  });

  it("US-KI-07 the keeper confirms the higher right; a stranger cannot see or change the connection (KI-R6)", async () => {
    const [row] = await list(subA);
    const foreign = await call(web(subB), "PUT", `/ai/connections/${row.id}/rights`, {
      rights: "write",
    });
    expect(foreign.status).toBe(404);
    expect(foreign.body["error"].code).toBe("ai.connection_not_found");
    expect(await list(subB)).toEqual([]);
    const own = await call(web(subA), "PUT", `/ai/connections/${row.id}/rights`, {
      rights: "write",
    });
    expect(own.status).toBe(200);
    expect((await call(ai(subA, "pflanzen:write"), "GET", "/mcp/session")).body["rights"]).toBe(
      "write",
    );
    expect(
      (await call(web(subA), "PUT", `/ai/connections/${row.id}/rights`, { rights: "root" })).status,
    ).toBe(400);
  });

  it("US-KI-07 a connection cannot manage connections: its token is not accepted on the keeper's routes (FR-KI-10)", async () => {
    const r = await call(ai(subA, "pflanzen:write"), "GET", "/ai/connections");
    expect(r.status).toBe(401);
  });

  it("US-KI-07 revoking takes effect at once, stays in the list, and only 'allow again' reconnects", async () => {
    const [row] = await list(subA);
    expect((await call(web(subB), "POST", `/ai/connections/${row.id}/revoke`)).status).toBe(404);
    expect((await call(web(subA), "POST", `/ai/connections/${row.id}/revoke`)).status).toBe(200);
    const denied = await call(ai(subA, "pflanzen:write"), "GET", "/mcp/session");
    expect(denied.status).toBe(401);
    expect(denied.body["error"].code).toBe("ai.connection_revoked");
    expect((await list(subA))[0].revokedAt).not.toBeNull();
    expect((await call(web(subA), "POST", `/ai/connections/${row.id}/allow-again`)).status).toBe(
      201,
    );
    expect((await call(ai(subA, "pflanzen:write"), "GET", "/mcp/session")).body["rights"]).toBe(
      "drafts",
    );
    expect(await list(subA)).toHaveLength(2);
  });

  it("US-KI-07 the same client of another account is a separate connection with its own rights", async () => {
    const r = await call(ai(subB, "pflanzen:read"), "GET", "/mcp/session");
    expect(r.body["rights"]).toBe("read");
    expect(await list(subB)).toHaveLength(1);
  });
});

describe("US-KI-07 the declared client name (issue 3397)", () => {
  const session = (name?: string, scope = "pflanzen:read") =>
    call(ai(subD, scope, CLIENT, name), "GET", "/mcp/session");
  const shownName = async () => (await list(subD))[0].clientName;
  // Writes the row as a connection made before issue 3397 holds it: the client id as its name. The owner role is
  // under the tenant rule, so the write runs in the account's context.
  const legacyName = async (sub: string, name: string) => {
    const id = (await admin.query("select id from account where subject = $1", [sub])).rows[0][
      "id"
    ];
    await withAccount(admin, id, (client) =>
      client.query("update ai_connection set client_name = $2 where account_id = $1", [id, name]),
    );
  };

  it("US-KI-07 a client that declares a name is listed and greeted by that name", async () => {
    const r = await session("Claude Code");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ client: "Claude Code", rights: "read" });
    expect((await list(subD))[0]).toMatchObject({ clientId: CLIENT, clientName: "Claude Code" });
  });

  it("US-KI-07 a later call with another declared name renames the connection and keeps its rights", async () => {
    const r = await session("Claude Desktop");
    expect(r.body).toMatchObject({ client: "Claude Desktop", rights: "read" });
    expect(await list(subD)).toHaveLength(1);
    expect(await shownName()).toBe("Claude Desktop");
  });

  it("US-KI-07 a later call that declares no name keeps the name it has", async () => {
    expect((await session()).body).toMatchObject({ client: "Claude Desktop" });
    expect(await shownName()).toBe("Claude Desktop");
  });

  it("US-KI-07 a UUID offered as the name never replaces a real name", async () => {
    const r = await session("6f1c2b8e-7d4a-4b3e-9c1f-0a2b3c4d5e6f");
    expect(r.body).toMatchObject({ client: "Claude Desktop" });
    expect(await shownName()).toBe("Claude Desktop");
  });

  it("US-KI-07 a connection that still holds the client id shows the unnamed text, and the next declared name renames it", async () => {
    await legacyName(subD, CLIENT);
    expect((await session()).body).toMatchObject({ client: UNNAMED });
    expect(await shownName()).toBe(UNNAMED);
    expect((await session("Claude Code")).body).toMatchObject({ client: "Claude Code" });
    expect(await shownName()).toBe("Claude Code");
  });

  it("US-KI-07 a declared name is cut to 100 characters", async () => {
    const r = await session("ä".repeat(120));
    expect(Array.from(r.body["client"] as string)).toHaveLength(100);
  });
});

describe("US-KI-02 daily status through the AI interface", () => {
  const status = (sub: string, scope = "pflanzen:read", zone = "Europe/Berlin") =>
    call(ai(sub, scope), "GET", `/mcp/status?timeZone=${zone}`);

  it("US-KI-02 needs a token of the AI audience, a right and a valid time zone", async () => {
    expect((await call(web(subA), "GET", "/mcp/status?timeZone=Europe/Berlin")).status).toBe(401);
    expect((await status(subA, "openid")).status).toBe(403);
    expect((await status(subA, "pflanzen:read", "Mars/Olympus")).status).toBe(400);
  });

  it("US-KI-02 answers the same list as Today for the connected account and nothing of other accounts", async () => {
    const own = await call(web(subA), "GET", "/today?timeZone=Europe/Berlin");
    const viaAi = await status(subA);
    expect(viaAi.status).toBe(200);
    expect(viaAi.body["items"]).toEqual(own.body["items"]);
    expect(viaAi.body["date"]).toBe(own.body["date"]);
    expect(viaAi.body["dataFields"]).toContain("items[].text");
    const other = await status(subB);
    expect(other.body["items"]).toEqual(
      (await call(web(subB), "GET", "/today?timeZone=Europe/Berlin")).body["items"],
    );
  });

  it("US-KI-02 every successful call shows in the keeper's log, not in anybody else's", async () => {
    const before = (await call(web(subB), "GET", "/ai/log")).body["log"].length;
    await status(subB);
    const mine = (await call(web(subB), "GET", "/ai/log")).body["log"];
    expect(mine).toHaveLength(before + 1);
    expect(mine[0]).toMatchObject({ operation: "status", clientName: UNNAMED });
    const logA = (await call(web(subA), "GET", "/ai/log")).body["log"];
    expect(logA.every((e: { id: string }) => e.id !== mine[0].id)).toBe(true);
    expect((await call(ai(subB, "pflanzen:read"), "GET", "/ai/log")).status).toBe(401);
  });

  it("US-KI-02 a revoked connection gets no status any more", async () => {
    const list = (await call(web(subB), "GET", "/ai/connections")).body["connections"];
    await call(web(subB), "POST", `/ai/connections/${list[0].id}/revoke`);
    expect((await status(subB)).body["error"].code).toBe("ai.connection_revoked");
  });
});

describe("US-KI-09 drafts through the AI interface", () => {
  const wish = (name: string) => ({
    type: "wish",
    source: "https://example.test/quelle",
    content: { name },
  });
  const propose = (sub: string, scope: string, payload: unknown) =>
    call(ai(sub, scope), "POST", "/mcp/drafts", payload);
  const drafts = async (sub: string) => (await call(web(sub), "GET", "/ai/drafts")).body["drafts"];
  const name = `Draft ${randomUUID()}`;

  it("US-KI-09 a client with only 'read' cannot deliver; incomplete content stores nothing", async () => {
    expect((await propose(subA, "pflanzen:read", wish(name))).status).toBe(403);
    expect((await propose(subA, "pflanzen:draft", { ...wish(name), content: {} })).status).toBe(
      400,
    );
    expect((await propose(subA, "pflanzen:draft", { ...wish(name), type: "nope" })).status).toBe(
      400,
    );
    expect(await drafts(subA)).toEqual([]);
  });

  it("US-KI-09 US-KI-05 a delivered wish is a draft, not a wish, until the keeper adopts it", async () => {
    const r = await propose(subA, "pflanzen:draft", wish(name));
    expect(r.status).toBe(201);
    expect(JSON.stringify((await call(web(subA), "GET", "/wishes/candidates")).body)).not.toContain(
      name,
    );
    const [d] = await drafts(subA);
    expect(d).toMatchObject({
      type: "wish",
      status: "open",
      source: "https://example.test/quelle",
    });
    expect((await propose(subA, "pflanzen:draft", wish(name))).status).toBe(200);
    expect(await drafts(subA)).toHaveLength(1);
  });

  it("US-KI-09 KI-R6 a stranger sees, adopts and discards nothing", async () => {
    const [d] = await drafts(subA);
    expect(await drafts(subB)).toEqual([]);
    expect((await call(web(subB), "POST", `/ai/drafts/${d.id}/adopt`)).status).toBe(404);
    expect((await call(web(subB), "POST", `/ai/drafts/${d.id}/discard`)).status).toBe(404);
    expect((await call(ai(subA, "pflanzen:write"), "GET", "/ai/drafts")).status).toBe(401);
  });

  it("US-KI-09 adopting creates the wish through the same operation as the form, once", async () => {
    const [d] = await drafts(subA);
    const r = await call(web(subA), "POST", `/ai/drafts/${d.id}/adopt`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: d.id, status: "adopted" });
    expect(JSON.stringify((await call(web(subA), "GET", "/wishes/candidates")).body)).toContain(
      name,
    );
    expect((await call(web(subA), "POST", `/ai/drafts/${d.id}/adopt`)).status).toBe(409);
    expect((await drafts(subA))[0].status).toBe("adopted");
  });

  it("US-KI-09 a refused adoption (duplicate name) leaves the draft open; discard keeps it viewable", async () => {
    await propose(subA, "pflanzen:draft", wish(name));
    const open = (await drafts(subA)).find((d: { status: string }) => d.status === "open");
    const r = await call(web(subA), "POST", `/ai/drafts/${open.id}/adopt`);
    expect(r.body["error"].code).toBe("wish.name_taken");
    expect((await drafts(subA)).find((d: { id: string }) => d.id === open.id).status).toBe("open");
    expect((await call(web(subA), "POST", `/ai/drafts/${open.id}/discard`)).status).toBe(200);
    expect((await drafts(subA)).find((d: { id: string }) => d.id === open.id).status).toBe(
      "discarded",
    );
  });

  it("US-KI-10 the deliveries show in the log", async () => {
    const log = (await call(web(subA), "GET", "/ai/log")).body["log"];
    expect(log.some((e: { operation: string }) => e.operation === "propose_draft")).toBe(true);
  });
});

describe("US-KI-03 species profile as a draft", () => {
  const tag = randomUUID()
    .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
    .replace(/-/g, "")
    .slice(0, 10);
  const profile = {
    latinName: `Kidraft${tag} test`,
    germanName: `Kientwurf ${tag}`,
    difficulty: 2,
    standardLevel: 3,
    lightDemandLux: 40000,
    growthMeasure: "rosette_diameter",
    etiolationSigns: "Rosette streckt sich.",
    successCriteria: "Dichte, flache Rosette.",
    source: "https://de.wikipedia.org/wiki/Test",
  };
  const send = (content: unknown) =>
    call(ai(subA, "pflanzen:draft"), "POST", "/mcp/drafts", {
      type: "species",
      source: "https://de.wikipedia.org/wiki/Test",
      content,
    });
  const found = async (sub: string) =>
    JSON.stringify(
      (await call(web(sub), "GET", `/species?q=${profile.latinName.split(" ")[0]}`)).body,
    );

  it("US-KI-03 incomplete profiles and statements without a source are not stored", async () => {
    const incomplete = { ...profile, etiolationSigns: undefined };
    const r = await send(incomplete);
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain("etiolationSigns");
    const unsourced = { ...profile, source: undefined };
    expect(JSON.stringify((await send(unsourced)).body)).toContain("source");
  });

  it("US-KI-03 a complete profile is a draft; adopting creates a proposal like the form, visible only to the keeper", async () => {
    const r = await send(profile);
    expect(r.status).toBe(201);
    expect(await found(subA)).not.toContain(profile.latinName);
    const adopt = await call(web(subA), "POST", `/ai/drafts/${r.body["id"]}/adopt`);
    expect(adopt.status).toBe(200);
    expect(await found(subA)).toContain(profile.latinName);
    expect(await found(subB)).not.toContain(profile.latinName);
  });
});

describe("US-KI-04 photo assessment", () => {
  const tag = randomUUID()
    .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
    .replace(/-/g, "")
    .slice(0, 10);
  const OTHER = "https://other.client/oauth";
  let measurementId = "";
  const assessment = (quality = "etiolated", note: string | null = "Streckt sich.") => ({
    type: "photo_assessment",
    source: "Foto der Messung",
    content: { measurementId, quality, note },
  });
  const photoRequest = (token: string, id = measurementId) =>
    app.request(`/mcp/measurements/${id}/photo`, { headers: { authorization: `Bearer ${token}` } });

  beforeAll(async () => {
    const sp = await call(web(subA), "POST", "/species", {
      latinName: `Kifoto${tag} test`,
      germanName: `Kifoto ${tag}`,
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
    });
    const sid = (
      await call(web(subA), "POST", "/specimens", {
        speciesId: sp.body["id"],
        marker: "foto",
        timeZone: "Europe/Berlin",
      })
    ).body["id"];
    const m = await call(web(subA), "POST", `/specimens/${sid}/measurements`, {
      timeZone: "Europe/Berlin",
      value: 12.5,
    });
    measurementId = m.body["id"];
    const account = (await admin.query("select id from account where subject = $1", [subA])).rows[0]
      .id;
    await photos.put(account, "kifoto.webp", new Uint8Array([1, 2, 3]), "image/webp");
    await admin.query("update measurement set photo = 'kifoto.webp' where id = $1", [
      measurementId,
    ]);
  });

  it("US-KI-04 delivers the photo of the own account to a connected client with the read right, logged", async () => {
    const r = await photoRequest(ai(subA, "pflanzen:read"));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/webp");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    const log = (await call(web(subA), "GET", "/ai/log")).body["log"];
    expect(log.some((e: { operation: string }) => e.operation === "measurement_photo")).toBe(true);
  });

  it("US-KI-04 a stranger's client gets nothing: the photo looks like a missing one (P-04, KI-R6)", async () => {
    expect((await photoRequest(ai(subB, "pflanzen:read", OTHER))).status).toBe(404);
    expect((await photoRequest(web(subA))).status).toBe(401);
  });

  it("US-KI-04 the client suggests quality and note as a draft; nothing is written before adoption", async () => {
    const r = await call(ai(subA, "pflanzen:draft"), "POST", "/mcp/drafts", assessment());
    expect(r.status).toBe(201);
    const view = async () =>
      (
        await admin.query("select quality, note, rated_by from measurement where id = $1", [
          measurementId,
        ])
      ).rows[0];
    expect(await view()).toMatchObject({ quality: "healthy", rated_by: "keeper" });
    const bad = await call(ai(subA, "pflanzen:draft"), "POST", "/mcp/drafts", assessment("great"));
    expect(bad.status).toBe(400);
    const adopt = await call(web(subA), "POST", `/ai/drafts/${r.body["id"]}/adopt`);
    expect(adopt.status).toBe(200);
    expect(await view()).toMatchObject({
      quality: "etiolated",
      note: "Streckt sich.",
      rated_by: "ai_adopted",
    });
  });

  it("US-KI-04 adopting a draft for a foreign or photoless measurement is refused and writes nothing", async () => {
    const r = await call(
      ai(subB, "pflanzen:draft", `${OTHER}-draft`),
      "POST",
      "/mcp/drafts",
      assessment("healthy", null),
    );
    expect(r.status).toBe(201);
    const adopt = await call(web(subB), "POST", `/ai/drafts/${r.body["id"]}/adopt`);
    expect(adopt.body["error"].code).toBe("measurement.not_found");
    expect(
      (await admin.query("select quality from measurement where id = $1", [measurementId])).rows[0]
        .quality,
    ).toBe("etiolated");
  });
});

describe("US-KI-08 tasks from the app to the AI client", () => {
  const create = (sub: string, type: string, reference: string) =>
    call(web(sub), "POST", "/ai/tasks", { type, reference });
  const tasks = async (sub: string) => (await call(web(sub), "GET", "/ai/tasks")).body;
  const find = async (sub: string, id: string) =>
    (await tasks(sub))["tasks"].find((t: { id: string }) => t.id === id);
  const zone = `${2 + (Date.now() % 3)}`;
  let speciesTask = "";

  it("US-KI-08 without a connected client no task arises; the text can still be copied", async () => {
    // subC has no connection at all.
    const refused = await create(subC, "species_profile", "Aloe vera");
    expect([refused.status, refused.body["error"]?.code]).toEqual([409, "ai.no_client"]);
    const t = await tasks(subC);
    expect([t["clientConnected"], t["tasks"]]).toEqual([false, []]);
    const preview = await call(web(subC), "POST", "/ai/tasks/preview", {
      type: "wish_candidates",
      reference: "3",
    });
    expect(preview.status).toBe(200);
    expect(preview.body["prompt"]).toContain("Lichtzone 3");
    expect(await tasks(subC)).toMatchObject({ tasks: [] });
  });

  it("US-KI-08 a task has type, reference and status and carries the prompt for the client", async () => {
    await call(ai(subA, "pflanzen:draft"), "GET", "/mcp/session");
    const bad = await create(subA, "species_profile", "");
    expect(bad.status).toBe(400);
    const r = await create(subA, "species_profile", "Aloe vera");
    expect(r.status).toBe(200);
    speciesTask = r.body["task"].id;
    expect(r.body["task"]).toMatchObject({ type: "species_profile", status: "open" });
    expect(r.body["task"].prompt).toContain(
      `https://pflanzendex.example/mcp/tasks/${speciesTask}/claim`,
    );
    expect(r.body["task"].prompt).not.toMatch(/bearer|token/i);
    expect((await create(subA, "species_profile", "Aloe vera")).body["task"].id).toBe(speciesTask);
  });

  it("US-KI-08 the client lists, claims and the keeper sees in progress; a read client cannot claim", async () => {
    const listed = await call(ai(subA, "pflanzen:read"), "GET", "/mcp/tasks");
    expect(listed.body["tasks"].map((t: { id: string }) => t.id)).toContain(speciesTask);
    expect(
      (await call(ai(subA, "pflanzen:read"), "POST", `/mcp/tasks/${speciesTask}/claim`)).status,
    ).toBe(403);
    const claimed = await call(
      ai(subA, "pflanzen:draft"),
      "POST",
      `/mcp/tasks/${speciesTask}/claim`,
    );
    expect(claimed.body).toMatchObject({ status: "in_progress" });
    expect((await find(subA, speciesTask)).status).toBe("in_progress");
  });

  it("US-KI-08 KI-R6 a stranger sees and changes no task, a web token has no way to the client routes", async () => {
    expect((await call(web(subB), "POST", `/ai/tasks/${speciesTask}/cancel`)).status).toBe(404);
    expect(
      (await call(ai(subB, "pflanzen:draft"), "POST", `/mcp/tasks/${speciesTask}/claim`)).status,
    ).toBe(401);
    expect((await call(web(subA), "GET", "/mcp/tasks")).status).toBe(401);
    expect((await call(ai(subA, "pflanzen:read"), "GET", "/ai/tasks")).status).toBe(401);
  });

  it("US-KI-08 US-KI-09 the draft with the task id completes the task; the keeper still adopts it", async () => {
    const made = await create(subA, "wish_candidates", zone);
    const id = made.body["task"].id;
    const name = `Taskwish ${randomUUID()}`;
    const send = (taskId: string, type = "wish") =>
      call(ai(subA, "pflanzen:draft"), "POST", "/mcp/drafts", {
        type,
        taskId,
        source: "https://example.test/q",
        content: { name },
      });
    expect((await send(id, "species")).status).toBe(400);
    expect((await send(randomUUID())).body["error"].code).toBe("ai.task_not_found");
    const r = await send(id);
    expect(r.status).toBe(201);
    expect(await find(subA, id)).toMatchObject({ status: "done", draftId: r.body["id"] });
    expect(JSON.stringify((await call(web(subA), "GET", "/wishes/candidates")).body)).not.toContain(
      name,
    );
  });

  it("US-KI-08 a cancelled or declined task takes no draft and stays visible", async () => {
    const id = (await create(subA, "wish_candidates", "4")).body["task"].id;
    expect((await call(web(subA), "POST", `/ai/tasks/${id}/cancel`)).body).toMatchObject({
      status: "declined",
    });
    expect((await call(web(subA), "POST", `/ai/tasks/${id}/cancel`)).body["error"].code).toBe(
      "ai.task_closed",
    );
    const r = await call(ai(subA, "pflanzen:draft"), "POST", "/mcp/drafts", {
      type: "wish",
      taskId: id,
      source: "s",
      content: { name: "Closed" },
    });
    expect(r.body["error"].code).toBe("ai.task_closed");
    expect((await find(subA, id)).status).toBe("declined");
    const other = (await create(subA, "species_profile", "Gasteria")).body["task"].id;
    expect(
      (await call(ai(subA, "pflanzen:draft"), "POST", `/mcp/tasks/${other}/decline`)).body,
    ).toMatchObject({ status: "declined" });
  });

  it("US-KI-08 US-KI-10 claiming and listing show in the log", async () => {
    const log = (await call(web(subA), "GET", "/ai/log")).body["log"];
    const ops = log.map((e: { operation: string }) => e.operation);
    expect(ops).toEqual(expect.arrayContaining(["list_tasks", "claim_task", "decline_task"]));
  });
});

describe("US-QS-03 the AI client's write routes refuse a call without the key", () => {
  // Its own keeper, connected before the calls, so the guard's right is the default "create drafts".
  const subD = `ki-${randomUUID()}`;
  const token = ai(subD, "pflanzen:draft");
  // A call without `Idempotency-Key`: the guard runs first, then the route answers before it reads anything.
  const bare = async (path: string) => {
    const res = await app.request(path, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: "{}",
    });
    return { status: res.status, body: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const taskStatus = async (id: string) =>
    (await call(web(subD), "GET", "/ai/tasks")).body["tasks"].find(
      (t: { id: string }) => t.id === id,
    )?.status;

  beforeAll(async () => {
    await call(web(subD), "GET", "/account");
    await call(token, "GET", "/mcp/session");
  });
  afterAll(async () => {
    await admin.query("delete from account where subject = $1", [subD]);
  });

  it("US-QS-03 a draft without the key answers 400 idempotency.key_missing and stores no draft", async () => {
    const before = (await call(web(subD), "GET", "/ai/drafts")).body["drafts"].length;
    const res = await app.request("/mcp/drafts", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ type: "wish", source: "s", content: { name: "Keyless" } }),
    });
    expect([res.status, ((await res.json()) as { error: { code: string } }).error.code]).toEqual([
      400,
      "idempotency.key_missing",
    ]);
    expect((await call(web(subD), "GET", "/ai/drafts")).body["drafts"]).toHaveLength(before);
  });

  it("US-QS-03 a claim and a decline without the key answer 400 and leave the tasks open", async () => {
    const claimed = (
      await call(web(subD), "POST", "/ai/tasks", { type: "species_profile", reference: "Aloe" })
    ).body["task"].id as string;
    const declined = (
      await call(web(subD), "POST", "/ai/tasks", { type: "species_profile", reference: "Gasteria" })
    ).body["task"].id as string;
    expect((await bare(`/mcp/tasks/${claimed}/claim`)).body["error"].code).toBe(
      "idempotency.key_missing",
    );
    expect((await bare(`/mcp/tasks/${declined}/decline`)).status).toBe(400);
    expect([await taskStatus(claimed), await taskStatus(declined)]).toEqual(["open", "open"]);
  });
});

describe("US-KI-14 a watering draft arises only through its tool", () => {
  const inbox = async () => JSON.stringify((await call(web(subA), "GET", "/ai/drafts")).body);

  it("US-KI-14 POST /mcp/drafts refuses record_watering (input.invalid on type) and stores nothing", async () => {
    const [connection] = (await list(subA)).filter(
      (c: { clientId: string }) => c.clientId === CLIENT,
    );
    await call(web(subA), "PUT", `/ai/connections/${connection.id}/rights`, { rights: "drafts" });
    const before = await inbox();
    const r = await call(ai(subA, "pflanzen:draft"), "POST", "/mcp/drafts", {
      type: "record_watering",
      source: "https://example.test/watering",
      content: { specimenIds: [], timeZone: "Europe/Berlin", date: "2026-10-01" },
    });
    expect(r.status).toBe(400);
    expect(r.body["error"]).toMatchObject({
      code: "input.invalid",
      details: [{ field: "type", code: "input.invalid" }],
    });
    expect(await inbox()).toBe(before);
  });

  it("US-KI-14 issue 3233 GET /mcp/draft-types lists the other types and no change of a plant", async () => {
    const r = await call(ai(subA, "pflanzen:read"), "GET", "/mcp/draft-types");
    expect(r.status).toBe(200);
    expect([...r.body["types"]].sort()).toEqual([
      "discover_decision",
      "photo_assessment",
      "species",
      "wish",
    ]);
  });

  it.each(SPECIMEN_WRITES)(
    "US-KI-14 issue 3233 POST /mcp/drafts refuses %s (input.invalid on type)",
    async (type) => {
      const r = await call(ai(subA, "pflanzen:draft"), "POST", "/mcp/drafts", {
        type,
        source: "https://example.test/change",
        content: { specimenId: randomUUID(), timeZone: "Europe/Berlin" },
      });
      expect(r.status).toBe(400);
      expect(r.body["error"]).toMatchObject({
        code: "input.invalid",
        details: [{ field: "type", code: "input.invalid" }],
      });
    },
  );
});
