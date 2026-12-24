import { describe, expect, it } from "vitest";
import { appError, execute, failed, ok, shape, textField } from "../kernel";
import { InMemoryIdempotencyStore } from "../kernel/test-helpers";
import { aiAdoptDraft, aiDiscardDraft, aiDrafts, type DraftTypes } from "./drafts";
import { aiProposeDraft } from "./results/propose";
import { InMemoryAiLog, InMemoryDrafts } from "./test-helpers";
import { WATERING_WRITE } from "./writes/specimen-write-specs";

const now = new Date("2026-10-10T08:00:00Z");
const idempotency = new InMemoryIdempotencyStore();
let counter = 0;
const adopted: unknown[] = [];
const types = (refuse = false): DraftTypes => ({
  wish: {
    schema: shape({ name: textField("name", { min: 1, max: 50 }) }),
    adopt: async (_user, content) => {
      if (refuse) return failed(appError("wish.name_taken"));
      adopted.push(content);
      return ok({ created: true });
    },
  },
});
const setup = (refuse = false) => ({
  drafts: new InMemoryDrafts(),
  log: new InMemoryAiLog(),
  types: types(refuse),
});
const propose = (
  s: ReturnType<typeof setup>,
  over: Record<string, unknown> = {},
  rights = "drafts" as const,
) =>
  aiProposeDraft(s, {
    userId: "anna",
    connectionId: "c1",
    rights,
    now,
    input: { type: "wish", source: "https://example.test/a", content: { name: "Aloe" }, ...over },
  });
const call = (userId: string | null, input: unknown) => ({
  context: { userId, timeZone: "Europe/Berlin" },
  input,
  idempotencyKey: `k${++counter}`,
});
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error?.code);

describe("US-KI-09 drafts instead of writing", () => {
  it("US-KI-09 US-KI-05 delivers a draft with source and connection, nothing is adopted by itself", async () => {
    adopted.length = 0;
    const s = setup();
    const r = await propose(s);
    expect(r.ok && r.value.created).toBe(true);
    expect((await aiDrafts(s, "anna", now))[0]).toMatchObject({
      type: "wish",
      status: "open",
      source: "https://example.test/a",
      connectionId: "c1",
    });
    expect(adopted).toEqual([]);
  });

  it("US-KI-09 needs the right 'create drafts' (KI-R8): a read connection stores nothing", async () => {
    const s = setup();
    expect(code(await propose(s, {}, "read" as never))).toBe("ai.scope_insufficient");
    expect(s.drafts.rows).toEqual([]);
  });

  it("US-KI-03 refuses a missing source, an unknown type and incomplete content; nothing is stored", async () => {
    const s = setup();
    expect(code(await propose(s, { source: "" }))).toBe("input.invalid");
    expect(code(await propose(s, { type: "profile" }))).toBe("input.invalid");
    const bad = await propose(s, { content: {} });
    expect(!bad.ok && bad.error.details?.[0]?.field).toBe("name");
    expect(s.drafts.rows).toEqual([]);
  });

  it("US-KI-14 a watering draft arises only through its tool: the client's propose refuses record_watering and stores nothing", async () => {
    adopted.length = 0;
    const watering = {
      schema: (input: unknown) => ok(input),
      adopt: async (_user: string, content: unknown) => {
        adopted.push(content);
        return ok({ created: true });
      },
    };
    const s = { ...setup(), types: { ...types(), [WATERING_WRITE]: watering } };
    const r = await propose(s, {
      type: WATERING_WRITE,
      source: "https://example.test/a",
      content: { specimenIds: ["plant-1"], timeZone: "Europe/Berlin", date: "2026-10-01" },
    });
    expect(code(r)).toBe("input.invalid");
    expect(!r.ok && r.error.details?.[0]?.field).toBe("type");
    expect(s.drafts.rows).toEqual([]);
    expect(adopted).toEqual([]);
  });

  it("US-KI-11 a refusal of the type's check (species.duplicate with the existing id) stores nothing", async () => {
    const s = setup();
    const existing = { id: "00000000-0000-4000-8000-000000000001", latinName: "Aloe vera" };
    const wish = s.types["wish"];
    if (!wish) throw new Error("missing type");
    const checked = {
      ...s,
      types: {
        wish: {
          ...wish,
          check: async () => failed(appError("species.duplicate", { data: { existing } })),
        },
      },
    };
    const r = await propose(checked);
    expect(code(r)).toBe("species.duplicate");
    expect(!r.ok && r.error.data).toEqual({ existing });
    expect(s.drafts.rows).toEqual([]);
  });

  it("US-KI-09 delivering the same content twice keeps one open draft", async () => {
    const s = setup();
    await propose(s);
    const again = await propose(s);
    expect(again.ok && again.value.created).toBe(false);
    expect(s.drafts.rows).toHaveLength(1);
  });

  it("US-KI-10 every delivery is logged with the type only", async () => {
    const s = setup();
    await propose(s);
    expect(s.log.rows[0]).toMatchObject({ operation: "propose_draft", effect: "draft: wish" });
  });

  it("US-KI-09 adopting runs the operation of the form once and the draft shows as adopted", async () => {
    adopted.length = 0;
    const s = setup();
    await propose(s);
    const id = s.drafts.rows[0]?.id;
    const op = aiAdoptDraft(s, () => now);
    expect(code(await execute(op, { idempotency }, call("anna", { id })))).toBe("ok");
    expect(adopted).toEqual([{ name: "Aloe" }]);
    expect((await aiDrafts(s, "anna", now))[0]?.status).toBe("adopted");
    expect(code(await execute(op, { idempotency }, call("anna", { id })))).toBe("ai.draft_closed");
  });

  it("US-KI-09 change and adopt: the keeper's content is validated by the same schema", async () => {
    adopted.length = 0;
    const s = setup();
    await propose(s);
    const id = s.drafts.rows[0]?.id;
    const op = aiAdoptDraft(s, () => now);
    expect(code(await execute(op, { idempotency }, call("anna", { id, content: {} })))).toBe(
      "input.invalid",
    );
    expect(
      code(
        await execute(op, { idempotency }, call("anna", { id, content: { name: "Aloe vera" } })),
      ),
    ).toBe("ok");
    expect(adopted).toEqual([{ name: "Aloe vera" }]);
  });

  it("US-KI-09 a refusal of the operation leaves the draft open and returns the refusal", async () => {
    const s = setup(true);
    await propose(s);
    const id = s.drafts.rows[0]?.id;
    const r = await execute(
      aiAdoptDraft(s, () => now),
      { idempotency },
      call("anna", { id }),
    );
    expect(code(r)).toBe("wish.name_taken");
    expect((await aiDrafts(s, "anna", now))[0]?.status).toBe("open");
  });

  it("US-KI-09 discarded drafts stay viewable and cannot be adopted", async () => {
    const s = setup();
    await propose(s);
    const id = s.drafts.rows[0]?.id;
    expect(
      code(
        await execute(
          aiDiscardDraft(s, () => now),
          { idempotency },
          call("anna", { id }),
        ),
      ),
    ).toBe("ok");
    expect((await aiDrafts(s, "anna", now))[0]?.status).toBe("discarded");
    expect(
      code(
        await execute(
          aiAdoptDraft(s, () => now),
          { idempotency },
          call("anna", { id }),
        ),
      ),
    ).toBe("ai.draft_closed");
  });

  it("US-KI-09 an open draft expires after 14 days, stays viewable and cannot be adopted", async () => {
    const s = setup();
    await propose(s);
    const id = s.drafts.rows[0]?.id;
    const later = new Date(now.getTime() + 15 * 86400000);
    expect((await aiDrafts(s, "anna", later))[0]?.status).toBe("expired");
    expect(
      code(
        await execute(
          aiAdoptDraft(s, () => later),
          { idempotency },
          call("anna", { id }),
        ),
      ),
    ).toBe("ai.draft_closed");
  });

  it("US-KI-09 KI-R6 a stranger sees, adopts and discards nothing of another account", async () => {
    adopted.length = 0;
    const s = setup();
    await propose(s);
    const id = s.drafts.rows[0]?.id;
    expect(await aiDrafts(s, "ben", now)).toEqual([]);
    expect(
      code(
        await execute(
          aiAdoptDraft(s, () => now),
          { idempotency },
          call("ben", { id }),
        ),
      ),
    ).toBe("ai.draft_not_found");
    expect(
      code(
        await execute(
          aiDiscardDraft(s, () => now),
          { idempotency },
          call("ben", { id }),
        ),
      ),
    ).toBe("ai.draft_not_found");
    expect(adopted).toEqual([]);
  });
});

