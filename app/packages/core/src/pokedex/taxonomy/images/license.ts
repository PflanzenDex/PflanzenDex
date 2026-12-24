import { isFreeLicense } from "../../../kernel";
import type { ImageLicense } from "../types";

// The license ids of the table `taxon_image` from the names Commons writes (`LicenseShortName`). Which licenses are free
// is the rule of the wish image too (`isFreeLicense`, US-WUN-04): public domain, CC0, CC BY and CC BY-SA, never NC or ND.
// A name that is not free or is missing keeps the picture out; its license is never guessed (P-08).

/** The license id of a Commons license name, `null` when the catalog may not show a picture under it. */
export function imageLicenseOf(shortName: string): ImageLicense | null {
  const name = shortName.trim().toLowerCase().replace(/\s+/g, " ");
  if (!isFreeLicense(name)) return null;
  if (name.startsWith("cc0")) return "CC0-1.0";
  const [cc, kind, version = "", locale] = name.split(" ");
  if (cc !== "cc") return "PD";
  const port = locale === undefined ? "" : `-${locale.toUpperCase()}`;
  return `CC-${kind === "by" ? "BY" : "BY-SA"}-${version}${port}`;
}

/** Longest author the table keeps and a card shows; a longer one is not cut (a cut name is wrong), the file page names it. */
export const AUTHOR_MAX = 100;

/** The author for the credit: plain text of at most `AUTHOR_MAX` characters, else `null` (unknown stays unknown, P-08). */
export function creditAuthor(author: string): string | null {
  return author !== "" && author.length <= AUTHOR_MAX ? author : null;
}
