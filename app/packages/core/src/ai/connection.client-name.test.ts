import { describe, expect, it, vi } from "vitest";
import { execute } from "../kernel";
import { InMemoryIdempotencyStore } from "../kernel/test-helpers";
import { aiAllowAgain, authorizeClient, type AiConnection } from "./connection";
import { nameByStatedClient, safeClientName, UNNAMED_AI_CLIENT } from "./connection.client-name";
import { InMemoryConnections } from "./test-helpers";

// US-KI-07 (issue 3397): the name of an AI client is the one the client states over MCP (`clientInfo`), so it is untrusted
// text. A client that states no usable name is shown as UNNAMED_AI_CLIENT, never by its client id (a UUID for a
// dynamically registered client). The sign-in token carries no name.
const now = new Date("2026-10-10T08:00:00Z");
const later = new Date("2026-10-10T09:00:00Z");
const UUID_CLIENT = "6f1c2b8e-7d4a-4b3e-9c1f-0a2b3c4d5e6f";
const WEB_CLIENT = "https://claude.ai/oauth/client";
const UUID_NAME = "0b9f7e3a-4c2d-4e8f-9a1b-2c3d4e5f6a7b";

const attempt = (connections: InMemoryConnections, clientId = UUID_CLIENT, at = now) =>
  authorizeClient(
    { connections },
    { userId: "anna", clientId, scope: "pflanzen:draft", needs: "read", now: at },
  );
const storedName = async (connections: InMemoryConnections, clientId = UUID_CLIENT) =>
  (await connections.latest("anna", clientId))?.clientName;

