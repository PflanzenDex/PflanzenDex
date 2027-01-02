import { describe, expect, it } from "vitest";
import {
  appError,
  calendarDateField,
  failed,
  idField,
  ok,
  orNull,
  shape,
  timeZoneField,
  type Result,
} from "../../kernel";
import { aiAdoptDraft, aiDiscardDraft, aiDrafts } from "../drafts";
import type { CollectionReadSource, SpecimenItem } from "../reads/types";
import { AI_OPERATION_CLASSES } from "../rights";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { InMemoryAiLog, InMemoryDrafts } from "../test-helpers";
import { DONE_ON, InMemoryTreatmentPort, NO_CARE_NAMES } from "./test-helpers";
import { CARE_WRITES } from "./specs/care-write-specs";
import { CLIENT_WRITES, type ClientWrite } from "./specs/write-specs";
import type { TreatmentItem } from "./refs/treatment-ref";
import { aiClientWrite } from "./write-call";
import type { ClientWriteSource, DraftForm, WriteRunner } from "./write-runner";
import { writeInputSchema } from "./write-schema";

// US-KI-14: the care through the AI client (treatments, care phase moves, measurement photos).
const now = new Date("2026-12-28T23:30:00Z"); // already 29 December in Berlin (NFR-08)
const TZ = "Europe/Berlin";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const specimen = (id: number, name: string, archivedAt: string | null = null): SpecimenItem => ({
  id: uuid(id),
  name,
  speciesId: uuid(1),
  speciesName: "Echte Aloe",
  marker: null,
  status: archivedAt ? "archived" : "plant",
  location: null,
  lightZone: null,
  lightZoneSource: null,
  caughtAt: null,
  archivedAt,
});
const treatment = (id: number, specimenId: number, over: Partial<TreatmentItem> = {}) => ({
  id: uuid(id),
  specimenId: uuid(specimenId),
  reason: "Wollläuse",
  agent: "Neemöl",
  dueAt: "2026-12-20",
  doneAt: null,
  ...over,
});
const SPECIMENS: Record<string, SpecimenItem[]> = {
  anna: [
    specimen(101, "Aloe – blau"),
    specimen(102, "Kaktus"),
    specimen(103, "Efeu", "2026-01-01"),
  ],
  ben: [specimen(201, "Orchidee")],
};
const TREATMENTS = {
  anna: [
    treatment(301, 101),
    treatment(302, 101, { dueAt: "2026-12-27" }),
    treatment(303, 102, { reason: "Pilz", agent: null }),
    treatment(304, 103, { reason: "Trauermücken" }),
  ],
  ben: [treatment(401, 201, { reason: "Schildläuse" })],
};
const LOCATIONS = [{ id: uuid(10), name: "Kühler Flur", kind: "indoor", lightZoneId: null }];
const source: CollectionReadSource = {
  searchSpecies: async () => ({ species: [], more: false }),
  exactSpecies: async () => [],
  species: async () => null,
  speciesNames: async (_u, ids) => ids.map(() => null),
  specimens: async (u) => SPECIMENS[u] ?? [],
  specimen: async () => null,
  locations: async (u) => (u === "anna" ? LOCATIONS : []),
  zones: async () => [],
  measurements: async () => null,
};

function setup(draft?: DraftForm, answer: Result<unknown> = ok({})) {
  const calls: unknown[] = [];
  const runner = (write: ClientWrite): WriteRunner => ({
    name: `app.${write}`,
    schema: (input) => ok(input),
    run: async (_u, input) => {
      calls.push(input);
      return answer;
    },
    ...(draft && write === "attach_measurement_photo" ? { draft } : {}),
  });
  const deps = {
    source,
    writes: Object.fromEntries(
      CLIENT_WRITES.map((w) => [w, runner(w)]),
    ) as unknown as ClientWriteSource,
    drafts: new InMemoryDrafts(),
    log: new InMemoryAiLog(),
    idempotency: new InMemoryIdempotencyStore(),
    treatments: new InMemoryTreatmentPort(TREATMENTS),
    watering: { lastWatered: async () => new Map<string, string>() },
  };
  return { deps, calls };
}
const call = (input: unknown, rights: "drafts" | "write" = "write", userId = "anna") => ({
  userId,
  connectionId: uuid(900),
  rights,
  now,
  input,
  key: "k1",
});
const code = (r: Result<unknown>) => (r.ok ? "ok" : r.error.code);
const lastEffect = (deps: ReturnType<typeof setup>["deps"]) =>
  deps.log.rows[deps.log.rows.length - 1]?.effect;

