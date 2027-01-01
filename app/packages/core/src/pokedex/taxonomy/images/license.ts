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

const COMMONS_VERSION = /^\d(?:\.\d)?$/;
const COMMONS_LOCALE = /^[A-Z]{2,3}$/;

/** The Commons name of a CC BY or CC BY-SA id (`CC-BY-SA-3.0-DE`); `null` for any other form the table does not keep. */
function ccName(id: string): string | null {
  const kind = id.startsWith("CC-BY-SA-") ? "BY-SA" : "BY";
  const prefix = `CC-${kind}-`;
  const parts = id.slice(prefix.length).split("-");
  const [version = "", locale, extra] = parts;
  if (!id.startsWith(prefix) || extra !== undefined || !COMMONS_VERSION.test(version)) return null;
  if (locale === undefined) return `CC ${kind} ${version}`;
  return COMMONS_LOCALE.test(locale) ? `CC ${kind} ${version} ${locale.toLowerCase()}` : null;
}

/**
 * The name Commons writes for a license id, the one `imageLicenseOf` reads back. A Discover wish stores this name, so its
 * license reads like the local copy of a Commons file (US-ENT-04). An id without a Commons name is refused, never guessed
 * (P-08); the table's check keeps such an id out of the database.
 */
export function commonsLicenseName(id: ImageLicense): string {
  if (id === "PD") return "Public domain";
  if (id.startsWith("CC0")) return "CC0";
  const name = ccName(id);
  if (name === null) throw new Error(`No Commons license name for the license ${id}`);
  return name;
}

/** Longest author the table keeps and a card shows; a longer one is not cut (a cut name is wrong), the file page names it. */
export const AUTHOR_MAX = 100;

/** The author for the credit: plain text of at most `AUTHOR_MAX` characters, else `null` (unknown stays unknown, P-08). */
export function creditAuthor(author: string): string | null {
  return author !== "" && author.length <= AUTHOR_MAX ? author : null;
}
