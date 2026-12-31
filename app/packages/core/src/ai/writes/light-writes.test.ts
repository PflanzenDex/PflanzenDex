import { describe, expect, it } from "vitest";
import { choiceField, idField, ok, orNull, shape, textField } from "../../kernel";
import { aiDrafts } from "../drafts";
import type { CollectionReadSource, LocationRow, ZoneRow } from "../reads/types";
import { AI_OPERATION_CLASSES } from "../rights";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { InMemoryAiLog, InMemoryDrafts } from "../test-helpers";
import { InMemoryTreatmentPort, NO_CARE_NAMES } from "./test-helpers";
import { changeRunner } from "./change-runner";
import { LIGHT_WRITES } from "./specs/light-write-specs";
import { CLIENT_WRITES, type ClientWrite } from "./specs/write-specs";
import { aiClientWrite } from "./write-call";
import type { ClientWriteSource, WriteRunner } from "./write-runner";
import { writeInputSchema } from "./write-schema";

const now = new Date("2026-12-28T08:00:00Z");
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const zone = (id: number, name: string, sortOrder: number): ZoneRow => ({
  id: uuid(id),
  name,
  luxCeiling: sortOrder * 1000,
  ppfd: null,
  sortOrder,
  daylight: false,
});

/** A check like the one of `location.update`: the module `ai` imports no code of `light`. */
const changeCheck = shape({
  id: idField("id"),
  name: textField("name", { min: 1, max: 60 }),
  lightZoneId: orNull(idField("lightZoneId")),
  kind: choiceField("kind", ["indoor", "outdoor"]),
});

/** "anna" has two zones and one location; every other account has nothing (P-04). */
function setup() {
  let zones = [zone(1, "Anzucht", 1), zone(2, "Fenster", 2)];
  const locations: LocationRow[] = [
    { id: uuid(10), name: "Regal", kind: "indoor", lightZoneId: uuid(2) },
  ];
  const asked: string[] = [];
  const source = {
    specimens: async () => {
      asked.push("specimens");
      return [];
    },
    locations: async (u: string) => (u === "anna" ? locations : []),
    zones: async (u: string) => (u === "anna" ? zones : []),
    speciesNames: async () => [],
  } as unknown as CollectionReadSource;
  const calls: unknown[] = [];
  const runner = (write: ClientWrite): WriteRunner => ({
    name: `test.${write}`,
    schema: (input) => ok(input),
    run: async (_u, input) => {
      calls.push(input);
      if (write !== "create_light_zone") return ok({ id: uuid(10) });
      zones = [zone(1, "Anzucht", 1), zone(3, "Mittel", 2), zone(2, "Fenster", 3)];
      return ok({ id: uuid(3) });
    },
  });
  const deps = {
    source,
    writes: Object.fromEntries(
      CLIENT_WRITES.map((w) => [w, runner(w)]),
    ) as unknown as ClientWriteSource,
    drafts: new InMemoryDrafts(),
    log: new InMemoryAiLog(),
    idempotency: new InMemoryIdempotencyStore(),
    treatments: new InMemoryTreatmentPort(),
    watering: { lastWatered: async () => new Map<string, string>() },
  };
  return { deps, calls, asked };
}
const call = (input: unknown, rights: "drafts" | "write" = "write", userId = "anna") => ({
  userId,
  connectionId: uuid(900),
  rights,
  now,
  input,
  key: "k1",
});

