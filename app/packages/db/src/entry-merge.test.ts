import { normalize, wishNameKey } from "@pflanzendex/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AI_ENTRY_REPOINTER } from "./ai/index.ts";
import { EntryMergePostgres } from "./catalog/index.ts";
import type { EntryRepointer } from "./catalog/index.ts";
import { applyRows } from "./catalog/seeds/seed-apply.ts";
import { COLLECTION_ENTRY_REPOINTER } from "./collection/index.ts";
import { createEntryWorld, type Entry, type EntryWorld } from "./entry-merge-setup.ts";
import {
  accountCount,
  caseStatus,
  dropCareProfile,
  speciesCount,
} from "./erasure-merge-target-fixtures.ts";
import { cultivarSeedRow, eraseDueAccount, proposeSpecies } from "./erasure-merge-target-setup.ts";
import { withAccount } from "./kernel/index.ts";
import { WISHLIST_ENTRY_REPOINTER } from "./wishlist/index.ts";

// US-VAR-03 (issue 1344, owner decisions 2026-12-31): a reviewer merges two approved cultivar entries of one line. Real
// PostgreSQL, a database of its own owned by the test owner role (neither superuser nor BYPASSRLS, as in production), so
// the owner policies of the migrations are what lets the move see other keepers' rows.
const REPOINTERS: readonly EntryRepointer[] = [
  COLLECTION_ENTRY_REPOINTER,
  WISHLIST_ENTRY_REPOINTER,
  AI_ENTRY_REPOINTER,
];
const WORDING = { marker: "Neu", duplicateCorrection: "Doppelter Vorschlag" };
let w: EntryWorld;
let merges: EntryMergePostgres;

beforeAll(async () => {
  w = await createEntryWorld("usvar03");
  merges = new EntryMergePostgres(w.owner, REPOINTERS);
});
afterAll(() => w.drop());

const merge = (from: Entry, into: Entry, user = w.reviewer) =>
  merges.merge(user, { fromId: from.id, intoId: into.id, wording: WORDING });

async function specimenRows(ids: readonly string[]) {
  const r = await w.admin.query<{
    id: string;
    species: string;
    marker: string | null;
    name: string;
  }>("select id, species_id as species, marker, name from specimen where id = any($1::uuid[])", [
    ids,
  ]);
  return ids.map((id) => r.rows.find((x) => x.id === id));
}

async function wishNames(ids: readonly string[]): Promise<readonly (string | undefined)[]> {
  const r = await w.admin.query<{ id: string; name: string }>(
    "select id, name from wish where id = any($1::uuid[])",
    [ids],
  );
  return ids.map((id) => r.rows.find((x) => x.id === id)?.name);
}

const speciesOfProfiles = async (user: string) =>
  (await w.ports.profiles.list(user)).map((p) => [p.speciesId, p.ownHints]);

