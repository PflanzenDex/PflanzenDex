import { commonsInfo } from "../../kernel";

// Wikimedia Commons as the only image source of a wish (US-WUN-04): only its own addresses are accepted (addressing and
// reading the answer: `kernel/sources/commons.ts`), and only licenses that allow storing are used (assumption, decided
// by the PO: public domain, CC0, CC BY, CC BY-SA).

export { commonsRequest, commonsTitle } from "../../kernel";

export interface CommonsFile {
  /** Where the original is downloaded from (always on `upload.wikimedia.org`). */
  readonly downloadUrl: string;
  readonly license: string;
  /** Author (if known) and the file page: the source of the image (P-08). */
  readonly source: string;
}

export type CommonsReading =
  | { readonly ok: true; readonly file: CommonsFile }
  | { readonly ok: false; readonly reason: "not_found" | "license_unsupported" };

/** Longest source line of a wish image; the database keeps 300 characters. */
const SOURCE_MAX = 300;
/** Longest artist name kept in the source line of a wish image. */
const AUTHOR_MAX_LENGTH = 100;
const VERSION = /^\d(\.\d)?$/;
const LOCALE = /^[a-z]{2,3}$/;

/** "CC BY 4.0", "CC BY-SA 3.0 de": the free Creative Commons licenses, without NC and ND. */
function isCcBy(license: string): boolean {
  const [cc, kind, version, locale, ...rest] = license.split(" ");
  return (
    cc === "cc" &&
    (kind === "by" || kind === "by-sa") &&
    VERSION.test(version ?? "") &&
    (locale === undefined || LOCALE.test(locale)) &&
    rest.length === 0
  );
}

/** Licenses that allow storing a copy: public domain, CC0, CC BY and CC BY-SA (no NC, no ND). */
function isFree(license: string): boolean {
  const l = license.toLowerCase();
  return l === "public domain" || l.startsWith("cc0") || /^pd\b/.test(l) || isCcBy(l);
}

/** Reads the Commons API answer; nothing is assumed: a missing license is "unsupported", not "free". */
export function readCommons(data: unknown): CommonsReading {
  const info = commonsInfo(data);
  if (!info) return { ok: false, reason: "not_found" };
  const { license, filePageUrl } = info;
  if (!isFree(license) || info.nonFree) return { ok: false, reason: "license_unsupported" };
  const author = info.author.slice(0, AUTHOR_MAX_LENGTH);
  const source = author ? `${author}, ${filePageUrl}` : filePageUrl;
  // The database keeps at most 300 characters (WISH_LIMITS.imageSource); a longer credit falls back to the file page.
  if (source.length > SOURCE_MAX) {
    if (filePageUrl.length > SOURCE_MAX) return { ok: false, reason: "not_found" };
    return { ok: true, file: { downloadUrl: info.downloadUrl, license, source: filePageUrl } };
  }
  return { ok: true, file: { downloadUrl: info.downloadUrl, license, source } };
}
