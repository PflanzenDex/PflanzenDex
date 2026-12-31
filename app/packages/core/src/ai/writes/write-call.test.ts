import { describe, expect, it } from "vitest";
import {
  appError,
  failed,
  idField,
  ok,
  orNull,
  shape,
  textField,
  timeZoneField,
} from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { InMemoryAiLog, InMemoryDrafts } from "../test-helpers";
import { InMemoryTreatmentPort } from "./test-helpers";
import type { CollectionReadSource, SpecimenItem } from "../reads/types";
import type { SpecimenWrite } from "./specs/specimen-write-specs";
import { CLIENT_WRITES, type ClientWrite } from "./specs/write-specs";
import { aiClientWrite, type WriteCall } from "./write-call";
import type { WriteRunner } from "./write-runner";
import { writeInputSchema } from "./write-schema";

const now = new Date("2026-11-02T08:00:00Z");
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const specimen = (id: number, name: string, marker: string): SpecimenItem => ({
  id: uuid(id),
  name,
  speciesId: uuid(1),
  speciesName: "Echte Aloe",
  marker,
  status: "plant",
  location: "Regal 2",
  lightZone: null,
  lightZoneSource: null,
  caughtAt: "2026-01-01",
  archivedAt: null,
});
const blue = specimen(101, "Echte Aloe – blau", "blau");
const second = specimen(102, "Echte Aloe – rot", "rot");
/** Account "ben" owns a specimen of its own, which "anna" must never reach (P-04). */
const benPlant = specimen(202, "Echte Aloe – gelb", "gelb");

/** Account "anna" owns two specimens and one location; "ben" owns one; every other account owns nothing (P-04). */
const source: CollectionReadSource = {
  searchSpecies: async () => ({ species: [], more: false }),
  exactSpecies: async () => [],
  species: async (_u, id) => (id === uuid(1) ? {} : null),
  speciesNames: async (_user, ids) => ids.map(() => null),
  specimens: async (u) => (u === "anna" ? [blue, second] : u === "ben" ? [benPlant] : []),
  specimen: async () => null,
  locations: async (u) =>
    u === "anna" ? [{ id: uuid(10), name: "Regal 2", kind: "indoor", lightZoneId: null }] : [],
  zones: async () => [],
  measurements: async () => null,
};

const createCheck = shape({
  speciesId: idField("speciesId"),
  timeZone: timeZoneField("timeZone"),
  locationId: orNull(idField("locationId")),
  notes: orNull(textField("notes", { min: 1, max: 100 })),
});

/** The app operation behind each write tool, by its name (the names of the operations of AI_OPERATION_CLASSES). */
const OPERATION: Partial<Record<SpecimenWrite, string>> = {
  record_measurement: "measurement.record",
  record_watering: "monitoring.water",
};

function setup() {
  const calls: unknown[] = [];
  // The last watering per specimen; the runner of `record_watering` changes it, so a before and after can differ.
  const watered = new Map<string, string>([[blue.id, "2026-10-30"]]);
  const runner = (write: ClientWrite): WriteRunner => ({
    name: OPERATION[write as SpecimenWrite] ?? "specimen.mark",
    schema: (input) => ok(input),
    run: async (_u, input) => {
      calls.push(input);
      if (write === "record_watering")
        for (const id of (input as { specimenIds: string[] }).specimenIds)
          watered.set(id, "2026-11-02");
      if (write === "record_measurement") return ok({ id: uuid(777), value: 12.5 });
      return ok({ id: blue.id });
    },
  });
  const writes = Object.fromEntries(CLIENT_WRITES.map((w) => [w, runner(w)])) as Record<
    ClientWrite,
    WriteRunner
  >;
  const watering = {
    lastWatered: async (_u: string, ids: readonly string[]) =>
      new Map([...watered].filter(([id]) => ids.includes(id))),
  };
  const deps = {
    source,
    writes,
    drafts: new InMemoryDrafts(),
    log: new InMemoryAiLog(),
    idempotency: new InMemoryIdempotencyStore(),
    treatments: new InMemoryTreatmentPort(),
    watering,
  };
  return { deps, calls, watered };
}
const call = (input: unknown, rights: WriteCall["rights"] = "write", at = now): WriteCall => ({
  userId: "anna",
  connectionId: uuid(900),
  rights,
  now: at,
  input,
  key: "k1",
});