describe("US-VAR-03 the merge moves every keeper's rows, and only those of the pair", () => {
  it("US-VAR-03 US-VAR-02 plants and care profiles of two keepers follow, so caught status follows; other rows stay", async () => {
    const { from, into } = await w.pair();
    const elsewhere = await w.pair();
    const a = await w.plant(w.keeperA, from.id, null);
    const b = await w.plant(w.keeperB, from.id, "Fenster");
    const unrelated = await w.plant(w.keeperB, elsewhere.from.id, null);
    await w.ports.profiles.update(w.keeperB, from.id, { ownHints: "B bei alt" });

    expect(await merge(from, into)).toBe("merged");

    expect((await specimenRows([a, b, unrelated])).map((x) => x?.species)).toEqual([
      into.id,
      into.id,
      elsewhere.from.id,
    ]);
    expect((await specimenRows([b]))[0]).toMatchObject({ marker: "Fenster" });
    expect(await speciesOfProfiles(w.keeperB)).toEqual([[into.id, "B bei alt"]]);
    const closed = await w.admin.query<{ status: string; merged: string }>(
      "select status, merged_into as merged from review_case where object_id = $1",
      [from.id],
    );
    expect(closed.rows).toEqual([{ status: "merged", merged: into.id }]);
  });

  it("US-VAR-03 one keeper with the same marker on both entries keeps both plants; the moved one gets a distinct marker", async () => {
    const { from, into } = await w.pair();
    const stays = await w.plant(w.keeperA, into.id, "1");
    const moves = await w.plant(w.keeperA, from.id, "1");
    expect(await merge(from, into)).toBe("merged");
    const [first, second] = await specimenRows([stays, moves]);
    expect(first).toMatchObject({ species: into.id, marker: "1" });
    expect(second).toMatchObject({ species: into.id, marker: "1 2" });
    expect(second?.name).not.toBe(first?.name);
  });

  it("US-VAR-03 two plants without a marker: the one of the remaining entry stays unmarked, the moved one is marked", async () => {
    const { from, into } = await w.pair();
    const stays = await w.plant(w.keeperA, into.id, null);
    const moves = await w.plant(w.keeperA, from.id, null);
    expect(await merge(from, into)).toBe("merged");
    const [first, second] = await specimenRows([stays, moves]);
    expect(first).toMatchObject({ marker: null });
    expect(second).toMatchObject({ species: into.id, marker: "Neu" });
  });

  it("US-VAR-03 a keeper with a care profile for both entries keeps the one of the remaining entry; the other stays stored", async () => {
    const { from, into } = await w.pair();
    await w.ports.profiles.update(w.keeperB, into.id, { ownHints: "gilt" });
    await w.ports.profiles.update(w.keeperB, from.id, { ownHints: "bleibt gespeichert" });
    expect(await merge(from, into)).toBe("merged");
    expect(await speciesOfProfiles(w.keeperB)).toEqual(
      expect.arrayContaining([
        [into.id, "gilt"],
        [from.id, "bleibt gespeichert"],
      ]),
    );
  });

  it("US-VAR-03 a wish named after the merged entry takes the remaining name; a keeper who wishes for both keeps both", async () => {
    const { from, into } = await w.pair();
    const renamed = await w.wish(w.keeperA, from.latin);
    const oldOne = await w.wish(w.keeperB, from.latin);
    const newOne = await w.wish(w.keeperB, into.latin);
    const other = await w.wish(w.keeperB, `Etwas anderes ${w.run}`);
    expect(await merge(from, into)).toBe("merged");
    expect(await wishNames([renamed, oldOne, newOne, other])).toEqual([
      into.latin,
      from.latin,
      into.latin,
      `Etwas anderes ${w.run}`,
    ]);
    const key = await w.admin.query<{ k: string }>("select name_key as k from wish where id = $1", [
      renamed,
    ]);
    expect(key.rows[0]?.k).toBe(wishNameKey(into.latin));
  });

  it("US-VAR-03 a name too long for a wish leaves that wish as it was, and the merge still happens", async () => {
    const { from, into } = await w.pair();
    const mine = await w.wish(w.keeperA, from.latin);
    await w.admin.query(
      "insert into discover_postponement (account_id, name, name_key) values ($1, $2, $3)",
      [w.keeperB, from.latin, wishNameKey(from.latin)],
    );
    // 140 characters: an entry may carry 160, a wish 120, a postponed name of Discover 200. Renaming an entry drops its
    // species link, so the merged one gives up its own too (the merge of two entries without a species is allowed).
    const long = `${into.latin} ${"x".repeat(139 - into.latin.length)}`;
    await w.admin.query("update species set latin_name = $2 where id = $1", [into.id, long]);
    await w.admin.query("update species set parent_species_id = null where id = $1", [from.id]);

    expect(await merge(from, into)).toBe("merged");

    expect(await wishNames([mine])).toEqual([from.latin]);
    const later = await w.admin.query<{ name: string }>(
      "select name from discover_postponement where account_id = $1 and name_key = $2",
      [w.keeperB, wishNameKey(long)],
    );
    expect(later.rows).toEqual([{ name: long }]);
  });

  it("US-VAR-03 the database writes the same normal form of a wish name as core", async () => {
    for (const name of ["Monstera  'Albo'", "  Ficus Élastica ", "Hoya KERRII"]) {
      const r = await w.admin.query<{ k: string }>("select wishlist_name_key($1) as k", [name]);
      expect(r.rows[0]?.k).toBe(wishNameKey(name));
    }
  });
});

