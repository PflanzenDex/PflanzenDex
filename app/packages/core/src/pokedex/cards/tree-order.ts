import type { TaxonCardRow } from "./collector-cards";

const compare = (a: string | null, b: string | null) => {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b, "de");
};

/** The order of the collector cards (FR-POK-06): order, family, genus, species; unknown ones last. */
export const byTree = (a: TaxonCardRow, b: TaxonCardRow) =>
  compare(a.order, b.order) ||
  compare(a.family, b.family) ||
  compare(a.genus, b.genus) ||
  compare(a.latinName, b.latinName);