describe("US-KI-14 specimen writes in core", () => {
  it("FR-KI-17 the tool schema comes from the operation's check: references instead of ids, notes left out", () => {
    const json = writeInputSchema("create_specimen", createCheck) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(Object.keys(json["properties"])).toEqual([
      "species",
      "location",
      "lightZone",
      "timeZone",
    ]);
    expect(json["required"]).toEqual(["species", "timeZone"]);
    expect(json["properties"]["location"]["type"]).toEqual(["string", "null"]);
  });

  it("US-KI-14 with 'write' the operation runs with resolved ids and without fields the tool does not pass (FR-KI-22)", async () => {
    const { deps, calls } = setup();
    const r = await aiClientWrite(
      deps,
      "set_specimen_marker",
      call({ specimen: "blau", marker: "rot", notes: "geheim" }),
    );
    expect(r.ok && r.value.mode).toBe("written");
    expect(calls).toEqual([{ specimenId: blue.id, marker: "rot" }]);
  });

  it("US-BES-03 a removed marker (null) reaches the operation as null (issue 2844)", async () => {
    const { deps, calls } = setup();
    const r = await aiClientWrite(
      deps,
      "set_specimen_marker",
      call({ specimen: "blau", marker: null }),
    );
    expect(r.ok && r.value.mode).toBe("written");
    expect(calls).toEqual([{ specimenId: blue.id, marker: null }]);
  });

  it("US-KI-14 with 'create drafts' a draft of the same content arises, nothing runs, the step-up is named", async () => {
    const { deps, calls } = setup();
    const r = await aiClientWrite(
      deps,
      "set_specimen_location",
      call({ specimen: blue.id, location: "Regal 2" }, "drafts"),
    );
    expect(r.ok && r.value).toMatchObject({
      mode: "draft",
      stepUp: { right: "write", scope: "pflanzen:write" },
    });
    expect(calls).toEqual([]);
  });

  it("FR-KI-23 a specimen id of another account is specimen.not_found and the refusal is logged", async () => {
    const { deps, calls } = setup();
    const r = await aiClientWrite(deps, "restore_specimen", call({ specimen: uuid(555) }));
    expect(!r.ok && r.error.code).toBe("specimen.not_found");
    expect(calls).toEqual([]);
    expect((await deps.log.list("anna", 10))[0]?.effect).toBe("refused: specimen.not_found");
  });
});

describe("US-WAC-01 FR-KI-17 FR-BES-22 record_measurement in core", () => {
  it("US-WAC-01 with 'write' the measurement of the resolved specimen runs; before is empty, after is the row recorded", async () => {
    const { deps, calls } = setup();
    const r = await aiClientWrite(
      deps,
      "record_measurement",
      call({
        specimen: "blau",
        timeZone: "Europe/Berlin",
        date: "2026-11-01",
        value: 12.5,
        quality: "healthy",
        note: "frisch",
        ratedBy: "ai_adopted",
      }),
    );
    expect(r.ok && r.value).toMatchObject({
      mode: "written",
      operation: "measurement.record",
      before: null,
      after: { id: uuid(777), value: 12.5 },
      dataFields: ["after.note", "result.note"],
    });
    // The field that is not passed never reaches the operation (the keeper's rating is the operation's own, FR-KI-22).
    expect(calls).toEqual([
      {
        specimenId: blue.id,
        timeZone: "Europe/Berlin",
        date: "2026-11-01",
        value: 12.5,
        quality: "healthy",
        note: "frisch",
      },
    ]);
    expect((await deps.log.list("anna", 10))[0]?.effect).toBe(
      `written: measurement.record ${blue.id}`,
    );
  });

  it("US-WAC-01 with 'create drafts' the draft keeps today's local date when none is given (NFR-08)", async () => {
    const { deps, calls } = setup();
    // 23:30 UTC on 2 November is already 3 November in Berlin.
    const late = new Date("2026-11-02T23:30:00Z");
    const r = await aiClientWrite(
      deps,
      "record_measurement",
      call({ specimen: blue.id, timeZone: "Europe/Berlin", value: 12.5 }, "drafts", late),
    );
    expect(r.ok && r.value.mode).toBe("draft");
    const [draft] = await deps.drafts.list("anna", late);
    expect(draft?.content).toEqual({
      specimenId: blue.id,
      timeZone: "Europe/Berlin",
      value: 12.5,
      date: "2026-11-03",
    });
    expect(calls).toEqual([]);
  });

  it("FR-KI-23 a measurement of another account's specimen by id or by name is specimen.not_found, nothing is written", async () => {
    const { deps, calls } = setup();
    for (const specimenRef of [benPlant.id, "gelb"]) {
      const r = await aiClientWrite(
        deps,
        "record_measurement",
        call({ specimen: specimenRef, timeZone: "Europe/Berlin", value: 3 }),
      );
      expect(!r.ok && r.error.code).toBe("specimen.not_found");
    }
    expect(calls).toEqual([]);
  });
});

