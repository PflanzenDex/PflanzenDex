import { describe, expect, it } from "vitest";
import { appError, canonical, execute, failed, ok, orNull, shape, textField } from "../kernel";
import { InMemoryIdempotencyStore } from "../kernel/test-helpers";
import { aiAdoptDraft, aiDiscardDraft, aiDrafts, type DraftTypes } from "./drafts";
import { aiProposeDraft } from "./results/propose";
import { InMemoryAiLog, InMemoryDrafts } from "./test-helpers";
import { NO_CARE_NAMES } from "./writes/test-helpers";
import { SPECIMEN_WRITES, WATERING_WRITE } from "./writes/specs/specimen-write-specs";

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

  it.each(["constructor", "toString", "hasOwnProperty", "__proto__"])(
    "US-KI-09 issue 3233 a type named like a property of every object (%s) is refused like an unknown one",
    async (type) => {
      const s = setup();
      const r = await propose(s, { type });
      expect(code(r)).toBe("input.invalid");
      expect(!r.ok && r.error.details?.[0]?.field).toBe("type");
      expect(s.drafts.rows).toEqual([]);
    },
  );

  it.each(SPECIMEN_WRITES)(
    "US-KI-14 issue 3233 a change of a plant arises only through its tool: propose refuses %s and stores nothing",
    async (type) => {
      adopted.length = 0;
      const tool = {
        schema: (input: unknown) => ok(input),
        adopt: async (_user: string, content: unknown) => {
          adopted.push(content);
          return ok({ created: true });
        },
      };
      const s = { ...setup(), types: { ...types(), [type]: tool } };
      const r = await propose(s, {
        type,
        content: { specimenId: "plant-1", timeZone: "Europe/Berlin", date: "2026-10-01" },
      });
      expect(code(r)).toBe("input.invalid");
      expect(!r.ok && r.error.details?.[0]?.field).toBe("type");
      expect(s.drafts.rows).toEqual([]);
      expect(adopted).toEqual([]);
    },
  );

  it("US-KI-09 P-03 issue 3540 refuses a field the type does not know, names it, and stores nothing", async () => {
    adopted.length = 0;
    const s = setup();
    const r = await propose(s, { content: { name: "Aloe", note: "Zielzone 3" } });
    expect(code(r)).toBe("input.invalid");
    expect(!r.ok && r.error.details).toEqual([{ field: "note", code: "input.invalid" }]);
    expect(s.drafts.rows).toEqual([]);
    expect(adopted).toEqual([]);
  });

  it("US-KI-09 issue 3540 stores the delivered content, and a repeat of it is the same draft", async () => {
    const s = setup();
    const r = await propose(s, { content: { name: "Aloe" } });
    expect(r.ok && r.value.draft.content).toEqual({ name: "Aloe" });
    const again = await propose(s, { content: { name: "Aloe" } });
    expect(again.ok && again.value.created).toBe(false);
  });

  it("US-KI-09 P-10 issue 3540 names at most 20 unknown fields, in the order delivered", async () => {
    const s = setup();
    const content: Record<string, unknown> = { name: "Aloe" };
    for (let i = 0; i < 25; i += 1) content[`extra${i}`] = i;
    const r = await propose(s, { content });
    expect(!r.ok && r.error.details?.map((d) => d.field)).toEqual(
      Array.from({ length: 20 }, (_, i) => `extra${i}`),
    );
    expect(s.drafts.rows).toEqual([]);
  });

  it.each([
    ["a name of 100 characters", "x".repeat(100), "x".repeat(63) + "…"],
    ["a hidden character in the name", "note\u202e", "note"],
    ["a control character in the name", "Zielzone\u0000 3", "Zielzone 3"],
  ])(
    "US-KI-09 issue 3540 cuts and cleans the name of an unknown field: %s",
    async (_, key, field) => {
      const r = await propose(setup(), { content: { name: "Aloe", [key]: 1 } });
      expect(code(r)).toBe("input.invalid");
      expect(!r.ok && r.error.details).toEqual([{ field, code: "input.invalid" }]);
    },
  );

  it("US-KI-09 issue 3540 refuses a field the server sets itself (serverSet) like an unknown one", async () => {
    const s = setup();
    const wish = s.types["wish"];
    if (!wish) throw new Error("missing type");
    const serverField = {
      ...wish,
      schema: shape({
        name: textField("name", { min: 1, max: 50 }),
        aiSuggestion: orNull(textField("aiSuggestion", { min: 1, max: 20 })),
      }),
      serverSet: ["aiSuggestion"],
    };
    const r = await propose(
      { ...s, types: { wish: serverField } },
      { content: { name: "Aloe", aiSuggestion: "ja" } },
    );
    expect(code(r)).toBe("input.invalid");
    expect(!r.ok && r.error.details).toEqual([{ field: "aiSuggestion", code: "input.invalid" }]);
    expect(s.drafts.rows).toEqual([]);
  });

  it("US-KI-09 issue 3540 a draft stored before the rule, with an unknown field, stays listed and adopts", async () => {
    adopted.length = 0;
    const s = setup();
    const content = { name: "Aloe", note: "Zielzone 3" };
    await s.drafts.create(
      "anna",
      {
        connectionId: "c1",
        type: "wish",
        reference: null,
        content,
        contentKey: canonical(content),
        source: "https://example.test/a",
      },
      now,
    );
    const [listed] = await aiDrafts(s, "anna", now);
    expect(listed).toMatchObject({ type: "wish", status: "open" });
    const id = listed?.id ?? "";
    expect(
      code(
        await execute(
          aiAdoptDraft(s, () => now),
          { idempotency },
          call("anna", { id }),
        ),
      ),
    ).toBe("ok");
    expect(adopted).toEqual([content]);
    expect((await aiDrafts(s, "anna", now))[0]?.status).toBe("adopted");
  });

  it.each([
    [{ content: { name: "Aloe\u202e" } }, "name"],
    [{ content: { name: "Al\u0000oe" } }, "name"],
    [{ source: "Buch \u2066" }, "source"],
  ])(
    "US-KI-09 P-03 issue 3407 refuses text with a hidden or turning character in %o",
    async (over, field) => {
      const s = setup();
      const r = await propose(s, over);
      expect(code(r)).toBe("input.invalid");
      expect(!r.ok && r.error.details).toEqual([{ field, code: "input.invalid" }]);
      expect(s.drafts.rows).toEqual([]);
    },
  );

  it("US-KI-09 issue 3407 a line break in the text stays allowed", async () => {
    expect(code(await propose(setup(), { content: { name: "Aloe\nvera" } }))).toBe("ok");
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

  it("US-KI-09 P-10 issue 3405 the same content after the draft expired is a new open draft", async () => {
    const s = setup();
    await propose(s);
    const late = new Date(now.getTime() + 15 * 86_400_000);
    const again = await aiProposeDraft(s, {
      userId: "anna",
      connectionId: "c1",
      rights: "drafts",
      now: late,
      input: { type: "wish", source: "https://example.test/a", content: { name: "Aloe" } },
    });
    expect(again.ok && [again.value.created, again.value.draft.status]).toEqual([true, "open"]);
    expect((await aiDrafts(s, "anna", late)).map((d) => d.status)).toEqual(["open", "expired"]);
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

describe("US-KI-14 issue 3233 · a draft of a plant change names its plant", () => {
  const SPECIMEN = "00000000-0000-4000-8000-000000000009";
  const SECOND = "00000000-0000-4000-8000-000000000011";
  const collections: Record<string, { id: string; name: string }[]> = {
    anna: [
      { id: SPECIMEN, name: "Aloe vera – rot" },
      { id: SECOND, name: "Haworthia – blau" },
    ],
    ben: [{ id: "00000000-0000-4000-8000-000000000010", name: "Ficus" }],
  };
  const ONE_PLANT = SPECIMEN_WRITES.filter((w) => w !== "create_specimen" && w !== WATERING_WRITE);
  const asked: string[] = [];
  const SPECIES = "00000000-0000-4000-8000-000000000012";
  const speciesAsked: string[][] = [];
  const LOCATION = "00000000-0000-4000-8000-000000000021";
  const ZONE = "00000000-0000-4000-8000-000000000022";
  const POT = "00000000-0000-4000-8000-000000000023";
  const placesAsked: string[] = [];
  const plants = {
    ...NO_CARE_NAMES,
    specimens: async (userId: string) => {
      asked.push(userId);
      return (collections[userId] ?? []) as never;
    },
    // Only "anna" sees the species (her own proposal), like the species read of the app (P-04).
    locations: async (userId: string) => {
      placesAsked.push("locations");
      return userId === "anna" ? [{ id: LOCATION, name: "Regal 2" } as never] : [];
    },
    zones: async (userId: string) => {
      placesAsked.push("zones");
      return userId === "anna" ? [{ id: ZONE, name: "Zone 2" } as never] : [];
    },
    pots: async (userId: string) => {
      placesAsked.push("pots");
      return userId === "anna" ? [{ id: POT, name: "Tontopf" }] : [];
    },
    speciesNames: async (userId: string, ids: readonly string[]) => {
      speciesAsked.push([...ids].sort());
      const named = { name: "Bogenhanf", latinName: "Dracaena trifasciata" };
      return ids.map((id) => (userId === "anna" && id === SPECIES ? named : null));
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

  it.each(ONE_PLANT)("US-KI-14 issue 3233 names the plant of a draft of %s", async (type) => {
    const s = setup();
    await draft(s, "anna", type, { specimenId: SECOND });
    const [row] = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
    expect(row?.plantName).toBe("Haworthia – blau");
  });

  it.each([
    ["set_specimen_location", { locationId: LOCATION }, "locationName", "Regal 2", "locations"],
    ["create_specimen", { locationId: LOCATION }, "locationName", "Regal 2", "locations"],
    ["set_specimen_light_zone", { lightZoneId: ZONE }, "lightZoneName", "Zone 2", "zones"],
    ["create_specimen", { lightZoneId: ZONE }, "lightZoneName", "Zone 2", "zones"],
    ["repot_specimen", { potId: POT }, "potName", "Tontopf", "pots"],
  ] as const)(
    "US-KI-09 issue 3407 a draft of %s with %o carries its %s; another account's stays unnamed (P-04)",
    async (type, content, field, name, list) => {
      const s = setup();
      await draft(s, "anna", type, { specimenId: SPECIMEN, ...content });
      await draft(s, "ben", type, { specimenId: SPECIMEN, ...content });
      placesAsked.length = 0;
      const [own] = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
      expect(own?.[field]).toBe(name);
      expect(placesAsked).toEqual([list]);
      const [foreign] = await aiDrafts({ drafts: s.drafts, plants }, "ben", now);
      expect(foreign?.[field]).toBeNull();
    },
  );

  it("US-KI-09 issue 3407 an id in capital letters names the entry that adopting writes", async () => {
    const s = setup();
    const capital = "00000000-0000-4000-8000-0000000000AB";
    const id = capital.toLowerCase();
    const own = {
      ...plants,
      specimens: async () => [{ id, name: "Efeutute" }] as never,
      pots: async () => [{ id, name: "Tontopf" }],
    };
    await draft(s, "anna", "repot_specimen", { specimenId: SPECIMEN, potId: capital });
    const markers = [{ specimenId: capital, marker: "blau" }];
    await draft(s, "anna", "create_specimen", { speciesId: SPECIES, markers });
    const rows = await aiDrafts({ drafts: s.drafts, plants: own }, "anna", now);
    expect(rows.map((r) => [r.potName, r.plantNames])).toEqual([
      [undefined, ["Efeutute"]],
      ["Tontopf", undefined],
    ]);
  });

  it("US-KI-09 issue 3407 a draft that sets no place, no zone and no pot reads no list and has none of the names", async () => {
    const s = setup();
    await draft(s, "anna", "set_specimen_light_zone", { specimenId: SPECIMEN, lightZoneId: null });
    await draft(s, "anna", "repot_specimen", { specimenId: SPECIMEN, potId: null });
    await draft(s, "anna", "wish", { name: "Aloe", lightZoneId: ZONE, potId: POT });
    placesAsked.length = 0;
    for (const row of await aiDrafts({ drafts: s.drafts, plants }, "anna", now))
      for (const field of ["locationName", "lightZoneName", "potName", "plantNames"])
        expect(row).not.toHaveProperty(field);
    expect(placesAsked).toEqual([]);
  });

  it("US-KI-09 issue 3407 P-04 a watering names every plant once, a foreign one stays unnamed", async () => {
    const s = setup();
    const foreign = "00000000-0000-4000-8000-000000000010";
    await draft(s, "anna", WATERING_WRITE, { specimenIds: [SECOND, SPECIMEN, SECOND, foreign] });
    const [row] = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
    expect(row?.plantNames).toEqual(["Haworthia – blau", "Aloe vera – rot", null]);
  });

  it("US-KI-09 issue 3407 P-04 a new plant names the existing plants it gives a marker, in their order", async () => {
    const s = setup();
    const markers = [{ specimenId: SECOND, marker: "gelb" }, null, { specimenId: SPECIMEN }];
    await draft(s, "anna", "create_specimen", { speciesId: SPECIES, markers });
    await draft(s, "anna", "create_specimen", { speciesId: SPECIES, markers: [] });
    const rows = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
    expect(rows.map((r) => r.plantNames)).toEqual([
      undefined,
      ["Haworthia – blau", null, "Aloe vera – rot"],
    ]);
    for (const row of rows) expect(row).not.toHaveProperty("plantName");
  });

  it("US-KI-14 issue 3233 a watering of several plants is named by the first of them", async () => {
    const s = setup();
    await draft(s, "anna", WATERING_WRITE, { specimenIds: [SECOND, SPECIMEN] });
    const [row] = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
    expect(row?.plantName).toBe("Haworthia – blau");
  });

  it("US-KI-14 issue 3233 P-04 a plant of another account stays unnamed in every draft", async () => {
    const s = setup();
    await draft(s, "ben", "repot_specimen", { specimenId: SPECIMEN });
    await draft(s, "ben", WATERING_WRITE, { specimenIds: [SPECIMEN] });
    const rows = await aiDrafts({ drafts: s.drafts, plants }, "ben", now);
    expect(rows.map((r) => r.plantName)).toEqual([null, null]);
  });

  it.each([null, {}, { specimenIds: "all" }, { specimenIds: [] }, { specimenIds: [7] }])(
    "US-KI-14 issue 3233 a watering draft with the content %o stays unnamed and breaks nothing",
    async (content) => {
      const s = setup();
      await draft(s, "anna", WATERING_WRITE, content);
      const [row] = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
      expect(row?.plantName).toBeNull();
    },
  );

  it("US-KI-14 issue 3233 reads no plants when no draft changes an existing plant; a new plant has none", async () => {
    const s = setup();
    await draft(s, "anna", "wish", { name: "Aloe" });
    await draft(s, "anna", "create_specimen", { speciesId: SPECIMEN, specimenId: SECOND });
    asked.length = 0;
    const rows = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
    for (const row of rows) expect(row).not.toHaveProperty("plantName");
    expect(asked).toEqual([]);
  });

  it("US-KI-14 issue 3233 NFR-12 drafted new plants are named by their species in one read, each species once", async () => {
    const s = setup();
    await draft(s, "anna", "create_specimen", { speciesId: SPECIES });
    await draft(s, "anna", "create_specimen", { speciesId: SPECIES, marker: "links" });
    await draft(s, "anna", "create_specimen", { speciesId: SPECIMEN });
    await draft(s, "anna", "create_specimen", { speciesId: "no-id" });
    speciesAsked.length = 0;
    const rows = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
    const named = rows.map((r) => [(r.content as { speciesId: string }).speciesId, r.speciesName]);
    expect(named.sort()).toEqual(
      [
        [SPECIES, "Bogenhanf"],
        [SPECIES, "Bogenhanf"],
        [SPECIMEN, null],
        ["no-id", null],
      ].sort(),
    );
    expect(speciesAsked).toEqual([[SPECIMEN, SPECIES].sort()]);
    // US-QS-32 · SG-TYPE-06: the scientific name comes beside the name, so the inbox can set it in italics.
    const latin = rows.map((r) => r.speciesLatinName).filter((n) => n !== null);
    expect(latin).toEqual(["Dracaena trifasciata", "Dracaena trifasciata"]);
  });

  it("US-KI-14 issue 3233 P-04 a species the account does not see stays unnamed", async () => {
    const s = setup();
    await draft(s, "ben", "create_specimen", { speciesId: SPECIES });
    const [row] = await aiDrafts({ drafts: s.drafts, plants }, "ben", now);
    expect(row?.speciesName).toBeNull();
  });

  it.each([null, {}, { speciesId: 7 }, { speciesId: "s1" }])(
    "US-KI-14 issue 3233 a drafted new plant with the content %o has no species name and reads none",
    async (content) => {
      const s = setup();
      await draft(s, "anna", "create_specimen", content);
      speciesAsked.length = 0;
      const [row] = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
      expect(row?.speciesName).toBeNull();
      expect(speciesAsked).toEqual([]);
    },
  );

  it("US-KI-14 issue 3233 reads no species when no draft is a new plant", async () => {
    const s = setup();
    await draft(s, "anna", "repot_specimen", { specimenId: SPECIMEN });
    speciesAsked.length = 0;
    const [row] = await aiDrafts({ drafts: s.drafts, plants }, "anna", now);
    expect(row).not.toHaveProperty("speciesName");
    expect(speciesAsked).toEqual([]);
  });
});

describe("US-KI-09 KI-R3 issue 3410 · a draft carries what the keeper adopts besides its own values", () => {
  const PLANT = "00000000-0000-4000-8000-000000000031";
  const MEASUREMENT = "00000000-0000-4000-8000-0000000000ac";
  const SPECIES = "00000000-0000-4000-8000-000000000033";
  const SHELF = "00000000-0000-4000-8000-000000000034";
  const ZONE = "00000000-0000-4000-8000-000000000035";
  const asked: string[] = [];
  const own = <T>(userId: string, rows: readonly T[]) => (userId === "anna" ? rows : []);
  const plants = {
    ...NO_CARE_NAMES,
    specimens: async (userId: string) => own(userId, [{ id: PLANT, name: "Aloe – rot" }]) as never,
    locations: async (userId: string) => own(userId, [{ id: SHELF, name: "Regal 2" }]) as never,
    zones: async (userId: string) => own(userId, [{ id: ZONE, name: "Zone 3" }]) as never,
    pots: async () => [],
    speciesNames: async (_userId: string, ids: readonly string[]) => ids.map(() => null),
    measurementsById: async (userId: string, ids: readonly string[]) => {
      asked.push(`measurements ${ids.length}`);
      const row = { id: MEASUREMENT, specimenId: PLANT, date: "2026-10-01", value: 12.5 };
      return own(userId, [row]).filter((m) => ids.includes(m.id));
    },
    newPlantLocations: async (userId: string, list: readonly { readonly status: string }[]) => {
      asked.push(`locations ${list.map((plant) => plant.status).join(",")}`);
      return list.map((p) => (userId === "anna" && p.status === "cutting" ? SHELF : null));
    },
  };
  /** The port with every call noted, to compare the reads of one draft with those of many. */
  const noted = (calls: string[]) =>
    Object.fromEntries(
      Object.entries(plants).map(([name, value]) => [
        name,
        typeof value !== "function"
          ? value
          : (...args: never[]) => {
              calls.push(name);
              return (value as (...a: never[]) => unknown)(...args);
            },
      ]),
    ) as typeof plants;
  const inbox = async (type: string, content: unknown, userId = "anna", at = now) => {
    const s = setup();
    const draft = { connectionId: "c1", type, reference: null, content, source: "x" };
    await s.drafts.create(userId, { ...draft, contentKey: "k" }, now);
    asked.length = 0;
    return (await aiDrafts({ drafts: s.drafts, plants }, userId, at))[0];
  };

  it("US-KI-04 a photo assessment names its plant and its measurement, also by an id in capital letters", async () => {
    for (const measurementId of [MEASUREMENT, MEASUREMENT.toUpperCase()])
      expect(await inbox("photo_assessment", { measurementId, quality: "healthy" })).toMatchObject({
        plantName: "Aloe – rot",
        measurement: { date: "2026-10-01", value: 12.5 },
      });
  });

  it.each([{ measurementId: MEASUREMENT }, { measurementId: "no-id" }, null])(
    "US-KI-04 P-04 the measurement of another account and the content %o stay unknown",
    async (content) => {
      expect(await inbox("photo_assessment", content, "ben")).toMatchObject({
        plantName: null,
        measurement: null,
      });
    },
  );

  it("US-KI-05 a wish names its target zone, a zone of another account stays unknown (P-04)", async () => {
    const content = { name: "Hoya", targetZoneId: ZONE };
    expect((await inbox("wish", content))?.lightZoneName).toBe("Zone 3");
    expect((await inbox("wish", content, "ben"))?.lightZoneName).toBeNull();
    expect(await inbox("wish", { name: "Hoya" })).not.toHaveProperty("lightZoneName");
  });

  it("US-BES-02 an open new plant without a location carries the one adopting gives it, or null for unknown", async () => {
    const plant = { speciesId: SPECIES, timeZone: "Europe/Berlin" };
    const cutting = await inbox("create_specimen", { ...plant, status: "cutting" });
    expect(cutting?.addedLocationName).toBe("Regal 2");
    expect((await inbox("create_specimen", plant))?.addedLocationName).toBeNull();
    expect(asked).toEqual(["locations plant"]);
  });

  it("US-KI-09 NFR-12 the inbox reads with the same port calls for one new plant and for many", async () => {
    const read = async (count: number) => {
      const s = setup();
      for (let i = 0; i < count; i += 1) {
        const status = i % 2 === 0 ? "cutting" : "plant";
        const content = { speciesId: SPECIES, timeZone: "Europe/Berlin", status };
        const draft = { connectionId: "c1", type: "create_specimen", reference: null, content };
        await s.drafts.create("anna", { ...draft, source: "x", contentKey: `k${i}` }, now);
      }
      const calls: string[] = [];
      const rows = await aiDrafts({ drafts: s.drafts, plants: noted(calls) }, "anna", now);
      return { calls: calls.sort(), places: rows.map((r) => r.addedLocationName) };
    };
    const one = await read(1);
    const many = await read(6);
    expect(many.calls).toEqual(one.calls);
    expect(many.calls.filter((name) => name === "newPlantLocations")).toHaveLength(1);
    expect(many.places.filter((place) => place === "Regal 2")).toHaveLength(3);
    expect(many.places.filter((place) => place === null)).toHaveLength(3);
  });

  it("US-BES-02 a new plant with a location, a decided one and other drafts carry none and ask for none", async () => {
    const plant = { speciesId: SPECIES, timeZone: "Europe/Berlin" };
    const later = new Date("2026-12-24T08:00:00Z");
    const rows = [
      await inbox("create_specimen", { ...plant, locationId: SHELF }),
      await inbox("create_specimen", plant, "anna", later),
      await inbox("wish", { name: "Hoya" }),
    ];
    for (const row of rows) expect(row).not.toHaveProperty("addedLocationName");
    expect(asked).toEqual([]);
  });
});