describe("US-VAR-03 the merged name and its links still lead somewhere", () => {
  it("US-VAR-03 the old name and the trade names find the remaining entry; the merged entry leaves the search and its page leads on", async () => {
    const { from, into } = await w.pair();
    const trade = `Handelsname ${w.run}${w.next()}`;
    await w.admin.query(
      `insert into species_name (species_id, field, display, norm, source, link, license, retrieved_on)
       values ($1, 'trade', $2, $3, 'shop', 'https://example.org/sorte', 'CC0-1.0', '2026-12-01')`,
      [from.id, trade, trade.toLowerCase()],
    );
    expect(await merge(from, into)).toBe("merged");

    for (const term of [from.latin, trade]) {
      // The store takes the normalized text, as the search operation of core passes it.
      const found = await w.ports.species.search(w.stranger, normalize(term));
      expect(found.species.map((s) => s.id)).toContain(into.id);
      expect(found.species.map((s) => s.id)).not.toContain(from.id);
    }
    expect(await w.ports.species.mergedEntry(w.stranger, from.id)).toBe(into.id);
    expect(await w.ports.species.mergedInto(w.stranger, from.id)).toEqual({
      id: into.id,
      latinName: into.latin,
      cultivar: true,
    });
    const rest = await w.ports.species.find(w.stranger, into.id);
    expect(rest?.formerNames).toEqual([from.latin]);
    expect(rest?.tradeNames).toEqual([trade]);
  });

  it("US-VAR-03 a chain: A into B, then B into C: names, record and review case of A follow to C", async () => {
    const parent = await w.parentSpecies();
    const a = await w.seedCultivar(parent, `Kette A ${w.run}`);
    const b = await w.seedCultivar(parent, `Kette B ${w.run}`);
    const c = await w.seedCultivar(parent, `Kette C ${w.run}`);
    const mine = await w.plant(w.keeperA, a.id, null);
    expect(await merge(a, b)).toBe("merged");
    expect(await merge(b, c)).toBe("merged");
    expect(await w.ports.species.mergedEntry(w.stranger, a.id)).toBe(c.id);
    expect((await w.ports.species.find(w.stranger, c.id))?.formerNames?.toSorted()).toEqual(
      [a.latin, b.latin].toSorted(),
    );
    expect((await specimenRows([mine]))[0]?.species).toBe(c.id);
    const cases = await w.admin.query<{ merged: string }>(
      "select merged_into as merged from review_case where object_id = any($1::uuid[])",
      [[a.id, b.id]],
    );
    expect(cases.rows.map((r) => r.merged)).toEqual([c.id, c.id]);
  });

  it("US-VAR-03 a write that still names the merged entry is refused after the merge", async () => {
    const { from, into } = await w.pair();
    expect(await merge(from, into)).toBe("merged");
    await expect(w.plant(w.keeperA, from.id, null)).rejects.toThrow();
  });

  it("US-VAR-03 a later seed run does not create the merged entry again", async () => {
    const { parent, from, into } = await w.pair();
    expect(await merge(from, into)).toBe("merged");
    const name = from.latin.slice(parent.latinName.length + 2, -1);
    const result = await withAccount(w.owner, w.operator, (c) =>
      applyRows(c, w.operator, "V001__us-var-03-again.json", [
        cultivarSeedRow(parent.latinName, name),
      ]),
    );
    expect(result.report.created).toBe(0);
  });
});

