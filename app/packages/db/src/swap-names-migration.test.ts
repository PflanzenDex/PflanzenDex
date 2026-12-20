import { copyFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createFileDatabase,
  migrate,
  MIGRATIONS_DIRECTORY,
  openPool,
  withAccount,
} from "./kernel/index.ts";

// US-SOZ-04, US-SOZ-09, issue 2717, PF-023: `request_swap()` copied the stored name of a
// counter specimen (species name and marker) and the names of a private proposal into both rows of a swap. Migration 0002
// fixes the function and corrects the rows that exist; migration 0003 gives the keepers' own rows their own species
// back. A data step that the owner role cannot see matches no row under forced row security and succeeds silently (PF-023),
// so this file seeds a scratch database with legacy rows as they stood before 0002 (as superuser: the seed writes data, it
// does not test the row rules), migrates it first to 0002 and then to the end AS THE OWNER (the plain role of deploy), and
// reads both states as superuser.
const FIRST_FIX = "0002_"; // the first migration under test; everything before it is the state the legacy rows are written for
const OWN_NAMES = "0003_"; // the migration 0003: it gives the keepers' own rows their own species back
const UNKNOWN = "unbekannte Art"; // `unknown_species_name()`; core holds the same text as `UNKNOWN_SPECIES_NAME`