describe("US-KI-14 the care writes in core", () => {
  it("US-KI-14 FR-KI-12 every care write is released as 'write'", () => {
    for (const w of CARE_WRITES) expect([w, AI_OPERATION_CLASSES[w]]).toEqual([w, "write"]);
  });

  it("US-KI-14 FR-KI-17 a tick-off takes the treatment by reference and, optionally, the day it was done", () => {
    const check = shape({
      id: idField("id"),
      timeZone: timeZoneField("timeZone"),
      date: orNull(calendarDateField("date")),
    });
    const json = writeInputSchema("complete_treatment", check);
    expect(Object.keys(json["properties"] as object)).toEqual(["treatment", "timeZone", "date"]);
    expect(json["required"]).toEqual(["treatment", "timeZone"]);
  });

  it("US-KI-14 plan_treatment resolves the plants, passes the form's fields on and logs the plants, not the reason", async () => {
    const { deps, calls } = setup();
    const plan = { reason: "Thripse", agent: "Seife", date: "2026-12-30", count: 2 };
    const r = await aiClientWrite(
      deps,
      "plan_treatment",
      call({ ...plan, specimens: ["blau", uuid(102)], courseId: "x" }),
    );
    expect(r.ok && r.value).toMatchObject({ mode: "written", before: null });
    expect(calls).toEqual([{ ...plan, specimenIds: [uuid(101), uuid(102)] }]);
    expect(lastEffect(deps)).toBe(`written: app.plan_treatment ${uuid(101)} ${uuid(102)}`);
  });

  it("US-KI-14 confirm_care_phase_move shows the plants before and after; a date of the client is dropped", async () => {
    const { deps, calls } = setup();
    const r = await aiClientWrite(
      deps,
      "confirm_care_phase_move",
      call({ specimens: ["Kaktus"], timeZone: TZ, date: "2026-12-01" }),
    );
    expect(calls).toEqual([{ specimenIds: [uuid(102)], timeZone: TZ }]);
    expect(r.ok && r.value).toMatchObject({
      before: [{ id: uuid(102) }],
      after: [{ id: uuid(102) }],
    });
  });

  it.each(["plan_treatment", "confirm_care_phase_move"] as const)(
    "FR-KI-20 %s refuses a list above its bound before it resolves an entry",
    async (write) => {
      const { deps, calls } = setup();
      const r = await aiClientWrite(deps, write, call({ specimens: Array(101).fill("nix") }));
      expect(code(r)).toBe("input.invalid");
      expect(calls).toEqual([]);
    },
  );
});

describe("US-KI-14 FR-KI-15 a treatment by id or by name", () => {
  const complete = async (treatmentName: unknown, done: number[] = [], userId = "anna") => {
    const s = setup(undefined, ok({ treatment: { id: "after" }, changed: true }));
    for (const id of done) s.deps.treatments.done.add(uuid(id));
    const input = { treatment: treatmentName, timeZone: TZ };
    const r = await aiClientWrite(s.deps, "complete_treatment", call(input, "write", userId));
    return { ...s, r };
  };

  it.each([
    ["the id", uuid(302), 302],
    ["plant, reason and date", "Aloe – blau: Wollläuse, 2026-12-27", 302],
    ["a part that fits one", "Kaktus", 303],
  ])("FR-KI-15 %s finds the open treatment", async (_what, name, id) => {
    const { calls, r } = await complete(name);
    expect(calls).toEqual([{ id: uuid(id), timeZone: TZ }]);
    expect(r.ok && r.value).toMatchObject({ before: { id: uuid(id) }, after: { id: "after" } });
  });

  it("FR-KI-15 KI-R4 several fitting treatments are candidates and nothing runs", async () => {
    const { calls, r } = await complete("Aloe – blau");
    expect(code(r)).toBe("ai.reference_ambiguous");
    expect(!r.ok && r.error.data).toMatchObject({
      candidates: [{ id: uuid(301) }, { id: uuid(302) }],
    });
    expect(calls).toEqual([]);
  });

  it("US-BEH-03 a name whose treatment is done already still finds it, so a repeat gets the app's answer", async () => {
    expect((await complete("Kaktus", [303])).calls).toEqual([{ id: uuid(303), timeZone: TZ }]);
    // An open one goes first.
    expect((await complete("Aloe – blau", [301])).calls).toEqual([{ id: uuid(302), timeZone: TZ }]);
  });

  it("FR-KI-15 KI-R4 the exact name of a done treatment beats a part of another plant's open one", async () => {
    const twice = [
      treatment(311, 101, { reason: "Thripse" }),
      treatment(312, 102, { reason: "Kaktus: Thripse" }),
    ];
    const s = setup(undefined, ok({ treatment: { id: "after" }, changed: false }));
    const plants = [specimen(101, "Kaktus"), specimen(102, "Alter")];
    const deps = {
      ...s.deps,
      source: { ...source, specimens: async () => plants },
      treatments: new InMemoryTreatmentPort({ anna: twice }),
    };
    deps.treatments.done.add(uuid(311));
    const input = { treatment: "Kaktus: Thripse, 2026-12-20", timeZone: TZ };
    await aiClientWrite(deps, "complete_treatment", call(input));
    expect(s.calls).toEqual([{ id: uuid(311), timeZone: TZ }]);
  });

  it("FR-KI-15 no hit is treatment.not_found with the nearest open ones", async () => {
    const { r } = await complete("Orchidee");
    expect(!r.ok && r.error).toMatchObject({
      code: "treatment.not_found",
      details: [{ field: "treatment", code: "treatment.not_found" }],
    });
    expect(!r.ok && JSON.stringify(r.error.data)).not.toContain("Schildläuse");
  });

  it.each([uuid(401), "Orchidee: Schildläuse, 2026-12-20"])(
    "FR-KI-23 P-04 the treatment %s of another account is treatment.not_found, also as a draft",
    async (ref) => {
      expect(code((await complete(ref)).r)).toBe("treatment.not_found");
      const { deps } = setup();
      const input = { treatment: ref, timeZone: TZ };
      expect(code(await aiClientWrite(deps, "complete_treatment", call(input, "drafts")))).toBe(
        "treatment.not_found",
      );
      expect(deps.drafts.rows).toEqual([]);
    },
  );
});

