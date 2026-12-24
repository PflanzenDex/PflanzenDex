// The catalog pictures of the match cards (US-QS-32, US-POK-03): a port that the app root wires (ADR 0012).

/**
 * Source, license and author of a catalog picture (US-POK-03, SG-PHOTO-03), the shape of `PictureCredit` in `pokedex`
 * (structurally equal: `swap` does not depend on `pokedex`, the app root wires the port, ADR 0012).
 */
export interface CatalogPictureCredit {
  /** The file page on Commons. */
  readonly fileUrl: string;
  /** The license id, for example "CC-BY-SA-4.0". */
  readonly license: string;
  /** `null` = unknown (P-08). */
  readonly author: string | null;
}

/** The catalog picture of one species (US-QS-32): a link to the picture and to its Wikipedia page; `null` = none known (P-08). Public catalog data, shared by all accounts. */
export interface CatalogPicture {
  readonly imageUrl: string | null;
  /** The Wikipedia page the picture comes from, for the credit (CC BY-SA, FR-POK-07). */
  readonly imageSourceUrl: string | null;
  /** Source, license and author of the picture (US-POK-03); `null` or absent = none known, the article link then credits it. */
  readonly imageCredit?: CatalogPictureCredit | null;
}

/** Port (ADR 0012): the catalog pictures of the given Latin names; a species without a row is missing from the map. The app root wires it. */
export interface CatalogPictures {
  of(latinNames: readonly string[]): Promise<ReadonlyMap<string, CatalogPicture>>;
}