const uid = (n: number) => `a2717000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANNA, BEN, CLEO, DORA] = [uid(1), uid(2), uid(3), uid(4)];
const NAMES = {
  approvedGerman: { id: uid(11), latin: "Publicus germanicus", german: "Öffentliche Art" },
  approvedLatin: { id: uid(12), latin: "Publicus latinus", german: null },
  annaPrivate: { id: uid(13), latin: "Privatus annae", german: "Annas Geheimart" },
  benPrivate: { id: uid(14), latin: "Privatus benis", german: "Bens Geheimart" },
  benRejected: { id: uid(15), latin: "Rejectus benis", german: null },
} as const;
type Key = keyof typeof NAMES;
const CASES: Record<Key, { status: string; creator: string }> = {
  approvedGerman: { status: "reviewed", creator: ANNA },
  approvedLatin: { status: "curated", creator: ANNA },
  annaPrivate: { status: "proposal", creator: ANNA },
  benPrivate: { status: "proposal", creator: BEN },
  benRejected: { status: "rejected", creator: BEN },
};
// The stored name of a specimen as the keeper has it: the species name and the marker (DM-BES-03).
const stored = (key: Key, marker: string) => `${NAMES[key].german ?? NAMES[key].latin} – ${marker}`;

/** One swap of the seed: the legacy rows hold what `request_swap()` copied before 0002. */
interface Legacy {
  /** The giver, Anna unless named. */
  readonly giver?: string;
  /** The recipient; `null`: the recipient's row is gone. */
  readonly recipient: string | null;
  /** The offered specimen and its offer; `null`: both are gone. */
  readonly offered: { readonly specimen: string; readonly offer: string } | null;
  /** The species the rows copied the names of. */
  readonly species: Key;
  /** The counter-offer as the rows stored it; `specimen: null`: the counter specimen is gone. */
  readonly counter: {
    readonly specimen: string | null;
    readonly species: Key;
    readonly marker: string;
  } | null;
  readonly mode?: "swap" | "give_away";
  readonly proposal?: boolean;
}
const defineSwaps = <K extends string>(all: Record<K, Legacy & { swap: string }>) => all;
const SWAPS = defineSwaps({
  // An approved offer and a counter-offer of a private proposal: the species names stay, the counter name becomes unknown.
  approvedOfferPrivateCounter: {
    swap: uid(101),
    recipient: BEN,
    offered: { specimen: uid(301), offer: uid(201) },
    species: "approvedGerman",
    counter: { specimen: uid(401), species: "benPrivate", marker: "Blau" },
  },
  // A private offer and a counter-offer of an approved species: the species names go, the counter shows the species name.
  privateOfferApprovedCounter: {
    swap: uid(102),
    recipient: BEN,
    offered: { specimen: uid(302), offer: uid(202) },
    species: "annaPrivate",
    counter: { specimen: uid(402), species: "approvedLatin", marker: "Rot" },
  },
  // The offered specimen and the counter specimen are gone: nothing proves an approval, so privacy first.
  specimensGone: {
    swap: uid(103),
    recipient: BEN,
    offered: null,
    species: "annaPrivate",
    counter: { specimen: null, species: "benPrivate", marker: "Gelb" },
  },
  // The giver proposed something else: the counter-offer is cleared (null) and stays so.
  proposed: {
    swap: uid(104),
    recipient: CLEO,
    offered: { specimen: uid(304), offer: uid(204) },
    species: "approvedLatin",
    counter: null,
    proposal: true,
  },
  // A gift without any counter-offer.
  giveAway: {
    swap: uid(105),
    recipient: CLEO,
    offered: { specimen: uid(305), offer: uid(205) },
    species: "approvedGerman",
    counter: null,
    mode: "give_away",
  },
  // The recipient's row is gone: the giver's row cannot resolve the counter specimen.
  recipientGone: {
    swap: uid(106),
    recipient: null,
    offered: { specimen: uid(306), offer: uid(206) },
    species: "approvedLatin",
    counter: { specimen: null, species: "benPrivate", marker: "Grün" },
  },
  // A counter-offer of a rejected species.
  rejectedCounter: {
    swap: uid(107),
    recipient: BEN,
    offered: { specimen: uid(307), offer: uid(207) },
    species: "approvedGerman",
    counter: { specimen: uid(407), species: "benRejected", marker: "Weiß" },
  },
  // A counter-offer of an approved species with a German name.
  approvedCounter: {
    swap: uid(108),
    recipient: BEN,
    offered: { specimen: uid(308), offer: uid(208) },
    species: "approvedLatin",
    counter: { specimen: uid(408), species: "approvedGerman", marker: "Lila" },
  },
  // Dora's gift to Cleo has nothing to correct and stays as it is.
  untouched: {
    swap: uid(109),
    giver: DORA,
    recipient: CLEO,
    offered: { specimen: uid(309), offer: uid(209) },
    species: "approvedGerman",
    counter: null,
    mode: "give_away",
  },
});
type Name = keyof typeof SWAPS;
const ALL: readonly (Legacy & { swap: string })[] = Object.values(SWAPS);
const giverOf = (s: Legacy) => s.giver ?? ANNA;
const storedCounter = (s: Legacy) =>
  s.counter ? stored(s.counter.species, s.counter.marker) : null;

interface Row {
  account_id: string;
  swap_id: string;
  role: string;
  species_latin: string | null;
  species_german: string | null;
  counter_name: string | null;
  [column: string]: unknown;
}
let file: Awaited<ReturnType<typeof createFileDatabase>> | undefined;
let owner: Pool; // the migration runner: the owner role of the scratch database, as in deploy
let fixture: Pool; // superuser of the scratch database: seeds it and reads what the owner's row rules hide
let applied: string[] = [];
let before: Row[] = [];
let afterFirst: Row[] = []; // the rows after 0002 alone
const madeDirs: string[] = [];

/** The legacy rows, as `request_swap()` wrote them before 0002 (triggers off: plain legacy data). */
async function seedLegacyRows(db: Pool): Promise<void> {
  const c = await db.connect();
  try {
    await c.query("begin");
    await c.query("set local session_replication_role = replica");
    for (const id of [ANNA, BEN, CLEO, DORA])
      await c.query("insert into account (id) values ($1)", [id]);
    for (const key of Object.keys(NAMES) as Key[]) {
      const { status, creator } = CASES[key];
      const species = NAMES[key];
      await c.query(
        "insert into review_case (account_id, object_kind, object_id, status, reason) values ($1, 'species', $2, $3, $4)",
        [creator, species.id, status, status === "rejected" ? "Fixture" : null],
      );
      await c.query(
        `insert into species (id, genus, latin_name, german_name, difficulty, standard_level, light_demand_lux,
           growth_measure, etiolation_signs, success_criteria, created_by, review_status, review_account)
         values ($1, 'Legacy', $2, $3, 1, 2, 100, 'height', 'v', 'e', 'user', $4, $5)`,
        [species.id, species.latin, species.german, status, creator],
      );
    }
    const specimen = (id: string, account: string, species: Key, marker: string) =>
      c.query(
        `insert into specimen (id, account_id, species_id, name, marker, status, caught_at)
         values ($1, $2, $3, $4, $5, 'plant', '2026-01-10')`,
        [id, account, NAMES[species].id, stored(species, marker), marker],
      );
    for (const [i, s] of ALL.entries()) {
      if (s.offered) {
        await specimen(s.offered.specimen, giverOf(s), s.species, `Ast${i}`);
        await c.query(
          "insert into offer (id, account_id, specimen_id, type, mode) values ($1, $2, $3, 'cutting', $4)",
          [s.offered.offer, giverOf(s), s.offered.specimen, s.mode ?? "swap"],
        );
      }
      if (s.counter?.specimen && s.recipient)
        await specimen(s.counter.specimen, s.recipient, s.counter.species, s.counter.marker);
    }
    const row = (s: Legacy & { swap: string }, account: string, role: "giver" | "recipient") =>
      c.query(
        `insert into swap (account_id, swap_id, role, other_id, other_name, offer_id, species_latin, species_german, type,
           mode, counter_specimen_id, counter_name, counter_text, proposal)
         values ($1, $2, $3, $4, 'Name', $5, $6, $7, 'cutting', $8, $9, $10, $11, $12)`,
        [
          account,
          s.swap,
          role,
          role === "giver" ? s.recipient : giverOf(s),
          s.offered?.offer ?? uid(999),
          NAMES[s.species].latin,
          NAMES[s.species].german,
          s.mode ?? "swap",
          role === "recipient" ? (s.counter?.specimen ?? null) : null,
          storedCounter(s),
          s.proposal ? "Lieber eine Aloe" : null,
          s.proposal ?? false,
        ],
      );
    for (const s of ALL) {
      await row(s, giverOf(s), "giver");
      if (s.recipient) await row(s, s.recipient, "recipient");
    }
    await c.query("commit");
  } catch (error) {
    await c.query("rollback");
    throw error;
  } finally {
    c.release();
  }
}

// `visible_from` comes with migration 0019 and `visible_notice` with migration 0021 (US-SOZ-12), and
// `counter_changed_at` and `counter_notice` with migration 0025 (US-SOZ-10, issue 2999). All of them come after the two
// migrations under test, so none is compared here.
const readRows = async (db: Pool): Promise<Row[]> =>
  (await db.query<Row>("select * from swap order by swap_id, role")).rows.map((r) => {
    const later = r as Record<string, unknown>;
    delete later.visible_from;
    delete later.visible_notice;
    delete later.counter_changed_at;
    delete later.counter_notice;
    return r;
  });
/** The rows of one swap by role (absent where the row is gone). */
const swapRows = (rows: Row[], name: Name) =>
  Object.fromEntries(
    rows.filter((r) => r.swap_id === SWAPS[name].swap).map((r) => [r.role, r]),
  ) as Partial<Record<"giver" | "recipient", Row>>;
const withoutNames = (r: Row) => ({ ...r, species_latin: 0, species_german: 0, counter_name: 0 });

beforeAll(async () => {
  file = await createFileDatabase("swapnames");
  owner = openPool(file.ownerUrl);
  owner.on("error", () => undefined);
  fixture = openPool(file.fixtureUrl);
  const directory = mkdtempSync(join(tmpdir(), "swap-names-"));
  madeDirs.push(directory);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((name) => name < FIRST_FIX))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(directory, f));
  await migrate(owner, { directory });
  await seedLegacyRows(fixture);
  before = await readRows(fixture);
  const upToFirst = mkdtempSync(join(tmpdir(), "swap-names-first-"));
  madeDirs.push(upToFirst);
  for (const f of readdirSync(MIGRATIONS_DIRECTORY).filter((name) => name < OWN_NAMES))
    copyFileSync(join(MIGRATIONS_DIRECTORY, f), join(upToFirst, f));
  applied = await migrate(owner, { directory: upToFirst });
  afterFirst = await readRows(fixture);
  applied = [...applied, ...(await migrate(owner))];
}, 120_000);
afterAll(async () => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
  await owner?.end();
  await fixture?.end();
  await file?.drop();
});

describe("US-SOZ-04 US-SOZ-09 migrations 0002 and 0003 correct the swap rows that leaked names (issue 2717)", () => {
  it("US-SOZ-04 SN-4 the seed holds the leaks the migration must correct, and the owner role sees none of the rows (PF-023)", async () => {
    const rows = swapRows(before, "privateOfferApprovedCounter");
    expect(rows.giver?.species_latin).toBe(NAMES.annaPrivate.latin);
    expect(rows.recipient?.counter_name).toBe(stored("approvedLatin", "Rot"));
    expect(swapRows(before, "approvedOfferPrivateCounter").giver?.counter_name).toBe(
      stored("benPrivate", "Blau"),
    );
    expect(before).toHaveLength(ALL.length * 2 - 1);
    const ownerSees = await owner.query("select count(*)::int as n from swap");
    expect(ownerSees.rows[0].n).toBe(0);
    expect(applied.map((f) => f.slice(0, 5)).filter((p) => p <= OWN_NAMES)).toEqual([
      FIRST_FIX,
      OWN_NAMES,
    ]);
  });

  it("US-SOZ-04 SN-4 migration 0002 alone took the names from the giver's own row of a private proposal; 0003 gives them back", () => {
    const first = swapRows(afterFirst, "privateOfferApprovedCounter");
    expect(first.giver).toMatchObject({ species_latin: null, species_german: null });
    expect(first.recipient).toMatchObject({ species_latin: null, species_german: null });
    // The counter name of the requester's own row was the shared one, "unbekannte Art" for a private species.
    expect(swapRows(afterFirst, "approvedOfferPrivateCounter").recipient?.counter_name).toBe(
      UNKNOWN,
    );
  });

  it("US-SOZ-04 SN-4 the recipient's row loses the names of a private proposal; the giver's own row keeps them; an approved species keeps them on both", async () => {
    const after = await readRows(fixture);
    const privateOffer = swapRows(after, "privateOfferApprovedCounter");
    expect(privateOffer.recipient).toMatchObject({ species_latin: null, species_german: null });
    expect(privateOffer.giver).toMatchObject({
      species_latin: NAMES.annaPrivate.latin,
      species_german: NAMES.annaPrivate.german,
    });
    for (const role of ["giver", "recipient"] as const) {
      expect(swapRows(after, "approvedOfferPrivateCounter")[role]).toMatchObject({
        species_latin: NAMES.approvedGerman.latin,
        species_german: NAMES.approvedGerman.german,
      });
      expect(swapRows(after, "giveAway")[role]).toMatchObject({
        species_latin: NAMES.approvedGerman.latin,
      });
    }
  });

  it("US-SOZ-04 SN-4 a counter-offer shows the giver the approved species name or the fixed text, the requester the name of its own species, never the stored name or the marker", async () => {
    const after = await readRows(fixture);
    // [swap, the giver's row, the recipient's own row]
    const counters: [Name, string, string][] = [
      ["approvedOfferPrivateCounter", UNKNOWN, NAMES.benPrivate.german],
      ["privateOfferApprovedCounter", NAMES.approvedLatin.latin, NAMES.approvedLatin.latin],
      ["rejectedCounter", UNKNOWN, NAMES.benRejected.latin],
      ["approvedCounter", NAMES.approvedGerman.german, NAMES.approvedGerman.german],
    ];
    for (const [name, giver, recipient] of counters) {
      expect(swapRows(after, name).giver?.counter_name, `${name} giver`).toBe(giver);
      expect(swapRows(after, name).recipient?.counter_name, `${name} recipient`).toBe(recipient);
    }
    for (const marker of ["Blau", "Rot", "Gelb", "Grün", "Weiß", "Lila"])
      expect(JSON.stringify(after)).not.toContain(`– ${marker}`);
    // The giver's rows hold nothing of the requester's private species.
    for (const name of ["approvedOfferPrivateCounter", "rejectedCounter"] as const)
      for (const secret of [NAMES.benPrivate, NAMES.benRejected])
        expect(JSON.stringify(swapRows(after, name).giver)).not.toContain(secret.latin);
  });

  it("US-SOZ-04 SN-4 rows that cannot be resolved are corrected on the safe side: no names, and the fixed text for a counter-offer", async () => {
    const after = await readRows(fixture);
    expect(swapRows(after, "specimensGone").recipient).toMatchObject({
      species_latin: null,
      species_german: null,
      counter_name: UNKNOWN,
    });
    // 0002 removed the names of this giver's row, and its offer and specimen are gone: 0003 has nothing to restore them from.
    expect(swapRows(after, "specimensGone").giver).toMatchObject({
      species_latin: null,
      species_german: null,
      counter_name: UNKNOWN,
    });
    expect(swapRows(after, "recipientGone")).toEqual({
      giver: expect.objectContaining({
        counter_name: UNKNOWN,
        species_latin: NAMES.approvedLatin.latin,
      }),
    });
  });

  it("US-SOZ-04 SN-4 a counter-offer that the giver cleared stays empty; a gift has none; Dora's gift is unchanged", async () => {
    const after = await readRows(fixture);
    for (const role of ["giver", "recipient"] as const) {
      expect(swapRows(after, "proposed")[role]).toMatchObject({
        counter_name: null,
        counter_text: "Lieber eine Aloe",
        proposal: true,
      });
      expect(swapRows(after, "giveAway")[role]?.counter_name).toBeNull();
    }
    expect(swapRows(after, "untouched")).toEqual(swapRows(before, "untouched"));
  });

  it("US-SOZ-04 SN-4 nothing else changes: no row is lost, no other column or timestamp moves", async () => {
    const after = await readRows(fixture);
    expect(after.map(withoutNames)).toEqual(before.map(withoutNames));
  });

  it("US-SOZ-04 SN-4 a second run changes nothing, and each keeper still reads only the own rows (P-04)", async () => {
    expect(await migrate(owner)).toEqual([]);
    const seen = async (account: string) =>
      (await withAccount(owner, account, (c) => c.query("select swap_id from swap"))).rows.length;
    expect(await seen(ANNA)).toBe(8);
    expect(await seen(BEN)).toBe(5);
    expect(await seen(CLEO)).toBe(3);
    expect(await seen(DORA)).toBe(1);
  });
});