describe("US-KI-15 light writes in core", () => {
  it("US-KI-15 FR-KI-12 every write of locations and light zones is released as 'write'; a delete is not released", () => {
    for (const w of LIGHT_WRITES) expect([w, AI_OPERATION_CLASSES[w]]).toEqual([w, "write"]);
    expect(AI_OPERATION_CLASSES).not.toHaveProperty("delete_location");
    expect(AI_OPERATION_CLASSES).not.toHaveProperty("delete_light_zone");
  });

  it("US-KI-15 FR-KI-17 a change requires its target only and takes names instead of ids", () => {
    const json = writeInputSchema("update_location", changeCheck);
    expect(Object.keys(json["properties"] as object)).toEqual([
      "location",
      "lightZone",
      "name",
      "kind",
    ]);
    expect(json["required"]).toEqual(["location"]);
  });

  it("US-KI-15 FR-KI-15 resolves the target and the zone by name or number and drops every other field, without reading the plants", async () => {
    const { deps, calls, asked } = setup();
    const r = await aiClientWrite(
      deps,
      "update_location",
      call({ location: "Regal", lightZone: "1", sortOrder: 9, id: uuid(77) }),
    );
    expect(r.ok && r.value.mode).toBe("written");
    expect(calls).toEqual([{ id: uuid(10), lightZoneId: uuid(1) }]);
    expect(asked).toEqual([]);
  });

  it("US-KI-15 the answer shows the new zone and the zone whose number moved, the unchanged one not", async () => {
    const { deps } = setup();
    const r = await aiClientWrite(deps, "create_light_zone", call({ name: "Mittel" }));
    expect(r.ok && r.value).toMatchObject({
      before: [{ name: "Fenster", number: 2 }],
      after: [
        { name: "Mittel", number: 2 },
        { name: "Fenster", number: 3 },
      ],
      dataFields: expect.arrayContaining(["before[].name", "after[].name"]),
    });
  });

  it("US-KI-15 a repeat that changes nothing still shows its target before and after", async () => {
    const { deps } = setup();
    const r = await aiClientWrite(deps, "update_location", call({ location: "Regal" }));
    expect(r.ok && r.value).toMatchObject({
      before: [{ name: "Regal" }],
      after: [{ name: "Regal" }],
    });
  });

  it("FR-KI-19 US-KI-15 a drafted new location is logged without its name", async () => {
    const { deps, calls } = setup();
    await aiClientWrite(
      deps,
      "create_location",
      call({ name: "Geheim", kind: "indoor" }, "drafts"),
    );
    expect(calls).toEqual([]);
    expect(deps.log.rows.map((r) => r.effect)).toEqual(["draft: new entry"]);
  });

  it("FR-KI-23 US-KI-15 another account's location and zone are not_found by id and by name", async () => {
    const { deps, calls } = setup();
    for (const location of [uuid(10), "Regal"]) {
      const r = await aiClientWrite(
        deps,
        "update_location",
        call({ location, name: "Fremd" }, "write", "ben"),
      );
      expect(!r.ok && r.error.code).toBe("location.not_found");
    }
    expect(calls).toEqual([]);
  });

  it("US-KI-09 P-03 issue 3407 a drafted write with a character that turns the text is refused and logged", async () => {
    const { deps } = setup();
    const input = { name: "Bad\u202e", kind: "indoor" };
    const r = await aiClientWrite(deps, "create_location", call(input, "drafts"));
    expect(!r.ok && r.error.details).toEqual([{ field: "name", code: "input.invalid" }]);
    expect(await deps.drafts.list("anna", now)).toEqual([]);
  });

  it("US-KI-15 issue 3233 the inbox names the location or zone a draft changes, a foreign one stays unnamed (P-04)", async () => {
    const { deps } = setup();
    await aiClientWrite(
      deps,
      "update_location",
      call({ location: "Regal", name: "Bad" }, "drafts"),
    );
    await aiClientWrite(deps, "update_light_zone", call({ lightZone: "2", ppfd: 5 }, "drafts"));
    await aiClientWrite(deps, "create_location", call({ name: "Neu", kind: "indoor" }, "drafts"));
    const rows = await aiDrafts(
      { drafts: deps.drafts, plants: { ...deps.source, ...NO_CARE_NAMES, pots: async () => [] } },
      "anna",
      now,
    );
    expect(rows.map((r) => r.placeName)).toEqual([undefined, "Fenster", "Regal"]);
    const content = { id: uuid(10), name: "Bad" };
    await deps.drafts.create(
      "ben",
      {
        connectionId: uuid(900),
        type: "update_location",
        reference: null,
        content,
        contentKey: "k",
        source: "write",
      },
      now,
    );
    const foreign = await aiDrafts(
      { drafts: deps.drafts, plants: { ...deps.source, ...NO_CARE_NAMES, pots: async () => [] } },
      "ben",
      now,
    );
    expect(foreign.map((r) => r.placeName)).toEqual([null]);
  });
});