describe("US-KI-07 the offered name is safe text", () => {
  it("US-KI-07 keeps a plain name; the product name is no reason to refuse it", () => {
    expect(safeClientName("Claude")).toBe("Claude");
    expect(safeClientName("Claude Code (pflanzendex)")).toBe("Claude Code (pflanzendex)");
  });

  it("US-KI-07 accepts strings only", () => {
    for (const value of [undefined, null, 42, true, { name: "Claude" }, ["Claude"]])
      expect(safeClientName(value)).toBeNull();
  });

  it("US-KI-07 normalizes to Unicode NFC", () => {
    expect(safeClientName("Cafe\u0301")).toBe("Café");
  });

  it("US-KI-07 strips bidi overrides, isolates, byte order marks and zero width characters", () => {
    expect(safeClientName("Cl\u202Eaude\u202C")).toBe("Claude");
    expect(safeClientName("\u2066Claude\u2069")).toBe("Claude");
    expect(safeClientName("Cla\u200Bude")).toBe("Claude");
    expect(safeClientName("\uFEFFClaude")).toBe("Claude");
  });

  it("US-KI-07 removes default-ignorable characters such as the Hangul filler; filler only is no name", () => {
    expect(safeClientName("Anna\u3164 Pflanze")).toBe("Anna Pflanze");
    expect(safeClientName("Anna\uFE0F")).toBe("Anna");
    expect(safeClientName("\u3164\u115F")).toBeNull();
  });

  it("US-KI-07 removes control characters and turns newline and tab into a space", () => {
    expect(safeClientName("Claude\u0000\u0007\n\tCode")).toBe("Claude Code");
    expect(safeClientName("a\u0085b")).toBe("a b");
  });

  it("US-KI-07 removes line and paragraph separators", () => {
    expect(safeClientName("a\u2028b\u2029c")).toBe("abc");
  });

  it("US-KI-07 collapses whitespace, including no-break spaces, and trims", () => {
    expect(safeClientName("  Claude \u00A0  Code  ")).toBe("Claude Code");
  });

  it("US-KI-07 removes lone surrogates", () => {
    expect(safeClientName("Claude\uD800 Code")).toBe("Claude Code");
  });

  it("US-KI-07 keeps at most three combining marks on one base character", () => {
    expect(safeClientName("x" + "\u0303".repeat(10))).toBe("x" + "\u0303".repeat(3));
  });

  it("US-KI-07 cuts to 100 code points and never splits an emoji", () => {
    const cut = safeClientName("a".repeat(99) + "🌵🌵");
    expect(cut).toBe("a".repeat(99) + "🌵");
    expect([...(cut ?? "")]).toHaveLength(100);
    expect(safeClientName("a".repeat(150))).toBe("a".repeat(100));
  });

  it("US-KI-07 counts code points and not UTF-16 units when it cuts", () => {
    const cut = safeClientName("🌵x".repeat(60)) ?? "";
    expect([...cut]).toHaveLength(100);
    expect(cut.length).toBe(150);
  });

  it("US-KI-07 is null for an empty text, for invisible characters only and for text without a letter or digit", () => {
    for (const value of ["", "   ", "\u200B\u2060\u00AD\uFEFF", "🌵 ✿ --", "—"])
      expect(safeClientName(value)).toBeNull();
  });

  it("US-KI-07 is null for a UUID in any letter case, and a UUID inside a longer name stays", () => {
    expect(safeClientName(UUID_NAME)).toBeNull();
    expect(safeClientName(UUID_NAME.toUpperCase())).toBeNull();
    expect(safeClientName(`Client ${UUID_NAME}`)).toBe(`Client ${UUID_NAME}`);
  });

  it("US-KI-07 the fixed text of an unnamed client is the German name and is itself a safe name", () => {
    expect(UNNAMED_AI_CLIENT).toBe("Unbenannter KI-Client");
    expect(safeClientName(UNNAMED_AI_CLIENT)).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 reads at most 512 UTF-16 units: a megabyte of combining marks is cut before NFC and stays fast", () => {
    const marks = "\u0315\u0300".repeat(512 * 1024);
    const started = Date.now();
    expect(safeClientName(marks)).toBeNull();
    expect(safeClientName(`${marks}Claude`)).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("US-KI-07 a new connection is unnamed until the client states its name", () => {
  it("US-KI-07 a new connection starts as 'Unbenannter KI-Client', never as the client id", async () => {
    const connections = new InMemoryConnections();
    const r = await attempt(connections);
    expect(r.ok && r.value.connection.clientName).toBe(UNNAMED_AI_CLIENT);
    expect(await storedName(connections)).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 a stored client id is replaced by the unnamed text on the next call", async () => {
    const connections = new InMemoryConnections();
    await connections.create(
      "anna",
      { clientId: UUID_CLIENT, clientName: UUID_CLIENT, rights: "drafts" },
      now,
    );
    const r = await attempt(connections, UUID_CLIENT, later);
    expect(r.ok && r.value.connection.clientName).toBe(UNNAMED_AI_CLIENT);
    expect(await storedName(connections)).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 a stored first 100 characters of a longer client id are replaced as well", async () => {
    const longId = "c".repeat(150);
    const connections = new InMemoryConnections();
    await connections.create(
      "anna",
      { clientId: longId, clientName: "c".repeat(100), rights: "drafts" },
      now,
    );
    await attempt(connections, longId, later);
    expect(await storedName(connections, longId)).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 a stored real name is kept by a call, and the call passes no name to the store", async () => {
    const connections = new InMemoryConnections();
    await connections.create(
      "anna",
      { clientId: UUID_CLIENT, clientName: "Claude", rights: "drafts" },
      now,
    );
    const touch = vi.spyOn(connections, "touch");
    const r = await attempt(connections, UUID_CLIENT, later);
    expect(r.ok && r.value.connection.clientName).toBe("Claude");
    expect(await storedName(connections)).toBe("Claude");
    expect(touch).toHaveBeenCalledTimes(1);
    expect(touch.mock.calls[0]?.[3]?.clientName).toBeUndefined();
  });

  it("US-KI-07 allowing a revoked client again carries no UUID over", async () => {
    const connections = new InMemoryConnections();
    const idempotency = new InMemoryIdempotencyStore();
    const made = await connections.create(
      "anna",
      { clientId: UUID_CLIENT, clientName: UUID_CLIENT, rights: "drafts" },
      now,
    );
    await connections.revoke("anna", made.id, later);
    const r = await execute(
      aiAllowAgain({ connections }, () => later),
      { idempotency },
      {
        context: { userId: "anna" },
        input: { id: made.id },
        idempotencyKey: "k-again",
      },
    );
    expect(r.ok && r.value.clientName).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 allowing a revoked client again keeps its real name", async () => {
    const connections = new InMemoryConnections();
    const idempotency = new InMemoryIdempotencyStore();
    const made = await connections.create(
      "anna",
      { clientId: UUID_CLIENT, clientName: "Claude", rights: "drafts" },
      now,
    );
    await connections.revoke("anna", made.id, later);
    const r = await execute(
      aiAllowAgain({ connections }, () => later),
      { idempotency },
      {
        context: { userId: "anna" },
        input: { id: made.id },
        idempotencyKey: "k-real",
      },
    );
    expect(r.ok && r.value.clientName).toBe("Claude");
  });
});

describe("US-KI-07 the name a client states over MCP (clientInfo, issue 3397)", () => {
  const connected = async (name = UNNAMED_AI_CLIENT, clientId = UUID_CLIENT) => {
    const connections = new InMemoryConnections();
    const connection: AiConnection = await connections.create(
      "anna",
      { clientId, clientName: name, rights: "drafts" },
      now,
    );
    return { connections, connection };
  };
  const stated = (
    connections: InMemoryConnections,
    connection: AiConnection,
    clientInfo: { title?: unknown; name?: unknown } | undefined,
  ) => nameByStatedClient({ connections }, "anna", connection, clientInfo);

  it("US-KI-07 a stated name names the fallback connection", async () => {
    const { connections, connection } = await connected();
    await stated(connections, connection, { name: "Claude Code" });
    expect(await storedName(connections)).toBe("Claude Code");
  });

  it("US-KI-07 the title wins over the name", async () => {
    const { connections, connection } = await connected();
    await stated(connections, connection, {
      title: "Claude Code (pflanzendex)",
      name: "claude-code",
    });
    expect(await storedName(connections)).toBe("Claude Code (pflanzendex)");
  });

  it("US-KI-07 without a usable title the name is taken; the client id stated as title is no name", async () => {
    const { connections, connection } = await connected(UNNAMED_AI_CLIENT, WEB_CLIENT);
    await stated(connections, connection, { title: WEB_CLIENT, name: "Claude" });
    expect(await storedName(connections, WEB_CLIENT)).toBe("Claude");
    const other = await connected(UNNAMED_AI_CLIENT, UUID_CLIENT);
    await stated(other.connections, other.connection, { title: UUID_NAME, name: "Claude Desktop" });
    expect(await storedName(other.connections)).toBe("Claude Desktop");
  });

  it("US-KI-07 a megabyte title of combining marks gives nothing; the name is read and stays fast", async () => {
    const { connections, connection } = await connected();
    const marks = "\u0315\u0300".repeat(512 * 1024);
    const started = Date.now();
    await stated(connections, connection, { title: marks, name: "Claude" });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(await storedName(connections)).toBe("Claude");
  });

  it("US-KI-07 nothing stated, or nothing usable, writes nothing and the known name stays", async () => {
    const { connections, connection } = await connected();
    const rename = vi.spyOn(connections, "rename");
    for (const clientInfo of [
      undefined,
      {},
      { title: 42, name: null },
      { title: "", name: "  " },
      { name: UUID_NAME },
      { name: "—" },
      { name: UUID_CLIENT },
    ])
      await stated(connections, connection, clientInfo);
    expect(rename).not.toHaveBeenCalled();
    expect(await storedName(connections)).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 a stored real name is kept when nothing is stated, the fallback is never written", async () => {
    const { connections, connection } = await connected("Claude");
    await stated(connections, connection, undefined);
    expect(await storedName(connections)).toBe("Claude");
  });

  it("US-KI-07 an unchanged name causes no rename call (core fake counts)", async () => {
    const { connections, connection } = await connected("Claude");
    const rename = vi.spyOn(connections, "rename");
    await stated(connections, connection, { name: "Claude" });
    expect(rename).not.toHaveBeenCalled();
  });

  it("US-KI-07 a changed name is written once through rename for this account and connection", async () => {
    const { connections, connection } = await connected("Claude");
    const rename = vi.spyOn(connections, "rename");
    await stated(connections, connection, { name: "Claude Code" });
    expect(rename).toHaveBeenCalledTimes(1);
    expect(rename).toHaveBeenCalledWith("anna", connection.id, "Claude Code");
  });

  it("US-KI-07 hostile stated values are sanitized before they are stored", async () => {
    const cases: [unknown, string][] = [
      ["Cl\u202Eaude\u202C", "Claude"],
      ["Claude\n\tCode\u0000", "Claude Code"],
      ["x".repeat(150), "x".repeat(100)],
    ];
    for (const [title, expected] of cases) {
      const { connections, connection } = await connected();
      await stated(connections, connection, { title });
      expect(await storedName(connections)).toBe(expected);
    }
  });

  it("US-KI-07 the store renames only an active connection of its own account, a revoked one keeps its name", async () => {
    const { connections, connection } = await connected();
    await connections.rename("ben", connection.id, "Fremd");
    expect(await storedName(connections)).toBe(UNNAMED_AI_CLIENT);
    await connections.rename("anna", connection.id, "Claude Code");
    expect(await storedName(connections)).toBe("Claude Code");
    await connections.revoke("anna", connection.id, later);
    await connections.rename("anna", connection.id, "Claude Desktop");
    expect(await storedName(connections)).toBe("Claude Code");
  });
});
