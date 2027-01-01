import { describe, expect, it, vi } from "vitest";
import { execute } from "../kernel";
import { InMemoryIdempotencyStore } from "../kernel/test-helpers";
import { aiAllowAgain, authorizeClient } from "./connection";
import { safeClientName, UNNAMED_AI_CLIENT } from "./connection.client-name";
import { InMemoryConnections } from "./test-helpers";

// US-KI-07 (issue 3397): the name of an AI client is self-declared, so it is untrusted text. A client that declares no usable
// name is shown as UNNAMED_AI_CLIENT, never by its client id (a UUID for a dynamically registered client).
const now = new Date("2026-10-10T08:00:00Z");
const later = new Date("2026-10-10T09:00:00Z");
const UUID_CLIENT = "6f1c2b8e-7d4a-4b3e-9c1f-0a2b3c4d5e6f";
const WEB_CLIENT = "https://claude.ai/oauth/client";
const UUID_NAME = "0b9f7e3a-4c2d-4e8f-9a1b-2c3d4e5f6a7b";

const attempt = (
  connections: InMemoryConnections,
  clientName: unknown,
  clientId = UUID_CLIENT,
  at = now,
) =>
  authorizeClient(
    { connections },
    { userId: "anna", clientId, clientName, scope: "pflanzen:draft", needs: "read", now: at },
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
});

describe("US-KI-07 the name of a connection follows the client", () => {
  it("US-KI-07 a token without client_name connects as 'Unbenannter KI-Client', never as the client id", async () => {
    const connections = new InMemoryConnections();
    const r = await attempt(connections, undefined);
    expect(r.ok && r.value.connection.clientName).toBe(UNNAMED_AI_CLIENT);
    expect(await storedName(connections)).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 a UUID offered as the name is not stored", async () => {
    const connections = new InMemoryConnections();
    await attempt(connections, UUID_NAME);
    expect(await storedName(connections)).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 the client id offered as the name is no name", async () => {
    const connections = new InMemoryConnections();
    await attempt(connections, WEB_CLIENT, WEB_CLIENT);
    expect(await storedName(connections, WEB_CLIENT)).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 a stored client id is replaced by the declared name on the next call", async () => {
    const connections = new InMemoryConnections();
    await connections.create(
      "anna",
      { clientId: UUID_CLIENT, clientName: UUID_CLIENT, rights: "drafts" },
      now,
    );
    const r = await attempt(connections, "Claude Code (pflanzendex)", UUID_CLIENT, later);
    expect(r.ok && r.value.connection.clientName).toBe("Claude Code (pflanzendex)");
    expect(await storedName(connections)).toBe("Claude Code (pflanzendex)");
  });

  it("US-KI-07 a stored client id is replaced by the unnamed text when the call offers no name", async () => {
    const connections = new InMemoryConnections();
    await connections.create(
      "anna",
      { clientId: UUID_CLIENT, clientName: UUID_CLIENT, rights: "drafts" },
      now,
    );
    await attempt(connections, undefined, UUID_CLIENT, later);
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
    await attempt(connections, undefined, longId, later);
    expect(await storedName(connections, longId)).toBe(UNNAMED_AI_CLIENT);
  });

  it("US-KI-07 a stored real name is replaced by a new real name", async () => {
    const connections = new InMemoryConnections();
    await attempt(connections, "Claude");
    const r = await attempt(connections, "Claude Code (pflanzendex)", UUID_CLIENT, later);
    expect(r.ok && r.value.connection.clientName).toBe("Claude Code (pflanzendex)");
    expect(await storedName(connections)).toBe("Claude Code (pflanzendex)");
  });

  it("US-KI-07 a stored real name is kept when the call offers none", async () => {
    const connections = new InMemoryConnections();
    await attempt(connections, "Claude");
    const r = await attempt(connections, undefined, UUID_CLIENT, later);
    expect(r.ok && r.value.connection.clientName).toBe("Claude");
    expect(await storedName(connections)).toBe("Claude");
  });

  it("US-KI-07 a call that changes no name passes no name to the store", async () => {
    const connections = new InMemoryConnections();
    await attempt(connections, "Claude");
    const touch = vi.spyOn(connections, "touch");
    await attempt(connections, "Claude", UUID_CLIENT, later);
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