describe("US-KI-14 US-KI-09 drafts of the care", () => {
  const asked: string[] = [];
  const inbox = (deps: ReturnType<typeof setup>["deps"], userId = "anna") =>
    aiDrafts(
      {
        drafts: deps.drafts,
        plants: {
          ...source,
          ...NO_CARE_NAMES,
          pots: async () => [],
          treatments: deps.treatments,
          moveTargets: async (_u, day) => {
            asked.push(day);
            return new Map([
              [uuid(101), uuid(10)],
              [uuid(102), null],
            ]);
          },
        },
      },
      userId,
      now,
    );
  const drafted = async (write: ClientWrite, input: unknown) => {
    const s = setup();
    const r = await aiClientWrite(s.deps, write, call(input, "drafts"));
    expect(r.ok && r.value).toMatchObject({ mode: "draft", stepUp: { right: "write" } });
    expect(s.calls).toEqual([]);
    return s;
  };

  it("US-KI-14 NFR-08 a tick-off keeps the day it was sent and names its treatment and plant", async () => {
    const { deps } = await drafted("complete_treatment", { treatment: uuid(302), timeZone: TZ });
    const [row] = await inbox(deps);
    expect(row?.content).toEqual({ id: uuid(302), timeZone: TZ, date: "2026-12-29" });
    expect(row).toMatchObject({
      plantName: "Aloe – blau",
      treatment: { reason: "Wollläuse", agent: "Neemöl", dueAt: "2026-12-27", doneAt: null },
    });
    // KI-R3: ticked off in the app meanwhile; adopting then keeps that day.
    deps.treatments.done.add(uuid(302));
    expect((await inbox(deps))[0]?.treatment).toMatchObject({ doneAt: DONE_ON });
  });

  it("US-KI-09 P-04 a stored tick-off of another account's treatment names neither treatment nor plant", async () => {
    const { deps } = await drafted("complete_treatment", { treatment: uuid(302), timeZone: TZ });
    const [stored] = deps.drafts.rows;
    if (stored) deps.drafts.rows[0] = { ...stored, content: { id: uuid(401) } };
    expect((await inbox(deps))[0]).toMatchObject({ plantName: null, treatment: null });
  });

  it("US-KI-14 a plan names its plants", async () => {
    const { deps } = await drafted("plan_treatment", { specimens: ["Kaktus", "blau"] });
    expect((await inbox(deps))[0]).toMatchObject({
      plantName: "Kaktus",
      plantNames: ["Kaktus", "Aloe – blau"],
    });
  });

  it("US-PHA-03 KI-R3 a move says where each plant goes on the day it was sent; an unknown target stays unknown", async () => {
    const { deps } = await drafted("confirm_care_phase_move", {
      specimens: ["blau", "Kaktus"],
      timeZone: TZ,
    });
    asked.length = 0;
    expect((await inbox(deps))[0]).toMatchObject({
      plantNames: ["Aloe – blau", "Kaktus"],
      targetNames: ["Kühler Flur", null],
    });
    expect(asked).toEqual(["2026-12-29"]);
    // A decided move has no target any more: the phase may have changed since.
    const [stored] = deps.drafts.rows;
    if (stored) deps.drafts.rows[0] = { ...stored, status: "adopted" };
    expect((await inbox(deps))[0]).not.toHaveProperty("targetNames");
  });
});

