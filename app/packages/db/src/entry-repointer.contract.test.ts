import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AI_ENTRY_REPOINTER } from "./ai/index.ts";
import type { EntryRepointer } from "./catalog/index.ts";
import { COLLECTION_ENTRY_REPOINTER } from "./collection/index.ts";
import { createEntryWorld, type EntryPairFixture, type EntryWorld } from "./entry-merge-setup.ts";
import { withAccount } from "./kernel/index.ts";
import { WISHLIST_ENTRY_REPOINTER } from "./wishlist/index.ts";

// Contract of the port `EntryRepointer` (ADR 0003, US-VAR-03): every implementation, run in the transaction of the merge
// after the catalog merged the pair, counts what would move without moving it, moves every keeper's references, leaves
// everything as it was when the transaction rolls back, and refuses everyone but a reviewer. Real PostgreSQL.
let w: EntryWorld;

beforeAll(async () => {
  w = await createEntryWorld("usvar03port");
});
afterAll(() => w.drop());

interface Kind {
  readonly repointer: EntryRepointer;
  /** A reference of two keepers to the entry that goes. */
  readonly create: (pair: EntryPairFixture) => Promise<void>;
  /** The references that still name the entry that goes, over every keeper. */
  readonly left: (pair: EntryPairFixture) => Promise<number>;
  /** What `count` answers for those references before the merge. */
  readonly counted: object;
}

async function scalar(sql: string, values: readonly unknown[]): Promise<number> {
  const r = await w.admin.query<{ n: number }>(sql, [...values]);
  return r.rows[0]?.n ?? -1;
}

const kinds: readonly Kind[] = [
  {
    repointer: COLLECTION_ENTRY_REPOINTER,
    create: async ({ from }) => {
      await w.plant(w.keeperA, from.id, null);
      await w.plant(w.keeperB, from.id, "2");
    },
    left: ({ from }) =>
      scalar("select count(*)::int as n from specimen where species_id = $1", [from.id]),
    counted: { specimens: 2, careProfiles: 0 },
  },
  {
    repointer: WISHLIST_ENTRY_REPOINTER,
    create: async ({ from }) => {
      await w.wish(w.keeperA, from.latin);
      await w.wish(w.keeperB, from.latin);
    },
    left: ({ from }) => scalar("select count(*)::int as n from wish where name = $1", [from.latin]),
    counted: { wishes: 2 },
  },
  {
    repointer: AI_ENTRY_REPOINTER,
    create: async ({ from }) => {
      await w.draft(w.keeperA, "specimen", { speciesId: from.id });
      await w.draft(w.keeperB, "specimen", { speciesId: from.id });
    },
    left: ({ from }) =>
      scalar("select count(*)::int as n from ai_draft where strpos(content::text, $1) > 0", [
        from.id,
      ]),
    counted: {},
  },
];

const ids = (pair: EntryPairFixture) => ({
  fromSpeciesId: pair.from.id,
  intoSpeciesId: pair.into.id,
});
const WORDING = { marker: "Neu", duplicateCorrection: "Doppelt" };

/** The merge of the pair as the adapter runs it: the catalog part, then the module part, on one connection. */
function mergeThen(pair: EntryPairFixture, repointer: EntryRepointer, after: () => void) {
  return withAccount(w.owner, w.reviewer, async (c) => {
    await c.query("select catalog_merge_entries($1, $2, $3)", [
      pair.from.id,
      pair.into.id,
      WORDING.duplicateCorrection,
    ]);
    await repointer.repoint(c, ids(pair), WORDING);
    after();
  });
}

describe.each(kinds)("US-VAR-03 EntryRepointer $repointer.kind", (kind) => {
  it("US-VAR-03 counts what would move and moves nothing", async () => {
    const pair = await w.pair();
    await kind.create(pair);
    const counted = await withAccount(w.owner, w.reviewer, (c) =>
      kind.repointer.count(c, ids(pair)),
    );
    expect(counted).toEqual(kind.counted);
    expect(await kind.left(pair)).toBe(2);
  });

  it("US-VAR-03 a rollback of the merge leaves every reference as it was", async () => {
    const pair = await w.pair();
    await kind.create(pair);
    await expect(
      mergeThen(pair, kind.repointer, () => {
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await kind.left(pair)).toBe(2);
  });

  it("US-VAR-03 moves the references of every keeper", async () => {
    const pair = await w.pair();
    await kind.create(pair);
    await mergeThen(pair, kind.repointer, () => undefined);
    expect(await kind.left(pair)).toBe(0);
  });

  it("US-VAR-03 refuses a keeper who is no reviewer", async () => {
    const pair = await w.pair();
    await kind.create(pair);
    await expect(
      withAccount(w.owner, w.keeperA, (c) => kind.repointer.repoint(c, ids(pair), WORDING)),
    ).rejects.toMatchObject({ code: "42501" });
    expect(await kind.left(pair)).toBe(2);
  });
});
