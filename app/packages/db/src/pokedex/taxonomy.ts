import type { Pool } from "pg";
import { beginPlain, inTransaction } from "../kernel/index.ts";
import {
  CARDS,
  PICTURES,
  creditOf,
  recordOf,
  type CardRow,
  type IucnCategory,
  type PictureCredit,
  type PictureRow,
  type TaxonCardRecord,
} from "./taxon-cards.ts";

// Same shapes as `TaxonomyBuild` in `core` (structurally equal; `db` does not import values from `core`).
interface Provenance {
  readonly source: string;
  readonly url: string;
  readonly retrievedAt: string;
}
export interface TaxonRecord {
  readonly latinName: string;
  readonly lineage: {
    readonly ottId: number;
    readonly acceptedName: string;
    readonly genus: string;
    readonly family: string | null;
    readonly order: string | null;
    readonly provenance: Provenance;
  };
  readonly text: {
    readonly language: "de" | "en";
    readonly text: string | null;
    readonly imageUrl: string | null;
    readonly pageUrl: string;
    readonly provenance: Provenance;
  } | null;
  readonly genusSpeciesCount: { readonly value: number; readonly provenance: Provenance } | null;
  readonly natureRarity: {
    readonly iucn: { readonly category: IucnCategory; readonly provenance: Provenance } | null;
    readonly occurrences: { readonly count: number; readonly provenance: Provenance } | null;
    readonly gbifKey: number | null;
  };
}
export interface TaxonomyRecord {
  readonly fingerprint: string;
  readonly builtAt: string;
  readonly taxa: readonly TaxonRecord[];
  readonly failures: readonly { readonly latinName: string; readonly reason: string }[];
}

const INSERT = `insert into taxon (latin_name, status, failure_code, accepted_name, genus, family, order_name, ott_id,
  summary, summary_language, image_url, page_url, genus_species_count, provenance, catalog_fingerprint, built_at,
  nature_iucn_category, nature_gbif_occurrences, nature_gbif_key)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`;

// Source, URL and retrieval time of every stored value group; a group without a value has no entry.
const provenanceOf = (t: TaxonRecord) => ({
  lineage: t.lineage.provenance,
  ...(t.text ? { text: t.text.provenance } : {}),
  ...(t.genusSpeciesCount ? { genus_count: t.genusSpeciesCount.provenance } : {}),
  ...(t.natureRarity.iucn ? { iucn: t.natureRarity.iucn.provenance } : {}),
  ...(t.natureRarity.occurrences ? { occurrences: t.natureRarity.occurrences.provenance } : {}),
});

const resolvedRow = (t: TaxonRecord, b: TaxonomyRecord) => [
  t.latinName,
  "resolved",
  null,
  t.lineage.acceptedName,
  t.lineage.genus,
  t.lineage.family,
  t.lineage.order,
  t.lineage.ottId,
  t.text?.text ?? null,
  t.text?.language ?? null,
  t.text?.imageUrl ?? null,
  t.text?.pageUrl ?? null,
  t.genusSpeciesCount?.value ?? null,
  JSON.stringify(provenanceOf(t)),
  b.fingerprint,
  b.builtAt,
  t.natureRarity.iucn?.category ?? null,
  t.natureRarity.occurrences?.count ?? null,
  t.natureRarity.gbifKey,
];

const failedRow = (f: TaxonomyRecord["failures"][number], b: TaxonomyRecord) => [
  f.latinName,
  "unresolved",
  f.reason,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  "{}",
  b.fingerprint,
  b.builtAt,
  null,
  null,
  null,
];

/** Adapter for the taxonomy tree. Writing needs the owner connection: the application role may only read `taxon`. */
export class TaxonomyPostgres {
  constructor(private readonly pool: Pool) {}

  async fingerprint(): Promise<string | null> {
    const r = await this.pool.query<{ f: string }>(
      "select catalog_fingerprint as f from taxon limit 1",
    );
    return r.rows[0]?.f ?? null;
  }

  /**
   * The version of the stored tree (FR-POK-13): the fingerprint of its build and the build time, and the state of the stored
   * pictures (their number and the newest retrieval, US-POK-03). `replace` is the only writer of `taxon` and stamps every row
   * alike, so one row tells the version; `null` before the first build. The picture backfill writes `taxon_image` while the
   * api runs, so its state is part of the key: without it the cards cache would keep serving the tree without the new
   * pictures until the next build. The cards cache keys on it. One statement, as before.
   */
  async version(): Promise<string | null> {
    const r = await this.pool.query<{ v: string }>(
      `select catalog_fingerprint || '@' || built_at::text || '#'
         || (select count(*) || '/' || coalesce(max(retrieved_at)::text, '') from taxon_image) as v
       from taxon limit 1`,
    );
    return r.rows[0]?.v ?? null;
  }

  /** The resolved tree for the collector cards: shared by all accounts, no user data (readable by the application role). */
  async tree(): Promise<readonly TaxonCardRecord[]> {
    const rows = (await this.pool.query<CardRow>(CARDS)).rows;
    return rows.map(recordOf);
  }

  /** The catalog pictures of the given Latin names (US-QS-32): shared by all accounts, no user data; a name with neither a resolved row nor a stored picture is missing. */
  async picturesOf(latinNames: readonly string[]): Promise<
    ReadonlyMap<
      string,
      {
        imageUrl: string | null;
        imageSourceUrl: string | null;
        imageCredit: PictureCredit | null;
      }
    >
  > {
    if (latinNames.length === 0) return new Map();
    const rows = (await this.pool.query<PictureRow>(PICTURES, [latinNames])).rows;
    return new Map(
      rows.map(
        (r) =>
          [
            r.latinName,
            { imageUrl: r.imageUrl, imageSourceUrl: r.imageSourceUrl, imageCredit: creditOf(r) },
          ] as const,
      ),
    );
  }

  /** Replaces the whole tree in one transaction: on any error nothing changes (US-POK-03). */
  async replace(build: TaxonomyRecord): Promise<void> {
    await inTransaction(this.pool, beginPlain, async (c) => {
      await c.query("delete from taxon");
      for (const t of build.taxa) await c.query(INSERT, resolvedRow(t, build));
      for (const f of build.failures) await c.query(INSERT, failedRow(f, build));
      await c.query("analyze taxon"); // NFR-12: planner statistics of the new tree
    });
  }
}
