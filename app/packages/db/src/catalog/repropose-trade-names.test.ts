import { randomUUID } from "node:crypto";
import { normalize } from "@pflanzendex/core";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reviewCaseOf } from "../erasure-catalog-fixtures.ts";
import { assignRole, deleteAccountsWithCatalog } from "../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { decideCase, idOf, speciesValues } from "./corrections/decision-fixtures.ts";
import { CorrectionPostgres, ReviewPostgres, SpeciesPostgres } from "./index.ts";
import type { SpeciesName, SpeciesValues } from "./species/species.ts";

// US-VAR-01 (issue 3443, point 2; issue 3462): a repropose of a taken-back or rejected cultivar entry keeps its trade
// names, and the function takes no trade name from its payload. A rename of the latin name (issue 3484, owner decision
// 2027-01-01) keeps the trade names and clears their stored sources; the history keeps the sources. Real PostgreSQL
// (`make db-up`). Like the other catalog tests, the trade-name rows with a source are written here directly, in the shape
// the seeds store.
let owner: Pool;
let admin: Pool;
let species: SpeciesPostgres;
let store: CorrectionPostgres;
let review: ReviewPostgres;
const [keeper, operator, reviewer] = [randomUUID(), randomUUID(), randomUUID()];
const all = [keeper, operator, reviewer];
/** Letters only: a name holds no digit. */
const letters = (s: string) => s.replace(/[0-9]/g, (d) => "ghijklmnop"[Number(d)] ?? "q");
const run = letters(randomUUID().slice(0, 6));
let n = 0;
const tag = () => `${run}${letters(String(++n))}`;

/** A trade name no other test uses. */
const tradeName = () => `Fol ${tag()}`;

interface Entry {
  readonly id: string;
  readonly latin: string;
  readonly cultivar: string | null;
  readonly synonyms: string[];
}

const valuesOf = (latin: string, cultivar: string | null, synonyms: string[]): SpeciesValues => ({
  ...speciesValues(latin),
  epithet: null,
  cultivar,
  synonyms,
});
const namesOf = (latin: string, synonyms: string[]): SpeciesName[] => [
  { field: "latin", display: latin, norm: normalize(latin) },
  ...synonyms.map((s) => ({ field: "synonym" as const, display: s, norm: normalize(s) })),
];

/** An approved cultivar entry of the keeper, with the synonyms of its proposal. */
async function cultivar(name: string, synonyms: string[] = []): Promise<Entry> {
  const latin = `Genus ${tag()} '${name}'`;
  const r = await species.create(keeper, valuesOf(latin, name, synonyms), namesOf(latin, synonyms));
  if (r.kind !== "fresh") throw new Error("duplicate");
  await decideCase(owner, {
    decider: operator,
    viewer: operator,
    speciesId: r.value.id,
    status: "reviewed",
    reason: null,
  });
  return { id: r.value.id, latin, cultivar: name, synonyms };
}

/** A keeper's proposal that the reviewer rejects (no cultivar). */
async function rejectedProposal(latin: string): Promise<string> {
  const r = await species.create(keeper, valuesOf(latin, null, []), namesOf(latin, []));
  if (r.kind !== "fresh") throw new Error("duplicate");
  await decideCase(owner, {
    decider: reviewer,
    viewer: reviewer,
    speciesId: r.value.id,
    status: "rejected",
    reason: "Source missing",
  });
  return r.value.id;
}

/** The keeper proposes `name` for the entry and the reviewer accepts it: the name is a trade name of the entry. */
async function accepted(id: string, name: string): Promise<void> {
  const c = await store.create(keeper, {
    speciesId: id,
    field: "tradeName",
    proposedValue: name,
    norm: normalize(name),
    reason: "Nursery label",
    source: null,
  });
  expect(await store.accept(reviewer, idOf(c))).toEqual({ version: null });
}

/** A trade name with the source that states it (FR-BES-29), as the seeds store it. */
async function sourcedTradeName(id: string, name: string): Promise<void> {
  await admin.query(
    `insert into species_name (species_id, field, display, norm, source, link, license, retrieved_on)
     values ($1, 'trade', $2, $3, 'shop', 'https://example.org/sorte', 'CC0-1.0', '2026-12-01')`,
    [id, name, normalize(name)],
  );
}

