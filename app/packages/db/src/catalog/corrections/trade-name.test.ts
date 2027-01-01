import { randomUUID } from "node:crypto";
import { normalize } from "@pflanzendex/core";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assignRole } from "../../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../../kernel/index.ts";
import { CorrectionPostgres, SpeciesPostgres } from "../index.ts";
import {
  approvedSpeciesOf,
  createSpecies,
  decideCase,
  idOf,
  speciesValues,
} from "./decision-fixtures.ts";

// US-VAR-01 (issue 3440): a keeper proposes a trade name for an approved cultivar; a reviewer accepts or rejects it. Real
// PostgreSQL (`make db-up`). The tests write no catalog SQL except the account rows (AB-9).
let owner: Pool;
let admin: Pool;
let store: CorrectionPostgres;
const [anna, bert, operator, reviewer] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
/** Letters only: a species name holds no digit. */
const letters = (s: string) => s.replace(/[0-9]/g, (d) => "ghijklmnop"[Number(d)] ?? "q");
const run = letters(randomUUID().slice(0, 6));
let n = 0;
const tag = () => `${run}${letters(String(++n))}`;

/** A trade name no other test uses; its folded form is what the database stores. */
const tradeName = () => `Fol ${tag()}`;

/** An approved cultivar of a new parent; its latin name holds the cultivar name in quotes, as the seeds write it. */
async function cultivar(name: string): Promise<string> {
  const latin = `Genus ${tag()} '${name}'`;
  const values = { ...speciesValues(latin), epithet: null, cultivar: name };
  const r = await new SpeciesPostgres(owner).create(anna, values, [
    { field: "latin", display: latin, norm: normalize(latin) },
  ]);
  if (r.kind !== "fresh") throw new Error("duplicate");
  await decideCase(owner, {
    decider: operator,
    viewer: operator,
    speciesId: r.value.id,
    status: "reviewed",
    reason: null,
  });
  return r.value.id;
}

const propose = (user: string, species: string, value: string) =>
  store.create(user, {
    speciesId: species,
    field: "tradeName",
    proposedValue: value,
    norm: normalize(value),
    reason: "Gärtnerei-Etikett",
    source: null,
  });

const names = async (species: string) =>
  (
    await admin.query<{ field: string; norm: string }>(
      "select field, norm from species_name where species_id = $1 order by field, norm",
      [species],
    )
  ).rows;

const version = async (species: string) =>
  (await admin.query<{ version: number }>("select version from species where id = $1", [species]))
    .rows[0]?.version;

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  await migrate(owner);
  store = new CorrectionPostgres(owner);
  for (const id of [anna, bert, operator, reviewer])
    await withAccount(owner, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(owner, operator, "operator");
  await assignRole(owner, reviewer, "reviewer");
});

afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, bert, operator, reviewer]]);
  await Promise.all([owner.end(), admin.end()]);
});

describe("US-VAR-01 a proposal is stored open and the entry keeps its names", () => {
  it("US-VAR-01 stores the trade name with its folded form and adds no name to the entry", async () => {
    const cult = await cultivar("Albo");
    const name = tradeName();
    const c = await propose(anna, cult, name);
    expect(c).toMatchObject({
      status: "open",
      field: "tradeName",
      proposedValue: name,
      oldValue: null,
    });
    expect((await names(cult)).some((x) => x.field === "trade")).toBe(false);
    const norm = await admin.query<{ norm: string }>(
      "select norm from catalog_correction where id = $1",
      [idOf(c)],
    );
    expect(norm.rows[0]?.norm).toBe(normalize(name));
  });

  it("US-VAR-01 the database refuses a trade name of more than 160 characters and one without a value (P-03)", async () => {
    const cult = await cultivar("Lang");
    await expect(propose(anna, cult, "x".repeat(161))).rejects.toThrow();
    await expect(
      withAccount(owner, anna, (c) =>
        c.query(
          "insert into catalog_correction (account_id, species_id, field, proposed_value, reason, norm) values ($1, $2, 'trade_name', null, 'x', 'x')",
          [anna, cult],
        ),
      ),
    ).rejects.toThrow();
  });

  it("US-VAR-01 the same name, also folded differently, points a second keeper to the open proposal", async () => {
    const cult = await cultivar("Dublette");
    const name = tradeName();
    const first = await propose(anna, cult, name);
    const second = await propose(bert, cult, name.toUpperCase().replace(/ /g, "-"));
    expect(second).toEqual({ duplicate: idOf(first) });
  });

  it("US-VAR-01 a keeper cannot decide a trade-name proposal through SQL (P-03)", async () => {
    const cult = await cultivar("Sql");
    const c = await propose(anna, cult, tradeName());
    await expect(
      withAccount(owner, anna, (x) =>
        x.query("update catalog_correction set status = 'accepted' where id = $1", [idOf(c)]),
      ),
    ).rejects.toThrow();
    expect((await names(cult)).some((x) => x.field === "trade")).toBe(false);
  });

  it("US-VAR-01 another keeper does not list the proposal in their own corrections (P-04, P-05)", async () => {
    const cult = await cultivar("Privat");
    const c = await propose(anna, cult, tradeName());
    expect((await store.listMine(bert)).map((x) => x.id)).not.toContain(idOf(c));
    expect((await store.listMine(anna)).map((x) => x.id)).toContain(idOf(c));
  });
});