describe("US-VAR-03 corrections and drafts follow the entry", () => {
  async function correction(speciesId: string, user: string, value: string): Promise<string> {
    const r = await w.admin.query<{ id: string }>(
      `insert into catalog_correction (account_id, species_id, field, proposed_value, reason)
       values ($1, $2, 'german_name', $3, 'Quelle') returning id`,
      [user, speciesId, value],
    );
    return (r.rows[0] as { id: string }).id;
  }

  it("US-VAR-03 open corrections move to the remaining entry; one that it already has is rejected with the reason", async () => {
    const { from, into } = await w.pair();
    await correction(into.id, w.keeperA, "Gleich");
    const same = await correction(from.id, w.keeperB, "Gleich");
    const moved = await correction(from.id, w.keeperB, "Anders");
    expect(await merge(from, into)).toBe("merged");
    const r = await w.admin.query<{ id: string; species: string; status: string; reason: string }>(
      `select id, species_id as species, status, decision_reason as reason from catalog_correction
        where id = any($1::uuid[])`,
      [[same, moved]],
    );
    const by = (id: string) => r.rows.find((x) => x.id === id);
    expect(by(same)).toMatchObject({ status: "rejected", reason: WORDING.duplicateCorrection });
    expect(by(moved)).toMatchObject({ status: "open", species: into.id });
  });

  it("US-VAR-03 open AI drafts that name the merged entry by id or by name resolve to the remaining one", async () => {
    const { from, into } = await w.pair();
    const byId = await w.draft(w.keeperA, "specimen", { speciesId: from.id });
    const byName = await w.draft(w.keeperB, "wish", { name: from.latin });
    const unrelated = await w.draft(w.keeperB, "wish", { name: `Unberührt ${w.run}` });
    expect(await merge(from, into)).toBe("merged");
    const r = await w.admin.query<{ id: string; content: Record<string, string> }>(
      "select id, content from ai_draft where id = any($1::uuid[])",
      [[byId, byName, unrelated]],
    );
    const by = (id: string) => r.rows.find((x) => x.id === id)?.content;
    expect(by(byId)).toEqual({ speciesId: into.id });
    expect(by(byName)).toEqual({ name: into.latin });
    expect(by(unrelated)).toEqual({ name: `Unberührt ${w.run}` });
  });
});

describe("US-VAR-03 refusals: the rules of the pair, the role and all or nothing", () => {
  it("US-VAR-03 entries of two species are refused; so is a remaining entry without the species of the merged one", async () => {
    const one = await w.pair();
    const two = await w.pair();
    expect(await merge(one.from, two.into)).toBe("refused");
    const without = await w.pair();
    await w.admin.query("update species set parent_species_id = null where id = $1", [
      without.into.id,
    ]);
    expect(await merge(without.from, without.into)).toBe("refused");
    expect(await merge(without.into, without.from)).toBe("merged");
    expect(await merge(one.from, one.from)).toBe("refused");
  });

  it("US-VAR-03 two entries without a species may be merged", async () => {
    const { from, into } = await w.pair();
    await w.admin.query("update species set parent_species_id = null where id = any($1::uuid[])", [
      [from.id, into.id],
    ]);
    expect(await merge(from, into)).toBe("merged");
  });

  it("US-VAR-03 a keeper who is no reviewer does not merge; the database refuses", async () => {
    const { from, into } = await w.pair();
    const mine = await w.plant(w.keeperA, from.id, null);
    await expect(merge(from, into, w.keeperA)).rejects.toMatchObject({ code: "42501" });
    for (const sql of [
      "select collection_merge_entry($1, $2, '')",
      "select wishlist_merge_entry($1, $2)",
      "select ai_merge_entry($1, $2)",
    ])
      await expect(
        withAccount(w.owner, w.keeperA, (c) => c.query(sql, [from.id, into.id])),
      ).rejects.toMatchObject({ code: "42501" });
    expect((await specimenRows([mine]))[0]?.species).toBe(from.id);
  });

  it("US-VAR-03 all or nothing: when one part fails, both entries and every row stay as they were", async () => {
    const { from, into } = await w.pair();
    const mine = await w.plant(w.keeperA, from.id, null);
    const boom: EntryRepointer = {
      kind: "boom",
      repoint: async () => {
        throw new Error("boom");
      },
    };
    const failing = new EntryMergePostgres(w.owner, [COLLECTION_ENTRY_REPOINTER, boom]);
    await expect(
      failing.merge(w.reviewer, { fromId: from.id, intoId: into.id, wording: WORDING }),
    ).rejects.toThrow("boom");
    expect((await specimenRows([mine]))[0]?.species).toBe(from.id);
    const r = await w.admin.query("select 1 from catalog_merge where from_species_id = $1", [
      from.id,
    ]);
    expect(r.rowCount).toBe(0);
    expect(await w.ports.species.mergedEntry(w.stranger, from.id)).toBeNull();
    expect((await w.ports.species.find(w.stranger, from.id))?.id).toBe(from.id);
  });

  it("US-VAR-03 the approval of a species with linked approved cultivars is not taken back", async () => {
    const { parent } = await w.pair();
    expect(await w.ports.reviews.takeBack(w.operator, parent.caseId, "Quelle fehlt")).toEqual({
      linkedCultivars: 2,
    });
  });
});