describe("US-QS-03 issue 3406 a retry with the same key", () => {
  it("US-QS-03 gets the first answer although its arguments no longer resolve; nothing runs twice, the retry is logged", async () => {
    const { deps, calls } = setup();
    const input = { location: "Regal", name: "Bad" };
    const first = await aiClientWrite(deps, "update_location", call(input));
    const gone = { ...deps, source: { ...deps.source, locations: async () => [] } };
    expect(await aiClientWrite(gone, "update_location", call(input))).toEqual(first);
    expect(calls).toHaveLength(1);
    expect(deps.log.rows.map((r) => r.effect)).toEqual([
      `written: test.update_location ${uuid(10)}`,
      "repeated: test.update_location",
    ]);
  });

  it("US-QS-03 with other arguments is a key conflict and logged; after a refusal the key is free", async () => {
    const { deps, calls } = setup();
    const unknown = await aiClientWrite(deps, "update_location", call({ location: "Keller" }));
    expect(!unknown.ok && unknown.error.code).toBe("location.not_found");
    await aiClientWrite(deps, "update_location", call({ location: "Regal", name: "Bad" }));
    const other = await aiClientWrite(deps, "update_location", call({ location: "Regal" }));
    expect(!other.ok && other.error.code).toBe("idempotency.key_conflict");
    expect(calls).toHaveLength(1);
    expect(deps.log.rows.at(-1)?.effect).toBe("refused: idempotency.key_conflict");
  });
});

describe("US-KI-15 KI-R3 the inbox names the light zone a drafted location gets", () => {
  it("US-KI-15 on a create and on a change; none for 'no zone', unknown for a zone that is not the account's (P-04)", async () => {
    const { deps } = setup();
    const stored = async (userId: string, type: string, content: object) =>
      deps.drafts.create(
        userId,
        {
          connectionId: uuid(900),
          type,
          reference: null,
          content,
          contentKey: JSON.stringify(content),
          source: "write",
        },
        now,
      );
    const names = async (userId: string) =>
      (
        await aiDrafts(
          {
            drafts: deps.drafts,
            plants: { ...deps.source, ...NO_CARE_NAMES, pots: async () => [] },
          },
          userId,
          now,
        )
      ).map((d) => d.lightZoneName);
    const at = { name: "Neu", kind: "indoor" };
    await stored("anna", "create_location", { ...at, lightZoneId: uuid(1) });
    await stored("anna", "update_location", { id: uuid(10), lightZoneId: uuid(2) });
    await stored("anna", "update_location", { id: uuid(10), lightZoneId: null });
    await stored("anna", "create_location", at);
    expect(await names("anna")).toEqual([undefined, undefined, "Fenster", "Anzucht"]);
    await stored("ben", "create_location", { ...at, lightZoneId: uuid(1) });
    expect(await names("ben")).toEqual([null]);
  });
});

describe("US-KI-15 P-10 a change keeps what the client did not name", () => {
  const stored = { name: "Regal", kind: "indoor", lightZoneId: uuid(2) };
  function change(current: Readonly<Record<string, unknown>> | null) {
    const ran: unknown[] = [];
    const written: unknown[] = [];
    const runner = changeRunner(
      (fields) => ({
        name: "location.update",
        schema: changeCheck,
        run: async (_u, input) => {
          ran.push(input);
          written.push([...(fields ?? [])]);
          return ok(input);
        },
      }),
      { current: async () => current, sample: { name: "-", kind: "indoor" } },
    );
    return { runner, ran, written };
  }

  it("US-KI-15 fills in the current values; an explicit null clears", async () => {
    const { runner, ran } = change(stored);
    await runner.run("anna", { id: uuid(10), name: "Bad" }, "k1");
    await runner.run("anna", { id: uuid(10), lightZoneId: null }, "k2");
    expect(ran).toEqual([
      { ...stored, id: uuid(10), name: "Bad" },
      { ...stored, id: uuid(10), lightZoneId: null },
    ]);
  });

  it("US-KI-15 issue 3406 the operation writes the named fields only, so a parallel change of another one stays", async () => {
    const { runner, written } = change(stored);
    await runner.run("anna", { id: uuid(10), name: "Bad", kind: undefined }, "k1");
    await runner.run("anna", { id: uuid(10), lightZoneId: null }, "k2");
    expect(written).toEqual([
      ["id", "name"],
      ["id", "lightZoneId"],
    ]);
  });

  it("US-KI-15 the check judges the given fields only and keeps them as given", () => {
    const { runner } = change(stored);
    expect(runner.schema({ id: uuid(10), name: "Bad" })).toEqual(ok({ id: uuid(10), name: "Bad" }));
    const bad = runner.schema({ id: uuid(10), kind: "cellar" });
    expect(!bad.ok && bad.error.details?.map((d) => d.field)).toEqual(["kind"]);
  });

  it("US-KI-15 a target that is gone still reaches the operation, which answers not_found", async () => {
    const { runner, ran } = change(null);
    await runner.run("anna", { id: uuid(10), lightZoneId: null }, "k1");
    expect(ran).toEqual([{ id: uuid(10), name: "-", kind: "indoor", lightZoneId: null }]);
  });
});