/** The reviewer takes the approval back and rejects the entry: the state its creator proposes again from. */
async function takenBackAndRejected(id: string): Promise<void> {
  const caseId = await reviewCaseOf(owner, operator, id);
  expect(await review.takeBack(operator, caseId ?? "", "Source missing")).toMatchObject({
    status: "proposal",
  });
  await decideCase(owner, {
    decider: reviewer,
    viewer: reviewer,
    speciesId: id,
    status: "rejected",
    reason: "Source missing",
  });
}

/** The creator proposes the entry again, under `latin` and with `synonyms` (the payload the creator sends). */
const proposeAgain = (e: Entry, latin = e.latin, synonyms: string[] = []) =>
  species.repropose(keeper, e.id, valuesOf(latin, e.cultivar, synonyms), namesOf(latin, synonyms));

interface NameRow {
  display: string;
  norm: string;
  source: string | null;
  link: string | null;
  license: string | null;
  retrievedOn: string | null;
}

/** A name in the history snapshot of a repropose (the names of the entry before the repropose). */
interface SnapshotName {
  field: string;
  display: string;
  source?: string | null;
  link?: string | null;
  license?: string | null;
  retrieved_on?: string | null;
}

/** The trade-name rows of an entry, with their source columns. */
async function tradeRows(id: string): Promise<NameRow[]> {
  const r = await admin.query<NameRow>(
    `select display, norm, source, link, license, to_char(retrieved_on, 'YYYY-MM-DD') as "retrievedOn"
       from species_name where species_id = $1 and field = 'trade' order by norm`,
    [id],
  );
  return r.rows;
}

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  await migrate(owner);
  species = new SpeciesPostgres(owner);
  store = new CorrectionPostgres(owner);
  review = new ReviewPostgres(owner);
  for (const id of all)
    await withAccount(owner, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(owner, operator, "operator");
  await assignRole(owner, reviewer, "reviewer");
});

afterAll(async () => {
  await deleteAccountsWithCatalog(all);
  await Promise.all([owner.end(), admin.end()]);
});

