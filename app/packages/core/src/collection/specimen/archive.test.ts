import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../kernel";
import { InMemoryIdempotencyStore } from "../../kernel/test-helpers";
import { InMemoryLight } from "../../light/test-helpers";
import { TreatmentStub, MeasurementsStub } from "../cards/cards-test-helpers";
import {
  ARCHIVED_REASONS,
  specimenArchived,
  specimenArchive,
  specimenCards,
  specimenLoad,
  specimenRestore,
  specimenSetArchiveReason,
  specimenList,
  type ArchiveReasonStore,
} from "../index";
import { SpeciesStub, InMemorySpecimens, testSpecies } from "../shared/test-helpers";

// US-BES-07: archive a received or given-away plant without losing the history.
const SPECIES = "11111111-1111-4111-8111-111111111111";
const anna = { userId: "anna" };
const ben = { userId: "ben" };
// 2026-10-02 23:30 UTC: already 3 October in Berlin, still 2 October in New York (NFR-08)
const NOW = new Date("2026-10-02T23:30:00Z");

/** The in-memory specimens plus the port of the reason (issue 1977); the real adapter is one SQL statement in `db`. */
class InMemoryReasons extends InMemorySpecimens implements ArchiveReasonStore {
  async setArchivedReason(userId: string, id: string, reason: string | null) {
    const i = this.rows.findIndex((z) => z.userId === userId && z.id === id);
    const row = this.rows[i];
    if (!row) return "not_found" as const;
    if (row.status !== "archived") return "not_archived" as const;
    if (row.archivedReason !== reason) this.writes += 1;
    this.rows[i] = { ...row, archivedReason: reason };
    const { userId: owner, ...without } = this.rows[i];
    void owner;
    return without;
  }
}

let specimens: InMemoryReasons;
let idem: InMemoryIdempotencyStore;
let counter = 0;
const species = new SpeciesStub([{ species: testSpecies(SPECIES) }]);

const create = async (userId: string, name: string) => {
  const r = await specimens.create(userId, {
    speciesId: SPECIES,
    name,
    marker: null,
    locationId: null,
    caughtAt: "2026-09-01",
  });
  if (typeof r === "string") throw new Error(r);
  return r;
};
const archive = (
  id: string,
  input: Record<string, unknown> = {},
  context: { userId: string | null } = anna,
) =>
  execute(
    specimenArchive({ specimens, clock: () => NOW }),
    { idempotency: idem },
    {
      context,
      input: { specimenId: id, timeZone: "Europe/Berlin", reason: "eingegangen", ...input },
      idempotencyKey: `k${++counter}`,
    },
  );
const restore = (id: string, context: { userId: string | null } = anna) =>
  execute(
    specimenRestore({ specimens }),
    { idempotency: idem },
    { context, input: { specimenId: id }, idempotencyKey: `k${++counter}` },
  );
const errorCode = (r: Awaited<ReturnType<typeof archive>>) => !r.ok && r.error.code;

beforeEach(() => {
  specimens = new InMemoryReasons();
  idem = new InMemoryIdempotencyStore();
});

