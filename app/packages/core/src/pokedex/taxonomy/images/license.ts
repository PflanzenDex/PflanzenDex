import type { ImageLicense } from "../types";

// The license names of Wikimedia Commons (`LicenseShortName`) that the catalog may show, each as the id of the table. The
// match is exact after trimming, lower case and one space between words: "CC BY-SA 3.0 de", "CC BY 2.0", "GFDL", "PD-old"
// and a missing name are no match, so the picture is not stored and its license stays unknown (P-08). Public domain is left
// out until the allow list names it.
const BY_NAME: ReadonlyMap<string, ImageLicense> = new Map([
  ["cc0", "CC0-1.0"],
  ["cc0 1.0", "CC0-1.0"],
  ["cc by 4.0", "CC-BY-4.0"],
  ["cc by-sa 4.0", "CC-BY-SA-4.0"],
  ["cc by-sa 3.0", "CC-BY-SA-3.0"],
]);

/** The license id of a Commons license name, `null` when the catalog may not show a picture under it. */
export function imageLicenseOf(shortName: string): ImageLicense | null {
  return BY_NAME.get(shortName.trim().toLowerCase().replace(/\s+/g, " ")) ?? null;
}

/** Longest author the table keeps and a card shows; a longer one is not cut (a cut name is wrong), the file page names it. */
export const AUTHOR_MAX = 100;

/** The author for the credit: plain text of at most `AUTHOR_MAX` characters, else `null` (unknown stays unknown, P-08). */
export function creditAuthor(author: string): string | null {
  return author !== "" && author.length <= AUTHOR_MAX ? author : null;
}
