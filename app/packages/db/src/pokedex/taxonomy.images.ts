import type { Pool } from "pg";
import type { ImageLicense } from "./taxon-cards.ts";

// Same shape as `TaxonImage` in `core` (structurally equal; `db` does not import values from `core`).
export interface TaxonImageRecord {
  readonly latinName: string;
  readonly imageUrl: string;
  readonly fileUrl: string;
  readonly license: ImageLicense;
  readonly author: string | null;
  readonly retrievedAt: string;
}

/** A catalog name without a stored picture and the name to look it up by (the accepted name of the tree, else the same). */
export interface MissingImage {
  readonly latinName: string;
  readonly lookupName: string;
}

/**
 * The stored catalog pictures with source and license (US-POK-03, FR-POK-07). Written by the backfill with the owner pool;
 * the application role only reads them (through the card read of `TaxonomyPostgres`). The shared table has no account id
 * (P-05). The taxonomy build never touches it, so a picture survives a rebuilt tree.
 */
export class TaxonImagesPostgres {
  constructor(private readonly pool: Pool) {}

  /**
   * Of the given catalog names those without a stored picture, in the order given. The lookup name is the accepted name of
   * a resolved tree row (Sansevieria is Dracaena now), else the catalog name itself.
   */
  async missing(latinNames: readonly string[]): Promise<readonly MissingImage[]> {
    if (latinNames.length === 0) return [];
    const r = await this.pool.query<MissingImage>(
      `select n.name as "latinName", coalesce(t.accepted_name, n.name) as "lookupName"
         from unnest($1::text[]) with ordinality as n (name, position)
         left join taxon t on t.latin_name = n.name and t.status = 'resolved'
        where not exists (select from taxon_image i where i.latin_name = n.name)
        order by n.position`,
      [latinNames],
    );
    return r.rows;
  }

  /** Stores the picture of one species; a species that has one already keeps it (a rerun only fills gaps). */
  async save(image: TaxonImageRecord): Promise<void> {
    await this.pool.query(
      `insert into taxon_image (latin_name, image_url, file_page_url, license, author, retrieved_at)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (latin_name) do nothing`,
      [
        image.latinName,
        image.imageUrl,
        image.fileUrl,
        image.license,
        image.author,
        image.retrievedAt,
      ],
    );
  }
}