describe("US-BES-07 archive: status, date and reason", () => {
  it("sets status archived, archived_on (local date) and archived_reason", async () => {
    const e = await create("anna", "Bogenhanf");
    const r = await archive(e.id, { reason: "eingegangen" });
    expect(r.ok && r.value).toMatchObject({
      id: e.id,
      status: "archived",
      archivedAt: "2026-10-03",
      archivedReason: "eingegangen",
    });
    expect(specimens.rows[0]).toMatchObject({ status: "archived", archivedAt: "2026-10-03" });
  });

  it("US-BES-07, NFR-08: the date is the local calendar date of the time zone, not UTC", async () => {
    const e = await create("anna", "Bogenhanf");
    const r = await archive(e.id, { timeZone: "America/New_York" });
    expect(r.ok && r.value.archivedAt).toBe("2026-10-02");
  });

  it.each([...ARCHIVED_REASONS, "Gegen Nachbars Katze getauscht"])(
    'US-BES-07: the reason "%s" is stored like this',
    async (reason) => {
      const e = await create("anna", "Bogenhanf");
      const r = await archive(e.id, { reason });
      expect(r.ok && r.value.archivedReason).toBe(reason);
    },
  );

  it("US-BES-07: the reason is stripped of whitespace", async () => {
    const e = await create("anna", "Bogenhanf");
    const r = await archive(e.id, { reason: "  verkauft  " });
    expect(r.ok && r.value.archivedReason).toBe("verkauft");
  });

  it.each([
    ["without a reason", { reason: undefined }],
    ["with a reason of null", { reason: null }],
  ])(
    "US-BES-07 · #1977: an archive %s stores no reason, the keeper gave none (P-08)",
    async (_n, given) => {
      const e = await create("anna", "Bogenhanf");
      const r = await archive(e.id, given);
      expect(r.ok && r.value).toMatchObject({
        status: "archived",
        archivedAt: "2026-10-03",
        archivedReason: null,
      });
    },
  );

  it.each([
    ["mit leerem Grund", { reason: "   " }],
    ["mit zu langem Grund", { reason: "x".repeat(251) }],
    ["without time zone", { timeZone: undefined }],
    ["with unknown time zone", { timeZone: "Mars/Olympus" }],
    ["mit ungültiger Kennung", { specimenId: "pot" }],
  ])("US-BES-07: %s is rejected and writes nothing", async (_n, deviation) => {
    const e = await create("anna", "Bogenhanf");
    const before = specimens.writes;
    const r = await archive(e.id, deviation);
    expect(errorCode(r)).toBe("input.invalid");
    expect(specimens.writes).toBe(before);
    expect(specimens.rows[0]?.status).toBe("plant");
  });

  it("US-BES-07: an already archived specimen keeps date and reason of the first archiving (P-10)", async () => {
    const e = await create("anna", "Bogenhanf");
    await archive(e.id, { reason: "eingegangen" });
    const r = await archive(e.id, { reason: "verkauft", timeZone: "America/New_York" });
    expect(errorCode(r)).toBe("specimen.already_archived");
    expect(specimens.rows[0]).toMatchObject({
      archivedReason: "eingegangen",
      archivedAt: "2026-10-03",
    });
  });

  it("US-BES-07: without sign-in nothing is archived", async () => {
    const e = await create("anna", "Bogenhanf");
    const r = await archive(e.id, {}, { userId: null });
    expect(errorCode(r)).toBe("access.not_signed_in");
    expect(specimens.rows[0]?.status).toBe("plant");
  });
});

describe("US-BES-07 Mandantentrennung (P-04)", () => {
  it("a foreign specimen cannot be archived and looks like an unknown one", async () => {
    const annas = await create("anna", "Annas Topf");
    const foreign = await archive(annas.id, {}, ben);
    const unknown = await archive("99999999-9999-4999-8999-999999999999", {}, ben);
    expect(errorCode(foreign)).toBe("specimen.not_found");
    expect(!foreign.ok && !unknown.ok && foreign.error).toEqual(!unknown.ok ? unknown.error : null);
    expect(specimens.rows[0]).toMatchObject({ status: "plant", archivedAt: null });
  });

  it("a foreign archived specimen cannot be restored", async () => {
    const annas = await create("anna", "Annas Topf");
    await archive(annas.id);
    const r = await restore(annas.id, ben);
    expect(errorCode(r)).toBe("specimen.not_found");
    expect(specimens.rows[0]?.status).toBe("archived");
  });

  it("the archive shows only the own specimens", async () => {
    const annas = await create("anna", "Annas Topf");
    const bens = await create("ben", "Bens Topf");
    await archive(annas.id);
    await archive(bens.id, {}, ben);
    const entries = await specimenArchived({ specimens, species }, "anna");
    expect(entries.map((x) => x.name)).toEqual(["Annas Topf"]);
  });
});

describe("US-BES-07 Wiederherstellen", () => {
  it("restores the status from before and deletes date and reason", async () => {
    const e = await create("anna", "Bogenhanf");
    await archive(e.id);
    const r = await restore(e.id);
    expect(r.ok && r.value).toMatchObject({
      status: "plant",
      archivedAt: null,
      archivedReason: null,
    });
  });

  it("a cutting stays a cutting after restoring", async () => {
    const e = await create("anna", "Steckling");
    Object.assign(specimens.rows[0] ?? {}, { status: "cutting" });
    await archive(e.id);
    const r = await restore(e.id);
    expect(r.ok && r.value.status).toBe("cutting");
  });

  it("a specimen that is not archived cannot be restored", async () => {
    const e = await create("anna", "Bogenhanf");
    expect(errorCode(await restore(e.id))).toBe("specimen.not_archived");
    expect(errorCode(await restore("99999999-9999-4999-8999-999999999999"))).toBe(
      "specimen.not_found",
    );
  });
});