describe("US-KI-09 issue 3208 · a marker draft names its plant", () => {
  const SPECIMEN = "00000000-0000-4000-8000-000000000009";
  const collections: Record<string, { id: string; name: string }[]> = {
    anna: [{ id: SPECIMEN, name: "Aloe vera – rot" }],
    ben: [{ id: "00000000-0000-4000-8000-000000000010", name: "Ficus" }],
  };
  const asked: string[] = [];
  const plants = {
    specimens: async (userId: string) => {
      asked.push(userId);
      return (collections[userId] ?? []) as never;
    },
  };
  const draft = async (
    s: ReturnType<typeof setup>,
    userId: string,
    type: string,
    content: unknown,
  ) =>
    s.drafts.create(
      userId,
      {
        connectionId: "c1",
        type,
        reference: null,
        content,
        contentKey: JSON.stringify(content),
        source: "write",
      },
      now,
    );

  it("US-KI-09 issue 3208 names the plant of a marker draft, for a new marker and for a removal", async () => {
    const s = setup();
    await draft(s, "anna", "set_specimen_marker", { specimenId: SPECIMEN, marker: "blau" });
    await draft(s, "anna", "set_specimen_marker", { specimenId: SPECIMEN, marker: null });
    const rows = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
    expect(rows.map((r) => r.plantName)).toEqual(["Aloe vera – rot", "Aloe vera – rot"]);
  });

  it("US-KI-09 issue 3208 P-04 the plant of another account has no name in the inbox", async () => {
    const s = setup();
    await draft(s, "ben", "set_specimen_marker", { specimenId: SPECIMEN, marker: "blau" });
    asked.length = 0;
    const [row] = await aiDrafts({ drafts: s.drafts, plants }, "ben", now);
    expect(row?.plantName).toBeNull();
    expect(asked).toEqual(["ben"]);
  });

  it("US-KI-09 issue 3208 reads no plants when no draft changes a marker", async () => {
    const s = setup();
    await draft(s, "anna", "wish", { name: "Aloe" });
    asked.length = 0;
    const [row] = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
    expect(row).not.toHaveProperty("plantName");
    expect(asked).toEqual([]);
  });
});