describe("US-VAR-01 the reviewer sees the duplicate hint and decides", () => {
  it("US-VAR-01 the review list names the other approved entries that hold the name", async () => {
    const name = tradeName();
    const holder = await approvedSpeciesOf(owner, anna, operator, name);
    const cult = await cultivar("Hinweis");
    const c = await propose(anna, cult, name);
    const entry = (await store.listOpen(reviewer)).find((x) => x.id === idOf(c));
    expect(entry?.duplicates).toEqual([{ speciesId: holder, latinName: name }]);
  });

  it("US-VAR-01 accepting adds the name as a trade name, raises no catalog version and writes no provenance", async () => {
    const cult = await cultivar("Ja");
    const name = tradeName();
    const c = await propose(anna, cult, name);
    const before = await version(cult);
    const r = await store.accept(reviewer, idOf(c));
    expect(r).toEqual({ version: null });
    expect(await version(cult)).toBe(before);
    expect(await names(cult)).toContainEqual({ field: "trade", norm: normalize(name) });
    const prov = await admin.query("select 1 from catalog_field_provenance where species_id = $1", [
      cult,
    ]);
    expect(prov.rowCount).toBe(0);
  });

  it("US-VAR-01 after accepting, the search for the trade name finds the entry and shows the matched trade name", async () => {
    const cult = await cultivar("Suche");
    const name = tradeName();
    const c = await propose(anna, cult, name);
    await store.accept(reviewer, idOf(c));
    const found = await new SpeciesPostgres(owner).search(anna, normalize(name));
    expect(found.species.find((s) => s.id === cult)?.hit).toEqual({
      field: "trade",
      display: name,
    });
  });

  it("US-VAR-01 accepting refuses a name another entry holds as name; the proposal stays open", async () => {
    const name = tradeName();
    await approvedSpeciesOf(owner, anna, operator, name);
    const cult = await cultivar("Belegt");
    const c = await propose(anna, cult, name);
    expect(await store.accept(reviewer, idOf(c))).toBe("name_taken");
    expect((await store.listMine(anna)).find((x) => x.id === idOf(c))?.status).toBe("open");
    expect((await names(cult)).some((x) => x.field === "trade")).toBe(false);
  });

  it("US-VAR-01 a second proposal of a name that an accepted entry now holds is refused with name_taken", async () => {
    const name = tradeName();
    const first = await cultivar("Erster");
    const second = await cultivar("Zweiter");
    const a = await propose(anna, first, name);
    const b = await propose(bert, second, name);
    expect(await store.accept(reviewer, idOf(a))).toEqual({ version: null });
    expect(await store.accept(reviewer, idOf(b))).toBe("name_taken");
  });

  it("US-VAR-01 accepting a name the entry already holds answers no_change and stays open", async () => {
    const cult = await cultivar("Schon");
    const name = tradeName();
    const c = await propose(anna, cult, name);
    await admin.query(
      "insert into species_name (species_id, field, display, norm) values ($1, 'synonym', $2, $3)",
      [cult, name, normalize(name)],
    );
    expect(await store.accept(reviewer, idOf(c))).toBe("no_change");
    expect((await store.listMine(anna)).find((x) => x.id === idOf(c))?.status).toBe("open");
  });

  it("US-VAR-01 rejecting keeps the entry unchanged and the keeper sees the reason", async () => {
    const cult = await cultivar("Nein");
    const c = await propose(anna, cult, tradeName());
    expect(await store.reject(reviewer, idOf(c), "Nur auf einem Etikett.")).toBe("rejected");
    expect((await names(cult)).some((x) => x.field === "trade")).toBe(false);
    expect((await store.listMine(anna)).find((x) => x.id === idOf(c))?.decisionReason).toBe(
      "Nur auf einem Etikett.",
    );
  });
});

