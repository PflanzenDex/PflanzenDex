import { describe, expect, it } from "vitest";
import { appError, failed, ok, type Result } from "../../../kernel";
import { InMemoryIdempotencyStore } from "../../../kernel/test-helpers";
import { aiDrafts } from "../../drafts";
import type { CollectionReadSource, SpecimenItem } from "../../reads/types";
import { InMemoryAiLog, InMemoryDrafts } from "../../test-helpers";
import { CLIENT_WRITES, type ClientWrite } from "../specs/write-specs";
import { InMemoryTreatmentPort, NO_CARE_NAMES } from "../test-helpers";
import { aiClientWrite } from "../write-call";
import type { ClientWriteSource, WriteRunner } from "../write-runner";
import type { MeasurementItem } from "./measurement-ref";

// US-KI-14 US-WAC-08: a saved measurement is corrected through the AI client, and a tick-off names its day (issue 3427).
const now = new Date("2026-12-28T23:30:00Z"); // already 29 December in Berlin (NFR-08)
const TZ = "Europe/Berlin";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const specimen = (id: number, name: string): SpecimenItem => ({
  id: uuid(id),
  name,
  speciesId: uuid(1),
  speciesName: "Echte Aloe",
  marker: null,
  status: "plant",
  location: null,
  lightZone: null,
  lightZoneSource: null,
  caughtAt: null,
  archivedAt: null,
});
const OWNED: Record<string, SpecimenItem[]> = {
  anna: [specimen(101, "Aloe"), specimen(102, "Kaktus")],
  ben: [specimen(201, "Orchidee")],
};
const measured = (id: number, date: string, value: number) => ({ id: uuid(id), date, value });
const ROWS = () =>
  new Map<string, MeasurementItem[]>([
    [
      uuid(101),
      [
        measured(501, "2026-12-20", 12),
        measured(502, "2026-12-10", 11),
        measured(503, "2026-12-10", 11.5),
      ],
    ],
    [uuid(102), [measured(504, "2026-12-01", 5)]],
    [uuid(201), [measured(601, "2026-12-20", 30)]],
  ]);
const owns = (userId: string, id: string) => (OWNED[userId] ?? []).some((s) => s.id === id);

function setup(check?: WriteRunner["check"]) {
  const calls: unknown[] = [];
  const rows = ROWS();
  const source: CollectionReadSource = {
    searchSpecies: async () => ({ species: [], more: false }),
    exactSpecies: async () => [],
    species: async () => null,
    speciesNames: async (_u, ids) => ids.map(() => null),
    specimens: async (u) => OWNED[u] ?? [],
    specimen: async () => null,
    locations: async () => [],
    zones: async () => [],
    measurements: async (u, id) => (owns(u, id) ? { measurements: rows.get(id) ?? [] } : null),
  };
  const runner = (write: ClientWrite): WriteRunner => ({
    name: `app.${write}`,
    schema: (input) => ok(input),
    run: async (_u, input) => {
      calls.push(input);
      return ok({ id: "after" });
    },
    ...(check ? { check } : {}),
  });
  const deps = {
    source,
    writes: Object.fromEntries(
      CLIENT_WRITES.map((w) => [w, runner(w)]),
    ) as unknown as ClientWriteSource,
    drafts: new InMemoryDrafts(),
    log: new InMemoryAiLog(),
    idempotency: new InMemoryIdempotencyStore(),
    treatments: new InMemoryTreatmentPort({
      anna: [
        {
          id: uuid(301),
          specimenId: uuid(101),
          reason: "Pilz",
          agent: null,
          dueAt: "2026-12-01",
          doneAt: null,
        },
      ],
    }),
    watering: { lastWatered: async () => new Map<string, string>() },
  };
  const send = (write: ClientWrite, input: unknown, rights: "drafts" | "write" = "write") =>
    aiClientWrite(deps, write, {
      userId: "anna",
      connectionId: uuid(900),
      rights,
      now,
      input,
      key: "k1",
    });
  const inbox = () =>
    aiDrafts(
      {
        drafts: deps.drafts,
        plants: {
          ...source,
          ...NO_CARE_NAMES,
          pots: async () => [],
          measurementsById: async (u, ids) =>
            [...rows]
              .filter(([specimenId]) => owns(u, specimenId))
              .flatMap(([specimenId, own]) => own.map((m) => ({ ...m, specimenId })))
              .filter((m) => ids.includes(m.id)),
        },
      },
      "anna",
      now,
    );
  return { deps, rows, calls, send, inbox };
}
const code = (r: Result<unknown>) => (r.ok ? "ok" : r.error.code);
const correction = (measurement: unknown, over: object = {}) => ({
  specimen: "Aloe",
  measurement,
  timeZone: TZ,
  date: "2026-12-21",
  value: 12.5,
  ...over,
});

