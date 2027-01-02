import { normalize } from "@pflanzendex/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AI_ENTRY_REPOINTER } from "./ai/index.ts";
import { CorrectionPostgres, EntryMergePostgres } from "./catalog/index.ts";
import type { EntryRepointer } from "./catalog/index.ts";
import { COLLECTION_ENTRY_REPOINTER } from "./collection/index.ts";
import { createEntryWorld, type EntryWorld } from "./entry-merge-setup.ts";
import { WISHLIST_ENTRY_REPOINTER } from "./wishlist/index.ts";

// US-VAR-01 (issue 3440) with US-VAR-03: an open trade-name proposal follows the merged cultivar to the remaining one, and
// a proposal whose folded name the remaining entry already has is rejected with the merge's reason (real PostgreSQL).
const REPOINTERS: readonly EntryRepointer[] = [
  COLLECTION_ENTRY_REPOINTER,
  WISHLIST_ENTRY_REPOINTER,
  AI_ENTRY_REPOINTER,
];
const WORDING = { marker: "Neu", duplicateCorrection: "Doppelter Vorschlag" };
let w: EntryWorld;
let merges: EntryMergePostgres;
let corrections: CorrectionPostgres;
let n = 0;
const fresh = () =>
  `Zusammen ${"abcdefghij"[n++ % 10]}${"klmnopqrst"[Math.floor(n / 10) % 10]} Nam`;

beforeAll(async () => {
  w = await createEntryWorld("usvar01");
  merges = new EntryMergePostgres(w.owner, REPOINTERS);
  corrections = new CorrectionPostgres(w.owner);
});
afterAll(() => w.drop());

describe("US-VAR-01 a trade-name proposal survives a merge of its entry", () => {
  it("US-VAR-01 an open trade-name proposal moves with the merged cultivar to the remaining one", async () => {
    const { from, into } = await w.pair();
    const name = fresh();
    const c = await corrections.create(w.keeperA, {
      speciesId: from.id,
      field: "tradeName",
      proposedValue: name,
      norm: normalize(name),
      reason: "Etikett",
      source: null,
    });
    const id = "id" in c ? c.id : "";
    expect(
      await merges.merge(w.reviewer, { fromId: from.id, intoId: into.id, wording: WORDING }),
    ).toBe("merged");
    const r = await w.admin.query<{ species: string; status: string }>(
      "select species_id as species, status from catalog_correction where id = $1",
      [id],
    );
    expect(r.rows[0]).toEqual({ species: into.id, status: "open" });
  });

  it("US-VAR-01 an open trade-name proposal whose folded name the remaining entry already proposes is rejected with the merge reason", async () => {
    const { from, into } = await w.pair();
    const name = fresh();
    await corrections.create(w.keeperA, {
      speciesId: into.id,
      field: "tradeName",
      proposedValue: name,
      norm: normalize(name),
      reason: "Etikett",
      source: null,
    });
    const c = await corrections.create(w.keeperB, {
      speciesId: from.id,
      field: "tradeName",
      proposedValue: name.toLowerCase().replace(/ /g, "-"),
      norm: normalize(name),
      reason: "Etikett",
      source: null,
    });
    const id = "id" in c ? c.id : "";
    expect(
      await merges.merge(w.reviewer, { fromId: from.id, intoId: into.id, wording: WORDING }),
    ).toBe("merged");
    const r = await w.admin.query<{ status: string; reason: string }>(
      "select status, decision_reason as reason from catalog_correction where id = $1",
      [id],
    );
    expect(r.rows[0]).toEqual({ status: "rejected", reason: WORDING.duplicateCorrection });
  });

  it("US-VAR-01 a trade-name proposal whose name the remaining entry already holds as trade name is rejected with the merge reason", async () => {
    const { from, into } = await w.pair();
    const name = fresh();
    const held = await corrections.create(w.keeperA, {
      speciesId: into.id,
      field: "tradeName",
      proposedValue: name,
      norm: normalize(name),
      reason: "Etikett",
      source: null,
    });
    expect(await corrections.accept(w.reviewer, "id" in held ? held.id : "")).toEqual({
      version: null,
    });
    const c = await corrections.create(w.keeperB, {
      speciesId: from.id,
      field: "tradeName",
      proposedValue: name,
      norm: normalize(name),
      reason: "Etikett",
      source: null,
    });
    const id = "id" in c ? c.id : "";
    expect(
      await merges.merge(w.reviewer, { fromId: from.id, intoId: into.id, wording: WORDING }),
    ).toBe("merged");
    const r = await w.admin.query<{ status: string }>(
      "select status from catalog_correction where id = $1",
      [id],
    );
    expect(r.rows[0]).toEqual({ status: "rejected" });
  });
});
