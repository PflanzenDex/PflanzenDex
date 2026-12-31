import { randomUUID } from "node:crypto";
import { wishNameKey } from "@pflanzendex/core";
import type { Pool } from "pg";
import { applyRows } from "./catalog/index.ts";
import { mergeTargetPorts, type MergeTargetPorts } from "./erasure-merge-target-fixtures.ts";
import {
  approvedCultivar,
  approvedSpecies,
  cultivarSeedRow,
  type Proposal,
} from "./erasure-merge-target-setup.ts";
import { assignRole, createAccountWithName } from "./fixtures.ts";
import { createFileDatabase, migrate, openPool, withAccount } from "./kernel/index.ts";

// Setup of the tests of the merge of two approved cultivar entries (US-VAR-03): a database of its own, owned by a role
// that is neither superuser nor BYPASSRLS (as in production), accounts, an approved species with its cultivars and the
// rows of keepers that a merge moves. It writes across modules, so it lives beside the tests in the root (AB-9).

export interface Entry {
  readonly id: string;
  readonly latin: string;
}

export interface EntryPairFixture {
  readonly parent: Proposal;
  readonly from: Entry;
  readonly into: Entry;
}

async function accounts(owner: Pool, run: string) {
  const [keeperA, keeperB, stranger, reviewer, operator] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  for (const id of [keeperA, keeperB, stranger, reviewer, operator])
    await createAccountWithName(owner, id, `Account ${run} ${id.slice(0, 4)}`);
  await assignRole(owner, reviewer, "reviewer");
  await assignRole(owner, operator, "operator");
  return { keeperA, keeperB, stranger, reviewer, operator };
}

async function idOfSpecies(admin: Pool, latin: string): Promise<string> {
  const r = await admin.query<{ id: string }>("select id from species where latin_name = $1", [
    latin,
  ]);
  return (r.rows[0] as { id: string }).id;
}

/** A new pair of letters per call: a species name holds no digit. */
function letterSequence() {
  let counter = 0;
  const letter = (n: number) => String.fromCharCode(97 + (n % 26));
  return () => {
    const n = counter++;
    return `${letter(Math.floor(n / 26))}${letter(n)}`;
  };
}

interface Setup {
  readonly owner: Pool;
  readonly admin: Pool;
  readonly ports: MergeTargetPorts;
  readonly run: string;
  readonly next: () => string;
  readonly who: Awaited<ReturnType<typeof accounts>>;
}

/** The catalog entries a test merges. */
function catalogRows({ owner, admin, ports, run, next, who }: Setup) {
  const setup = { ports, admin, operator: who.operator };

  /** A species of its own, approved, for the cultivars of one test. */
  const parentSpecies = () => approvedSpecies(setup, who.keeperA, `Varmerge ${run}${next()}`);

  async function seedCultivar(parent: Proposal, name: string): Promise<Entry> {
    const latin = `${parent.latinName} '${name}'`;
    await withAccount(owner, who.operator, (c) =>
      applyRows(c, who.operator, `V001__us-var-03-${next()}.json`, [
        cultivarSeedRow(parent.latinName, name),
      ]),
    );
    return { id: await idOfSpecies(admin, latin), latin };
  }

  /** A parent and two cultivars of it: the one that goes and the one that stays. */
  async function pair(): Promise<EntryPairFixture> {
    const parent = await parentSpecies();
    const from = await seedCultivar(parent, `Alt ${next()}${run}`);
    const into = await seedCultivar(parent, `Neu ${next()}${run}`);
    return { parent, from, into };
  }

  /** A new keeper (for a test that erases the account). */
  async function newKeeper(): Promise<string> {
    const id = randomUUID();
    await createAccountWithName(owner, id, `Account ${run} ${id.slice(0, 4)}`);
    return id;
  }

  /** A cultivar entry that `user` proposed and the operator approved; it names no species. */
  async function keeperEntry(user: string): Promise<Entry & { readonly caseId: string }> {
    const p = await approvedCultivar(setup, user, `Varmerge ${run}${next()}`, `Eigen ${next()}`);
    return { id: p.speciesId, latin: p.latinName, caseId: p.caseId };
  }
  return { parentSpecies, seedCultivar, pair, newKeeper, keeperEntry };
}

/** The rows of keepers that point at an entry. */
function keeperRows({ admin, ports, next }: Setup) {
  async function plant(user: string, speciesId: string, marker: string | null): Promise<string> {
    const r = await ports.specimens.create(user, {
      speciesId,
      name: `Pflanze ${next()}${marker ?? ""}`,
      marker,
      locationId: null,
      caughtAt: "2026-10-04",
    });
    if (typeof r === "string") throw new Error(r);
    return r.id;
  }

  async function wish(user: string, name: string): Promise<string> {
    const r = await admin.query<{ id: string }>(
      "insert into wish (account_id, name, name_key) values ($1, $2, $3) returning id",
      [user, name, wishNameKey(name)],
    );
    return (r.rows[0] as { id: string }).id;
  }

  async function draft(user: string, type: string, content: Record<string, string>) {
    const connection = await admin.query<{ id: string }>(
      `insert into ai_connection (account_id, client_id, client_name) values ($1, $2, 'Fixture')
       returning id`,
      [user, `https://client.example/${randomUUID()}`],
    );
    const json = JSON.stringify(content);
    const r = await admin.query<{ id: string }>(
      `insert into ai_draft (account_id, connection_id, type, content, content_key, source)
       values ($1, $2, $3, $4, $5, 'test') returning id`,
      [user, (connection.rows[0] as { id: string }).id, type, json, json],
    );
    return (r.rows[0] as { id: string }).id;
  }
  return { plant, wish, draft };
}

export async function createEntryWorld(label: string) {
  const created = await createFileDatabase(label);
  const owner = openPool(created.ownerUrl);
  owner.on("error", () => undefined);
  const admin = openPool(created.fixtureUrl, true);
  await migrate(owner);
  const ports: MergeTargetPorts = mergeTargetPorts(owner);
  const run = randomUUID()
    .replace(/[0-9-]/g, "")
    .slice(0, 8);
  const next = letterSequence();
  const who = await accounts(owner, run);
  const setup: Setup = { owner, admin, ports, run, next, who };
  const drop = async () => {
    await Promise.all([owner.end(), admin.end()]);
    await created.drop();
  };
  return {
    ...who,
    owner,
    admin,
    ports,
    run,
    next,
    ...catalogRows(setup),
    ...keeperRows(setup),
    drop,
  };
}

export type EntryWorld = Awaited<ReturnType<typeof createEntryWorld>>;
