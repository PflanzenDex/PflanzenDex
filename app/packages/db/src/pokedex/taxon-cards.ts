// The read model of the collector cards (US-POK-01, FR-POK-13): the resolved rows of the taxonomy tree in the shape the
// core reads, and the rule that drops a rarity value without its source (P-08). `TaxonomyPostgres.tree` runs `CARDS`.
// Shared by all accounts: no user data.
export type IucnCategory = "LC" | "NT" | "VU" | "EN" | "CR" | "EW" | "EX" | "DD";

/** A free license of a stored catalog picture; the same forms as `ImageLicense` in `core` and the check of `taxon_image`. */
export type ImageLicense = "PD" | "CC0-1.0" | `CC-BY-${string}`;

/** The credit of a stored catalog picture (SG-PHOTO-03): its Commons file page, license and author; `author` null = unknown. */
export interface PictureCredit {
  readonly fileUrl: string;
  readonly license: ImageLicense;
  readonly author: string | null;
}

/** One resolved species of the tree for the collector cards (US-POK-01); same shape as `TaxonCardRow` in `core`. */
export interface TaxonCardRecord {
  readonly latinName: string;
  readonly genus: string;
  readonly family: string | null;
  readonly order: string | null;
  readonly summary: string | null;
  readonly summaryLanguage: "de" | "en" | null;
  readonly imageUrl: string | null;
  /** Credit of the picture; `null` = a picture without a known license (the link to the article is its only credit) or none. */
  readonly imageCredit: PictureCredit | null;
  readonly pageUrl: string | null;
  readonly genusSpeciesCount: number | null;
  readonly natureRarity: {
    readonly iucn: {
      readonly category: IucnCategory;
      readonly url: string;
      readonly retrievedAt: string;
    } | null;
    readonly occurrences: {
      readonly count: number;
      readonly url: string;
      readonly retrievedAt: string;
    } | null;
    /** GBIF species key of the exact match (US-POK-13); `null` = no key (no exact match, or a row of an older build). */
    readonly gbifKey: number | null;
  };
}

// The columns of the stored picture (`taxon_image`, US-POK-03): it is preferred over `taxon.image_url`, which has no
// license; a species without a stored picture keeps the picture of the build and no credit but the article link. The
// join is on the primary key of `taxon_image` and adds no statement (one read per request).
const PICTURE = `coalesce(i.image_url, t.image_url) as "imageUrl", i.file_page_url as "creditFileUrl",
    i.license as "creditLicense", i.author as "creditAuthor"`;

// Resolved species only; the catalog facts (German name, difficulty, light zone) come through the catalog port.
export const CARDS = `select t.latin_name as "latinName", t.genus, t.family, t.order_name as "order", t.summary,
    t.summary_language as "summaryLanguage",
    ${PICTURE}, t.page_url as "pageUrl", t.genus_species_count as "genusSpeciesCount",
    t.nature_iucn_category as "iucnCategory", t.provenance->'iucn' as "iucnSource",
    t.nature_gbif_occurrences as "gbifOccurrences", t.provenance->'occurrences' as "occurrencesSource",
    t.nature_gbif_key as "gbifKey"
  from taxon t left join taxon_image i on i.latin_name = t.latin_name where t.status = 'resolved'`;

// The catalog picture, its Wikipedia page and its credit of the given Latin names (US-QS-32, the match card; US-POK-03,
// the species profile). It starts from the names, because the backfill also stores pictures of catalog species that the
// tree did not resolve; only a resolved species has an article. Shared by all accounts: no user data. `picturesOf` in
// `TaxonomyPostgres` runs it.
export const PICTURES = `select n.name as "latinName", ${PICTURE}, t.page_url as "imageSourceUrl"
  from unnest($1::text[]) as n (name)
  left join taxon t on t.latin_name = n.name and t.status = 'resolved'
  left join taxon_image i on i.latin_name = n.name
  where t.latin_name is not null or i.latin_name is not null`;

interface CreditColumns {
  readonly creditFileUrl: string | null;
  readonly creditLicense: ImageLicense | null;
  readonly creditAuthor: string | null;
}

export interface PictureRow extends CreditColumns {
  readonly latinName: string;
  readonly imageUrl: string | null;
  readonly imageSourceUrl: string | null;
}

/** The credit of a row; a stored picture always has file page and license (the table says so), so no part is guessed. */
export function creditOf(r: CreditColumns): PictureCredit | null {
  return r.creditFileUrl !== null && r.creditLicense !== null
    ? { fileUrl: r.creditFileUrl, license: r.creditLicense, author: r.creditAuthor }
    : null;
}

export interface CardRow
  extends Omit<TaxonCardRecord, "natureRarity" | "imageCredit">, CreditColumns {
  readonly iucnCategory: IucnCategory | null;
  readonly iucnSource: { url: string; retrievedAt: string } | null;
  readonly gbifOccurrences: string | null;
  readonly occurrencesSource: { url: string; retrievedAt: string } | null;
  /** `bigint`: node-postgres returns it as a string. */
  readonly gbifKey: string | null;
}

// A value without its source is dropped: every shown value names its source (P-08).
export function natureRarityOf(r: CardRow): TaxonCardRecord["natureRarity"] {
  return {
    iucn:
      r.iucnCategory !== null && r.iucnSource
        ? { category: r.iucnCategory, url: r.iucnSource.url, retrievedAt: r.iucnSource.retrievedAt }
        : null,
    occurrences:
      r.gbifOccurrences !== null && r.occurrencesSource
        ? {
            count: Number(r.gbifOccurrences),
            url: r.occurrencesSource.url,
            retrievedAt: r.occurrencesSource.retrievedAt,
          }
        : null,
    gbifKey: r.gbifKey === null ? null : Number(r.gbifKey),
  };
}

/** The card record of a row of `CARDS`: the credit columns become one value, the rarity columns another. */
export function recordOf(row: CardRow): TaxonCardRecord {
  return {
    latinName: row.latinName,
    genus: row.genus,
    family: row.family,
    order: row.order,
    summary: row.summary,
    summaryLanguage: row.summaryLanguage,
    imageUrl: row.imageUrl,
    imageCredit: creditOf(row),
    pageUrl: row.pageUrl,
    genusSpeciesCount: row.genusSpeciesCount,
    natureRarity: natureRarityOf(row),
  };
}