describe("US-BES-07 archived specimens are missing from lists, but stay viewable", () => {
  it("the list of specimens contains no archived one, restoring brings it back", async () => {
    const away = await create("anna", "Weg");
    await create("anna", "Da");
    await archive(away.id);
    expect((await specimenList(specimens, "anna")).map((x) => x.name)).toEqual(["Da"]);
    await restore(away.id);
    expect((await specimenList(specimens, "anna")).map((x) => x.name)).toEqual(["Weg", "Da"]);
  });

  it("the single specimen stays loadable with history (date and reason visible)", async () => {
    const e = await create("anna", "Bogenhanf");
    await archive(e.id, { reason: "abgegeben" });
    expect(await specimenLoad(specimens, "anna", e.id)).toMatchObject({
      status: "archived",
      archivedReason: "abgegeben",
      caughtAt: "2026-09-01",
    });
  });

  it("the archive names name, species, date and reason, the most recently archived first", async () => {
    const a = await create("anna", "Alt");
    const b = await create("anna", "Neu");
    await archive(a.id, { reason: "eingegangen", timeZone: "America/New_York" });
    await archive(b.id, { reason: "verschenkt" });
    expect(await specimenArchived({ specimens, species }, "anna")).toEqual([
      {
        id: b.id,
        name: "Neu",
        speciesName: "Bogenhanf",
        speciesLatinName: "Dracaena trifasciata",
        speciesGermanName: "Bogenhanf",
        caughtAt: "2026-09-01",
        archivedAt: "2026-10-03",
        archivedReason: "verschenkt",
      },
      expect.objectContaining({ id: a.id, archivedAt: "2026-10-02" }),
    ]);
  });

  it("US-BES-06: cards hide archived specimens and do not ask the ports about them", async () => {
    const away = await create("anna", "Weg");
    const da = await create("anna", "Da");
    await archive(away.id);
    const light = new InMemoryLight();
    const measurements = new MeasurementsStub({});
    const treatments = new TreatmentStub({});
    const cards = await specimenCards(
      {
        specimens,
        species,
        locations: light.locationAdapter(),
        zones: light.zoneAdapter(),
        measurements,
        treatments,
      },
      "anna",
      "2026-10-03",
    );
    expect(cards.map((k) => k.id)).toEqual([da.id]);
    expect(measurements.calls[0]?.ids).toEqual([da.id]);
    expect(treatments.calls[0]?.ids).toEqual([da.id]);
  });
});

// US-BES-07 · issue 1977: the archive names no reason (P-08); the keeper sets it later on the archived plant.
const setReason = (
  id: string,
  input: Record<string, unknown> = {},
  opt: { context?: { userId: string | null }; key?: string } = {},
) =>
  execute(
    specimenSetArchiveReason({ specimens }),
    { idempotency: idem },
    {
      context: opt.context ?? anna,
      input: { specimenId: id, reason: "verkauft", ...input },
      idempotencyKey: opt.key ?? `k${++counter}`,
    },
  );
const archivedWithoutReason = async (userId = "anna", name = "Bogenhanf") => {
  const e = await create(userId, name);
  await archive(e.id, { reason: undefined }, { userId });
  return e;
};