describe("US-KI-14 a measurement whose quality the AI judged in core (issue 3399)", () => {
  const judged = {
    specimen: "blau",
    timeZone: "Europe/Berlin",
    value: 12.5,
    quality: "etiolated",
    note: "blass",
    qualityJudgedByAi: true,
  };

  it.each(["write", "drafts"] as const)(
    "US-KI-14 with the right '%s' the declared call becomes a draft of every value and asks for no further right",
    async (rights) => {
      const { deps, calls } = setup();
      const r = await aiClientWrite(deps, "record_measurement", call(judged, rights));
      expect(r.ok && r.value).toMatchObject({ mode: "draft", created: true, waitsFor: "keeper" });
      expect(r.ok && r.value).not.toHaveProperty("stepUp");
      const [draft] = await deps.drafts.list("anna", now);
      expect(draft).toMatchObject({ type: "record_measurement", reference: blue.id });
      expect(draft?.content).toEqual({
        specimenId: blue.id,
        timeZone: "Europe/Berlin",
        date: "2026-11-02",
        value: 12.5,
        quality: "etiolated",
        note: "blass",
        qualityJudgedByAi: true,
      });
      expect(calls).toEqual([]);
      expect((await deps.log.list("anna", 10))[0]?.effect).toBe(`draft: ${blue.id}`);
    },
  );

  it("US-KI-14 P-10 the same call is one open draft; after that one expired it is a new draft", async () => {
    const { deps } = setup();
    const input = { ...judged, date: "2026-11-01" };
    const send = async (at: Date) => {
      const r = await aiClientWrite(deps, "record_measurement", call(input, "write", at));
      if (!r.ok || r.value.mode !== "draft") throw new Error("no draft");
      return r.value;
    };
    const first = await send(now);
    expect(await send(now)).toMatchObject({ created: false, draft: { id: first.draft.id } });
    const later = await send(new Date("2026-11-20T08:00:00Z"));
    expect(later).toMatchObject({ created: true, draft: { status: "open" } });
    expect(later.draft.id).not.toBe(first.draft.id);
  });

  it("US-KI-14 a call that says the keeper named the quality runs at once", async () => {
    const { deps, calls } = setup();
    const input = { ...judged, qualityJudgedByAi: false };
    const r = await aiClientWrite(deps, "record_measurement", call(input));
    expect(r.ok && r.value.mode).toBe("written");
    expect(calls).toHaveLength(1);
    expect(await deps.drafts.list("anna", now)).toEqual([]);
  });

  it("US-KI-14 KI-R3 what the operation would refuse is no draft: the check sees the drafted day, the refusal is logged", async () => {
    const { deps, calls } = setup();
    const seen: unknown[] = [];
    const writes = {
      ...deps.writes,
      record_measurement: {
        ...deps.writes.record_measurement,
        check: async (userId: string, content: unknown) => {
          seen.push([userId, (content as { date?: unknown }).date]);
          return failed(appError("specimen.archived"));
        },
      },
    };
    const r = await aiClientWrite({ ...deps, writes }, "record_measurement", call(judged));
    expect(!r.ok && r.error.code).toBe("specimen.archived");
    expect(seen).toEqual([["anna", "2026-11-02"]]);
    expect(await deps.drafts.list("anna", now)).toEqual([]);
    expect(calls).toEqual([]);
    expect((await deps.log.list("anna", 10))[0]?.effect).toBe("refused: specimen.archived");
  });

  it("FR-KI-23 a declared measurement of another account's specimen by id or by name stores no draft", async () => {
    const { deps } = setup();
    for (const specimenRef of [benPlant.id, "gelb"]) {
      const input = { ...judged, specimen: specimenRef };
      const r = await aiClientWrite(deps, "record_measurement", call(input));
      expect(!r.ok && r.error.code).toBe("specimen.not_found");
    }
    for (const user of ["anna", "ben"]) expect(await deps.drafts.list(user, now)).toEqual([]);
  });
});