describe("US-KI-14 US-WAC-08 a measurement is named by its specimen and its day or id", () => {
  it.each([
    ["the day", "2026-12-20", 501],
    ["the id", uuid(502).toUpperCase(), 502],
    ["the label of a candidate", "2026-12-10: 11.5", 503],
  ])("FR-KI-15 %s finds the measurement", async (_what, ref, id) => {
    const { calls, send, rows } = setup();
    const r = await send("correct_measurement", correction(ref, { quality: "healthy", note: "x" }));
    expect(calls).toEqual([
      {
        specimenId: uuid(101),
        measurementId: uuid(id),
        timeZone: TZ,
        date: "2026-12-21",
        value: 12.5,
      },
    ]);
    const before = rows.get(uuid(101))?.find((m) => m.id === uuid(id));
    expect(r.ok && r.value).toMatchObject({ mode: "written", before, after: { id: "after" } });
  });

  it("FR-KI-15 KI-R4 two measurements of one day are candidates with their values, nothing runs", async () => {
    const { calls, send } = setup();
    const r = await send("correct_measurement", correction("2026-12-10"));
    expect(code(r)).toBe("ai.reference_ambiguous");
    expect(!r.ok && r.error.data).toMatchObject({
      candidates: [
        { id: uuid(502), name: "2026-12-10: 11" },
        { id: uuid(503), name: "2026-12-10: 11.5" },
      ],
    });
    expect(calls).toEqual([]);
  });

  it.each([
    ["a part of a day", "2026-12-2"],
    ["a day without a measurement", "2026-12-19"],
    ["a measurement of another own plant", uuid(504)],
    ["a measurement of another account", uuid(601)],
  ])("FR-KI-15 P-04 %s is measurement.not_found, also as a draft", async (_what, ref) => {
    const { calls, deps, send } = setup();
    for (const rights of ["write", "drafts"] as const)
      expect(code(await send("correct_measurement", correction(ref), rights))).toBe(
        "measurement.not_found",
      );
    expect([calls, deps.drafts.rows]).toEqual([[], []]);
  });

  it("FR-KI-23 a specimen of another account is specimen.not_found; without a specimen nothing is looked up", async () => {
    const { send } = setup();
    for (const specimen of ["Orchidee", uuid(201)])
      expect(code(await send("correct_measurement", correction(uuid(601), { specimen })))).toBe(
        "specimen.not_found",
      );
    const none = await send("correct_measurement", correction("2026-12-20", { specimen: null }));
    expect(!none.ok && none.error.details).toEqual([{ field: "specimen", code: "input.invalid" }]);
  });

  it("FR-KI-02 a repeat after the day moved answers the first result and writes nothing again", async () => {
    const { calls, rows, send } = setup();
    const first = await send("correct_measurement", correction("2026-12-20"));
    rows.set(uuid(101), [measured(501, "2026-12-21", 12.5)]);
    expect(await send("correct_measurement", correction("2026-12-20"))).toEqual(first);
    expect(calls).toMatchObject([{ measurementId: uuid(501) }]);
  });
});

describe("US-KI-14 US-KI-09 a drafted correction shows what it replaces (KI-R3)", () => {
  const drafted = async () => {
    const s = setup();
    const r = await s.send("correct_measurement", correction("2026-12-20"), "drafts");
    expect(r.ok && r.value).toMatchObject({ mode: "draft", stepUp: { right: "write" } });
    expect(s.calls).toEqual([]);
    return s;
  };

  it("US-KI-09 an open draft names the plant and the measurement as it stands now", async () => {
    const { inbox, rows } = await drafted();
    expect((await inbox())[0]).toMatchObject({
      plantName: "Aloe",
      measurement: { date: "2026-12-20", value: 12 },
      content: { date: "2026-12-21", value: 12.5 },
    });
    rows.set(uuid(101), []);
    expect((await inbox())[0]?.measurement).toBeNull();
  });

  it("P-08 a decided draft no longer says what stood there", async () => {
    const { deps, inbox } = await drafted();
    const [stored] = deps.drafts.rows;
    if (stored) deps.drafts.rows[0] = { ...stored, status: "adopted" };
    expect((await inbox())[0]).not.toHaveProperty("measurement");
  });

  it("P-04 a stored id of another account names neither plant nor measurement", async () => {
    const { deps, inbox } = await drafted();
    const [stored] = deps.drafts.rows;
    const content = { specimenId: uuid(201), measurementId: uuid(601) };
    if (stored) deps.drafts.rows[0] = { ...stored, content };
    expect((await inbox())[0]).toMatchObject({ plantName: null, measurement: null });
  });
});

describe("US-KI-14 US-BEH-03 the day of a tick-off (issue 3427)", () => {
  const tick = { treatment: uuid(301), timeZone: TZ };

  it("US-BEH-03 the given day goes to the operation and into the draft; without one the draft keeps the day it was sent", async () => {
    const { calls, send } = setup();
    await send("complete_treatment", { ...tick, date: "2026-12-02" });
    expect(calls).toEqual([{ id: uuid(301), timeZone: TZ, date: "2026-12-02" }]);
    for (const [date, stored] of [
      ["2026-12-02", "2026-12-02"],
      [undefined, "2026-12-29"],
    ]) {
      const r = await send("complete_treatment", { ...tick, date }, "drafts");
      expect(r.ok && r.value.mode === "draft" && r.value.draft.content).toMatchObject({
        date: stored,
      });
    }
  });

  it.each([
    ["complete_treatment", { ...tick, date: "2027-01-01" }],
    ["correct_measurement", correction("2026-12-20", { date: "2027-01-01" })],
  ] as const)(
    "US-KI-03 %s: what the operation would refuse becomes no draft",
    async (write, input) => {
      const refusal = failed(appError("input.invalid"));
      const { deps, send } = setup(async () => refusal);
      expect(code(await send(write, input, "drafts"))).toBe("input.invalid");
      expect(deps.drafts.rows).toEqual([]);
      expect(deps.log.rows[0]?.effect).toBe("refused: input.invalid");
    },
  );
});