describe("US-BES-07 · #1977 set the reason of an archived specimen later", () => {
  it("sets the reason on a plant that was archived without one, and nothing else changes", async () => {
    const e = await archivedWithoutReason();
    const r = await setReason(e.id, { reason: "verkauft" });
    expect(r.ok && r.value).toMatchObject({
      id: e.id,
      status: "archived",
      archivedAt: "2026-10-03",
      archivedReason: "verkauft",
    });
    expect(specimens.rows[0]).toMatchObject({ name: "Bogenhanf", caughtAt: "2026-09-01" });
  });

  it.each([...ARCHIVED_REASONS, "anderer Grund", "Gegen Nachbars Katze getauscht"])(
    'US-BES-07 · #1977: the reason "%s" is stored like this',
    async (reason) => {
      const e = await archivedWithoutReason();
      const r = await setReason(e.id, { reason });
      expect(r.ok && r.value.archivedReason).toBe(reason);
    },
  );

  it("changes a reason the keeper set before, as often as they like", async () => {
    const e = await archivedWithoutReason();
    await setReason(e.id, { reason: "verkauft" });
    const r = await setReason(e.id, { reason: "verschenkt" });
    expect(r.ok && r.value.archivedReason).toBe("verschenkt");
  });

  it("changes the reason of the archive too, the first reason is not final", async () => {
    const e = await create("anna", "Bogenhanf");
    await archive(e.id, { reason: "eingegangen" });
    const r = await setReason(e.id, { reason: "abgegeben" });
    expect(r.ok && r.value.archivedReason).toBe("abgegeben");
  });

  it.each([
    ["null", { reason: null }],
    ["no reason", { reason: undefined }],
  ])("clears the reason with %s: the archive says unknown again (P-08)", async (_n, given) => {
    const e = await archivedWithoutReason();
    await setReason(e.id, { reason: "verkauft" });
    const r = await setReason(e.id, given);
    expect(r.ok && r.value.archivedReason).toBeNull();
    expect((await specimenArchived({ specimens, species }, "anna"))[0]?.archivedReason).toBe("");
  });

  it("strips whitespace from the reason", async () => {
    const e = await archivedWithoutReason();
    const r = await setReason(e.id, { reason: "  verkauft  " });
    expect(r.ok && r.value.archivedReason).toBe("verkauft");
  });

  it.each([
    ["an empty reason", { reason: "   " }],
    ["a reason that is too long", { reason: "x".repeat(251) }],
    ["a reason that is no text", { reason: 7 }],
    ["an invalid specimen id", { specimenId: "pot" }],
  ])("%s is rejected and writes nothing", async (_n, deviation) => {
    const e = await archivedWithoutReason();
    const before = specimens.writes;
    const r = await setReason(e.id, deviation);
    expect(errorCode(r)).toBe("input.invalid");
    expect(specimens.writes).toBe(before);
    expect(specimens.rows[0]?.archivedReason).toBeNull();
  });

  it("a specimen that is not archived is refused and keeps no reason", async () => {
    const e = await create("anna", "Bogenhanf");
    const before = specimens.writes;
    expect(errorCode(await setReason(e.id))).toBe("specimen.not_archived");
    expect(specimens.writes).toBe(before);
    expect(specimens.rows[0]?.archivedReason ?? null).toBeNull();
  });

  it("an unknown specimen is specimen.not_found", async () => {
    const r = await setReason("99999999-9999-4999-8999-999999999999");
    expect(errorCode(r)).toBe("specimen.not_found");
  });

  it("restoring deletes the reason, and a restored plant takes none (nothing stale, P-10)", async () => {
    const e = await archivedWithoutReason();
    await setReason(e.id, { reason: "verkauft" });
    await restore(e.id);
    expect(specimens.rows[0]).toMatchObject({ status: "plant", archivedReason: null });
    expect(errorCode(await setReason(e.id))).toBe("specimen.not_archived");
  });

  it("without sign-in nothing is written", async () => {
    const e = await archivedWithoutReason();
    const before = specimens.writes;
    const r = await setReason(e.id, {}, { context: { userId: null } });
    expect(errorCode(r)).toBe("access.not_signed_in");
    expect(specimens.writes).toBe(before);
  });

  it("US-QS-03: the same call twice (the key repeated) writes once and answers the same", async () => {
    const e = await archivedWithoutReason();
    const before = specimens.writes;
    const first = await setReason(e.id, { reason: "verkauft" }, { key: "same" });
    const second = await setReason(e.id, { reason: "verkauft" }, { key: "same" });
    expect(second).toEqual(first);
    expect(specimens.writes - before).toBe(1);
  });

  it("the same reason again with a new key is a no-op that writes nothing", async () => {
    const e = await archivedWithoutReason();
    await setReason(e.id, { reason: "verkauft" });
    const before = specimens.writes;
    const r = await setReason(e.id, { reason: "verkauft" });
    expect(r.ok && r.value.archivedReason).toBe("verkauft");
    expect(specimens.writes).toBe(before);
  });
});