/** A proposal of `creator` whose German name is the given name; pending until it is decided. */
async function holder(creator: string, name: string): Promise<string> {
  const latin = `Genus ${tag()}`;
  const r = await new SpeciesPostgres(owner).create(
    creator,
    { ...speciesValues(latin), germanName: name },
    [
      { field: "latin", display: latin, norm: normalize(latin) },
      { field: "german", display: name, norm: normalize(name) },
    ],
  );
  if (r.kind !== "fresh") throw new Error("duplicate");
  return r.value.id;
}

describe("US-VAR-01 a pending or rejected entry does not hold a trade name", () => {
  it("US-VAR-01 accepts a name that only a pending and a rejected proposal carry", async () => {
    const cult = await cultivar("Frei");
    const name = tradeName();
    await holder(reviewer, name); // pending, the reviewer's own
    const rejected = await holder(bert, name);
    await decideCase(owner, {
      decider: operator,
      viewer: operator,
      speciesId: rejected,
      status: "rejected",
      reason: "Doppelt",
    });
    const c = await propose(anna, cult, name);
    expect((await store.listOpen(reviewer)).find((x) => x.id === idOf(c))?.duplicates).toEqual([]);
    expect(await store.accept(reviewer, idOf(c))).toEqual({ version: null });
  });
});

describe("US-VAR-01 the trade-name target is an approved entry the caller sees", () => {
  it("US-VAR-01 reads an approved entry with its latin name and cultivar, and whether it holds the name yet", async () => {
    const cult = await cultivar("Target");
    const name = tradeName();
    expect(await store.tradeNameTarget(anna, cult, normalize(name))).toEqual({
      latinName: expect.stringContaining("'Target'"),
      cultivar: "Target",
      holds: false,
    });
    const c = await propose(anna, cult, name);
    await store.accept(reviewer, idOf(c));
    expect(await store.tradeNameTarget(anna, cult, normalize(name))).toMatchObject({ holds: true });
    expect(await store.tradeNameTarget(anna, cult, normalize(tradeName()))).toMatchObject({
      holds: false,
    });
  });

  it("US-VAR-01 has no trade-name target for a pending or a rejected entry, nor for an unknown id", async () => {
    const pending = await createSpecies(owner, anna, `Genus ${tag()}`);
    const rejected = await createSpecies(owner, anna, `Genus ${tag()}`);
    await decideCase(owner, {
      decider: operator,
      viewer: operator,
      speciesId: rejected,
      status: "rejected",
      reason: "Falsch",
    });
    const norm = normalize(tradeName());
    expect(await store.tradeNameTarget(anna, pending, norm)).toBeNull();
    expect(await store.tradeNameTarget(anna, rejected, norm)).toBeNull();
    expect(await store.tradeNameTarget(anna, randomUUID(), norm)).toBeNull();
  });

  it("US-VAR-01 another account gets no target for a pending entry of someone else, and still sees an approved one", async () => {
    const pending = await createSpecies(owner, anna, `Genus ${tag()}`);
    const norm = normalize(tradeName());
    expect(await store.tradeNameTarget(bert, pending, norm)).toBeNull();
    const approved = await cultivar("Visible");
    expect(await store.tradeNameTarget(bert, approved, norm)).toMatchObject({
      cultivar: "Visible",
      holds: false,
    });
  });
});

describe("US-VAR-01 the entry keeps no keeper's name (FR-BES-21)", () => {
  it("US-VAR-01 the names of an entry carry no account column", async () => {
    const r = await admin.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'species_name' and table_schema = 'public'",
    );
    expect(r.rows.map((x) => x.column_name)).not.toContain("account_id");
  });
});

describe("US-VAR-01 the trade name is not one of the versioned catalog fields", () => {
  it("US-VAR-01 the three versioned fields keep their own columns; the trade name has none on the entry", async () => {
    const r = await admin.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_name = 'species' and table_schema = 'public'",
    );
    expect(r.rows.map((x) => x.column_name)).not.toContain("trade_name");
  });
});