/** Waits until a session of this database waits for a lock: the second merge has run into the first one. */
async function someoneWaits(): Promise<void> {
  for (let i = 0; i < 250; i++) {
    const r = await w.admin.query<{ n: number }>(
      `select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`,
    );
    if ((r.rows[0]?.n ?? 0) > 0) return;
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error("no session waits for a lock");
}

describe("US-VAR-03 merges of the same moment and what a merge leaves behind", () => {
  it("US-VAR-03 a proposal merged into the entry that an entry merge is closing is refused and keeps its plants", async () => {
    const { from, into } = await w.pair();
    const proposal = await proposeSpecies(
      w.ports,
      w.admin,
      w.keeperB,
      `Varrace ${w.run}${w.next()}`,
    );
    const mine = await w.plant(w.keeperB, proposal.speciesId, null);
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    let started = () => {};
    const locked = new Promise<void>((done) => (started = done));
    const entryMerge = withAccount(w.owner, w.reviewer, async (c) => {
      await c.query("select catalog_merge_entries($1, $2, 'x')", [from.id, into.id]);
      started();
      await held;
    });
    await locked;
    const proposalMerge = w.ports.reviews.merge(w.reviewer, proposal.caseId, from.id);
    await someoneWaits().finally(release);
    await entryMerge;

    expect(await proposalMerge).toBe("target_invalid");
    expect((await specimenRows([mine]))[0]?.species).toBe(proposal.speciesId);
  });

  it("US-VAR-03 both proposers can be erased after the remaining entry was taken back; a third keeper keeps theirs", async () => {
    const [first, second, third] = [await w.newKeeper(), await w.newKeeper(), await w.newKeeper()];
    const from = await w.keeperEntry(first);
    const into = await w.keeperEntry(second);
    await w.ports.profiles.update(third, into.id, { ownHints: "gilt" });
    await w.ports.profiles.update(third, from.id, { ownHints: "bleibt gespeichert" });
    expect(await merge(from, into)).toBe("merged");
    await dropCareProfile(w.admin, third, into.id);
    await w.ports.reviews.takeBack(w.operator, into.caseId, "Quelle fehlt");
    expect(await caseStatus(w.admin, into.caseId)).toBe("proposal");

    await eraseDueAccount(w.ports, w.admin, second, new Date());
    expect(await speciesCount(w.admin, into.id)).toBe(0);
    await eraseDueAccount(w.ports, w.admin, first, new Date());

    expect(await accountCount(w.admin, first)).toBe(0);
    expect(await speciesOfProfiles(third)).toEqual([[from.id, "bleibt gespeichert"]]);
    expect(await w.ports.species.mergedEntry(w.stranger, from.id)).toBeNull();
  });
});