describe("US-MON-05 FR-KI-17 record_watering in core", () => {
  it("US-MON-05 with 'write' several specimens by name or id are watered at once; before and after show the last watering", async () => {
    const { deps, calls, watered } = setup();
    const r = await aiClientWrite(
      deps,
      "record_watering",
      call({ specimens: ["blau", second.id], timeZone: "Europe/Berlin" }),
    );
    expect(calls).toEqual([{ specimenIds: [blue.id, second.id], timeZone: "Europe/Berlin" }]);
    expect(watered.get(second.id)).toBe("2026-11-02");
    expect(r.ok && r.value).toMatchObject({
      mode: "written",
      operation: "monitoring.water",
      before: [
        { specimenId: blue.id, lastWateredOn: "2026-10-30" },
        { specimenId: second.id, lastWateredOn: null },
      ],
      after: [
        { specimenId: blue.id, lastWateredOn: "2026-11-02" },
        { specimenId: second.id, lastWateredOn: "2026-11-02" },
      ],
    });
    expect((await deps.log.list("anna", 10))[0]?.effect).toBe(
      `written: monitoring.water ${blue.id} ${second.id}`,
    );
  });

  it("US-MON-05 one unknown name in the list refuses the whole call: nothing is watered, the refusal is logged", async () => {
    const { deps, calls, watered } = setup();
    const r = await aiClientWrite(
      deps,
      "record_watering",
      call({ specimens: ["blau", uuid(555)], timeZone: "Europe/Berlin" }),
    );
    expect(!r.ok && r.error.code).toBe("specimen.not_found");
    expect(calls).toEqual([]);
    expect(watered.has(second.id)).toBe(false);
    expect((await deps.log.list("anna", 10))[0]?.effect).toBe("refused: specimen.not_found");
  });

  it("FR-KI-20 US-MON-05 a list of more than 100 specimens is refused before any entry is resolved: input.invalid, nothing runs", async () => {
    const { deps, calls } = setup();
    // "unbekannt" names no specimen: had the entries been resolved first, the answer would be specimen.not_found.
    const r = await aiClientWrite(
      deps,
      "record_watering",
      call({
        specimens: Array.from({ length: 101 }, () => "unbekannt"),
        timeZone: "Europe/Berlin",
      }),
    );
    expect(!r.ok && r.error.code).toBe("input.invalid");
    expect(calls).toEqual([]);
    expect((await deps.log.list("anna", 10))[0]?.effect).toBe("refused: input.invalid");
  });

  it("FR-KI-20 US-MON-05 a list of exactly 100 specimens is not refused for its length", async () => {
    const { deps, calls } = setup();
    const r = await aiClientWrite(
      deps,
      "record_watering",
      call({ specimens: Array.from({ length: 100 }, () => "blau"), timeZone: "Europe/Berlin" }),
    );
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("FR-KI-23 a watering of another account's specimen by id or by name is specimen.not_found, nothing is watered", async () => {
    const { deps, calls, watered } = setup();
    for (const ref of [benPlant.id, "gelb"]) {
      const r = await aiClientWrite(
        deps,
        "record_watering",
        call({ specimens: [ref], timeZone: "Europe/Berlin" }),
      );
      expect(!r.ok && r.error.code).toBe("specimen.not_found");
    }
    expect(calls).toEqual([]);
    expect(watered.has(benPlant.id)).toBe(false);
  });

  it("US-MON-05 with 'create drafts' the watering becomes a draft of its specimens; nothing is watered", async () => {
    const { deps, calls, watered } = setup();
    const r = await aiClientWrite(
      deps,
      "record_watering",
      call({ specimens: ["blau"], timeZone: "Europe/Berlin" }, "drafts"),
    );
    expect(r.ok && r.value).toMatchObject({
      mode: "draft",
      stepUp: { right: "write", scope: "pflanzen:write" },
    });
    expect(calls).toEqual([]);
    expect(watered.get(blue.id)).toBe("2026-10-30");
  });

  it("US-KI-07 with 'read' only nothing is written and no draft arises (ai.scope_insufficient)", async () => {
    const { deps, calls } = setup();
    const r = await aiClientWrite(
      deps,
      "record_measurement",
      call({ specimen: "blau", timeZone: "Europe/Berlin", value: 3 }, "read"),
    );
    expect(!r.ok && r.error.code).toBe("ai.scope_insufficient");
    expect(calls).toEqual([]);
    expect(await deps.drafts.list("anna", now)).toEqual([]);
  });
});

describe("US-KI-14 US-MON-05 the day of a drafted watering in core", () => {
  it("US-KI-14 a watering draft keeps the keeper's local date on the day it was sent, also just before local midnight", async () => {
    const { deps } = setup();
    // 23:30 UTC on 2 November is already 3 November in Berlin: the draft names 3 November.
    const berlin = await aiClientWrite(
      deps,
      "record_watering",
      call(
        { specimens: ["blau"], timeZone: "Europe/Berlin" },
        "drafts",
        new Date("2026-11-02T23:30:00Z"),
      ),
    );
    // 06:30 UTC on 3 November is still 2 November in Los Angeles: the draft names 2 November, not the UTC date.
    const la = await aiClientWrite(
      deps,
      "record_watering",
      call(
        { specimens: ["rot"], timeZone: "America/Los_Angeles" },
        "drafts",
        new Date("2026-11-03T06:30:00Z"),
      ),
    );
    expect([berlin.ok && berlin.value.mode, la.ok && la.value.mode]).toEqual(["draft", "draft"]);
    const drafts = await deps.drafts.list("anna", now);
    expect(drafts.map((d) => (d.content as { date?: unknown }).date).sort()).toEqual([
      "2026-11-02",
      "2026-11-03",
    ]);
  });

  it("US-KI-14 a date the client sends does not reach the watering draft: the draft names the day it was sent", async () => {
    const { deps } = setup();
    const r = await aiClientWrite(
      deps,
      "record_watering",
      call({ specimens: ["blau"], timeZone: "Europe/Berlin", date: "2026-10-01" }, "drafts"),
    );
    expect(r.ok && r.value.mode).toBe("draft");
    const [draft] = await deps.drafts.list("anna", now);
    expect(draft?.content).toEqual({
      specimenIds: [blue.id],
      timeZone: "Europe/Berlin",
      date: "2026-11-02",
    });
  });

  it("US-KI-14 a date the client sends does not reach the write with 'write' either: the operation gets today's rule", async () => {
    const { deps, calls } = setup();
    const r = await aiClientWrite(
      deps,
      "record_watering",
      call({ specimens: ["blau"], timeZone: "Europe/Berlin", date: "2026-10-01" }),
    );
    expect(r.ok && r.value.mode).toBe("written");
    expect(calls).toEqual([{ specimenIds: [blue.id], timeZone: "Europe/Berlin" }]);
    expect(calls[0]).not.toHaveProperty("date");
  });

  it("US-KI-14 the same specimens drafted on two different days give two drafts, the same day one", async () => {
    const { deps } = setup();
    const input = { specimens: ["blau", "rot"], timeZone: "Europe/Berlin" };
    const first = await aiClientWrite(
      deps,
      "record_watering",
      call(input, "drafts", new Date("2026-11-02T08:00:00Z")),
    );
    const next = await aiClientWrite(
      deps,
      "record_watering",
      call(input, "drafts", new Date("2026-11-03T08:00:00Z")),
    );
    const again = await aiClientWrite(
      deps,
      "record_watering",
      call(input, "drafts", new Date("2026-11-03T09:00:00Z")),
    );
    expect(first.ok && first.value).toMatchObject({ mode: "draft", created: true });
    expect(next.ok && next.value).toMatchObject({ mode: "draft", created: true });
    expect(again.ok && again.value).toMatchObject({ mode: "draft", created: false });
    expect(deps.drafts.rows).toHaveLength(2);
  });
});