describe("US-BES-07 · #1977 set the reason: Mandantentrennung (P-04)", () => {
  it("a foreign archived specimen keeps its reason and looks like an unknown one", async () => {
    const annas = await archivedWithoutReason("anna", "Annas Topf");
    const foreign = await setReason(annas.id, { reason: "verkauft" }, { context: ben });
    const unknown = await setReason(
      "99999999-9999-4999-8999-999999999999",
      { reason: "verkauft" },
      { context: ben },
    );
    expect(errorCode(foreign)).toBe("specimen.not_found");
    expect(!foreign.ok && !unknown.ok && foreign.error).toEqual(!unknown.ok ? unknown.error : null);
    expect(specimens.rows[0]?.archivedReason).toBeNull();
  });

  it("each account sets the reason of its own plants only", async () => {
    const annas = await archivedWithoutReason("anna", "Annas Topf");
    const bens = await archivedWithoutReason("ben", "Bens Topf");
    await setReason(annas.id, { reason: "verkauft" });
    await setReason(bens.id, { reason: "abgegeben" }, { context: ben });
    const name = (userId: string) =>
      specimenArchived({ specimens, species }, userId).then((l) => l[0]?.archivedReason);
    expect(await name("anna")).toBe("verkauft");
    expect(await name("ben")).toBe("abgegeben");
  });
});

// US-QS-32 · issue 1912: the row and the page of an archived plant show its photo; the archive read names it.
const PHOTO = { url: "/specimens/x/measurements/m/photo?v=1", date: "2026-09-20" };
const measured = (photo: typeof PHOTO | null) => ({
  last: { date: "2026-09-20", value: 12, quality: "healthy" as const, note: null },
  photo,
});

describe("US-QS-32 the archive read carries the photo of the plant (P-08, P-10)", () => {
  it("names the most recent photo of an archived plant and null where it has none", async () => {
    const withPhoto = await create("anna", "Mit Foto");
    const without = await create("anna", "Ohne Foto");
    const unmeasured = await create("anna", "Nie gemessen");
    await archive(withPhoto.id);
    await archive(without.id);
    await archive(unmeasured.id);
    const measurements = new MeasurementsStub({
      [withPhoto.id]: measured(PHOTO),
      [without.id]: measured(null),
    });
    const list = await specimenArchived({ specimens, species, measurements }, "anna");
    const photoOf = (id: string) => list.find((e) => e.id === id)?.photo;
    expect(photoOf(withPhoto.id)).toEqual(PHOTO);
    expect(photoOf(without.id)).toBeNull();
    expect(photoOf(unmeasured.id)).toBeNull();
  });

  it("asks the port once, for the archived plants of the account only", async () => {
    const away = await create("anna", "Weg");
    await create("anna", "Da");
    const bens = await create("ben", "Bens Topf");
    await archive(away.id);
    await archive(bens.id, {}, ben);
    const measurements = new MeasurementsStub({});
    await specimenArchived({ specimens, species, measurements }, "anna");
    expect(measurements.calls).toEqual([{ userId: "anna", ids: [away.id] }]);
  });

  it("does not ask the port when nothing is archived", async () => {
    await create("anna", "Da");
    const measurements = new MeasurementsStub({});
    expect(await specimenArchived({ specimens, species, measurements }, "anna")).toEqual([]);
    expect(measurements.calls).toEqual([]);
  });

  it("names no photo at all when no source is given: the entry stays as before", async () => {
    const away = await create("anna", "Weg");
    await archive(away.id);
    const [entry] = await specimenArchived({ specimens, species }, "anna");
    expect(entry).not.toHaveProperty("photo");
  });

  it("never shows a photo of a foreign plant, even when the port knows the id (P-04)", async () => {
    const annas = await create("anna", "Annas Topf");
    const bens = await create("ben", "Bens Topf");
    await archive(annas.id);
    await archive(bens.id, {}, ben);
    const measurements = new MeasurementsStub({
      [annas.id]: measured(PHOTO),
      [bens.id]: measured({ ...PHOTO, url: "/ben" }),
    });
    const list = await specimenArchived({ specimens, species, measurements }, "anna");
    expect(list.map((e) => [e.id, e.photo?.url])).toEqual([[annas.id, PHOTO.url]]);
  });
});

describe("US-BES-07 · SG-TYPE-08 an archived plant carries the two names of its species apart (issue 2175)", () => {
  it("US-BES-07 · SG-TYPE-08 a species the account cannot see has neither name (P-08)", async () => {
    const e = await create("anna", "Unbekannt");
    await archive(e.id);
    const unseen = new SpeciesStub([]);
    const [entry] = await specimenArchived({ specimens, species: unseen }, "anna");
    expect(entry).toMatchObject({
      speciesName: null,
      speciesLatinName: null,
      speciesGermanName: null,
    });
  });
});