describe("US-KI-14 QG-D3 a draft whose content is prepared first (the photo)", () => {
  const photoForm = (over: Partial<DraftForm> = {}) => {
    const released: unknown[] = [];
    let next = 1;
    const form: DraftForm = {
      schema: (content) => ok(content),
      prepare: async (_u, { data, ...input }) =>
        ok({ content: { ...input, photo: `p${next++}` }, key: { ...input, digest: data } }),
      adopt: async () => ok({ attached: true }),
      release: async (_u, content) => void released.push((content as { photo: string }).photo),
      ...over,
    };
    return { form, released };
  };
  const input = { specimen: "blau", timeZone: TZ, data: "AAAA" };

  it("US-KI-14 the draft holds the prepared content, never the bytes; a repeat is the same draft and gives its copy up", async () => {
    const { form, released } = photoForm();
    const { deps } = setup(form);
    const first = await aiClientWrite(deps, "attach_measurement_photo", call(input, "drafts"));
    expect(first.ok && first.value.mode === "draft" && first.value.draft.content).toEqual({
      specimenId: uuid(101),
      timeZone: TZ,
      date: "2026-12-29",
      photo: "p1",
    });
    expect(released).toEqual([]);
    const again = await aiClientWrite(deps, "attach_measurement_photo", call(input, "drafts"));
    expect(again.ok && again.value.mode === "draft" && again.value.created).toBe(false);
    expect(released).toEqual(["p2"]);
    expect(deps.drafts.rows).toHaveLength(1);
  });

  it("P-10 US-KI-14 the same photo sent after its draft expired is a new draft and keeps its image, again and again", async () => {
    const { form, released } = photoForm();
    const { deps } = setup(form);
    const ids = new Set<string>();
    for (const days of [0, 20, 40]) {
      const at = new Date(now.getTime() + days * 86_400_000);
      const sent = { ...input, date: "2026-12-28" };
      const r = await aiClientWrite(deps, "attach_measurement_photo", {
        ...call(sent, "drafts"),
        now: at,
      });
      expect(r.ok && r.value.mode === "draft" && [r.value.created, r.value.draft.status]).toEqual([
        true,
        "open",
      ]);
      if (r.ok && r.value.mode === "draft") ids.add(r.value.draft.id);
    }
    expect(ids.size).toBe(3);
    expect(released).toEqual([]);
  });

  it("US-KI-14 a refused preparation stores no draft and is logged with its code", async () => {
    const refusal = failed(appError("measurement.photo_exists"));
    const { form } = photoForm({ prepare: async () => refusal });
    const { deps } = setup(form);
    const r = await aiClientWrite(deps, "attach_measurement_photo", call(input, "drafts"));
    expect(code(r)).toBe("measurement.photo_exists");
    expect(deps.drafts.rows).toEqual([]);
    expect(lastEffect(deps)).toBe("refused: measurement.photo_exists");
  });

  it("US-KI-14 adopting and discarding give the stored content up, a refused adoption keeps it", async () => {
    const { form, released } = photoForm();
    const { deps } = setup(form);
    const store = async (data: string) => {
      const r = await aiClientWrite(
        deps,
        "attach_measurement_photo",
        call({ ...input, data }, "drafts"),
      );
      return r.ok && r.value.mode === "draft" ? r.value.draft.id : "";
    };
    let refuse = true;
    const adopt = async () =>
      refuse ? failed(appError("measurement.photo_exists")) : ok({ attached: true });
    const types = { attach_measurement_photo: { ...form, adopt } };
    const decide = { drafts: deps.drafts, types };
    const context = { userId: "anna" } as never;
    const id = await store("AAAA");
    // The keeper's changed content never decides what is given up.
    const changed = { id, changes: { photo: "other" } } as never;
    expect(code(await aiAdoptDraft(decide, () => now).run(context, changed))).toBe(
      "measurement.photo_exists",
    );
    expect(released).toEqual([]);
    refuse = false;
    expect((await aiAdoptDraft(decide, () => now).run(context, changed)).ok).toBe(true);
    expect(released).toEqual(["p1"]);
    const second = await store("BBBB");
    await aiDiscardDraft(decide, () => now).run(context, { id: second });
    expect(released).toEqual(["p1", "p2"]);
  });
});