describe("US-VAR-01 a repropose keeps the trade names of the entry (issue 3443, issue 3462)", () => {
  it("US-VAR-01 a trade name the reviewer accepted stays on the entry when the approval is taken back and the entry is proposed again", async () => {
    const cult = await cultivar("Stays");
    const name = tradeName();
    await accepted(cult.id, name);
    await takenBackAndRejected(cult.id);
    expect(await proposeAgain(cult)).toMatchObject({ kind: "fresh", value: { id: cult.id } });
    expect((await tradeRows(cult.id)).map((x) => x.norm)).toEqual([normalize(name)]);
  });

  it("US-VAR-01 a trade name row with its source keeps the source, the link, the license and the day after the repropose", async () => {
    const cult = await cultivar("Sourced");
    const name = tradeName();
    await sourcedTradeName(cult.id, name);
    await takenBackAndRejected(cult.id);
    await proposeAgain(cult);
    expect(await tradeRows(cult.id)).toEqual([
      {
        display: name,
        norm: normalize(name),
        source: "shop",
        link: "https://example.org/sorte",
        license: "CC0-1.0",
        retrievedOn: "2026-12-01",
      },
    ]);
  });

  it("US-VAR-01 a rename of the latin name keeps the trade name and clears its stored source; a synonym the payload drops is replaced as before (issue 3484)", async () => {
    const cult = await cultivar("Edited", [`Alt ${tag()}`]);
    const name = tradeName();
    await sourcedTradeName(cult.id, name);
    await takenBackAndRejected(cult.id);
    const changed = `Genus ${tag()} 'Edited'`;
    expect(await proposeAgain(cult, changed, [])).toMatchObject({
      kind: "fresh",
      value: { id: cult.id, latinName: changed },
    });
    const rows = await admin.query<{ field: string; display: string; source: string | null }>(
      "select field, display, source from species_name where species_id = $1 order by field, display",
      [cult.id],
    );
    expect(rows.rows).toEqual([
      { field: "latin", display: changed, source: null },
      { field: "trade", display: name, source: null },
    ]);
    expect(await tradeRows(cult.id)).toEqual([
      {
        display: name,
        norm: normalize(name),
        source: null,
        link: null,
        license: null,
        retrievedOn: null,
      },
    ]);
  });

  it("US-VAR-01 a quote or case change of the latin name is no rename: the key is the same and the trade name keeps its source (issue 3484)", async () => {
    const cult = await cultivar("Quoted");
    const name = tradeName();
    await sourcedTradeName(cult.id, name);
    await takenBackAndRejected(cult.id);
    const respelled = cult.latin.replaceAll("'", "").toUpperCase();
    expect(await proposeAgain(cult, respelled, [])).toMatchObject({ kind: "fresh" });
    expect(await tradeRows(cult.id)).toEqual([
      {
        display: name,
        norm: normalize(name),
        source: "shop",
        link: "https://example.org/sorte",
        license: "CC0-1.0",
        retrievedOn: "2026-12-01",
      },
    ]);
  });

  it("US-VAR-01 the history of a rename keeps the source, link, license and day of each trade name it clears (P-10, issue 3484)", async () => {
    const cult = await cultivar("History");
    const name = tradeName();
    await sourcedTradeName(cult.id, name);
    await takenBackAndRejected(cult.id);
    await proposeAgain(cult, `Genus ${tag()} 'Renamed'`);
    const caseId = await reviewCaseOf(owner, operator, cult.id);
    const snapshot = await admin.query<{ names: SnapshotName[] }>(
      `select snapshot->'names' as names from review_decision
        where case_id = $1 and decision = 'proposed_again'`,
      [caseId],
    );
    expect(snapshot.rows[0]?.names).toContainEqual({
      field: "trade",
      display: name,
      source: "shop",
      link: "https://example.org/sorte",
      license: "CC0-1.0",
      retrieved_on: "2026-12-01",
    });
  });

  it("US-VAR-01 the repropose function takes no trade name from its payload and gives no source to a name that is not a trade name (P-03)", async () => {
    const latin = `Genus ${tag()} proposal`;
    const id = await rejectedProposal(latin);
    const injected = tradeName();
    const payload = [
      {
        field: "latin",
        display: latin,
        norm: normalize(latin),
        source: "shop",
        link: "https://example.org/latin",
        license: "CC0-1.0",
        retrieved_on: "2026-12-01",
      },
      {
        field: "trade",
        display: injected,
        norm: normalize(injected),
        source: "shop",
        link: "https://example.org/trade",
        license: "CC0-1.0",
        retrieved_on: "2026-12-01",
      },
    ];
    const outcome = await withAccount(owner, keeper, (c) =>
      c.query<{ outcome: string }>(
        "select catalog_repropose($1, '{}'::jsonb, $2::jsonb) as outcome",
        [id, JSON.stringify(payload)],
      ),
    );
    expect(outcome.rows[0]?.outcome).toBe("ok");
    expect(await tradeRows(id)).toEqual([]);
    const latinRow = await admin.query(
      "select source, link, license, retrieved_on from species_name where species_id = $1 and field = 'latin'",
      [id],
    );
    expect(latinRow.rows).toEqual([
      { source: null, link: null, license: null, retrieved_on: null },
    ]);
  });

  it("US-VAR-01 after the repropose another entry still cannot take the trade name: the unique index refuses it as before", async () => {
    const holder = await cultivar("Holder");
    const name = tradeName();
    await accepted(holder.id, name);
    const other = await cultivar("Other");
    const c = await store.create(keeper, {
      speciesId: other.id,
      field: "tradeName",
      proposedValue: name,
      norm: normalize(name),
      reason: "Nursery label",
      source: null,
    });
    expect(await store.accept(reviewer, idOf(c))).toBe("name_taken");
    await takenBackAndRejected(holder.id);
    await proposeAgain(holder);
    expect(await store.accept(reviewer, idOf(c))).toBe("name_taken");
    expect((await tradeRows(holder.id)).map((x) => x.norm)).toEqual([normalize(name)]);
  });
});
