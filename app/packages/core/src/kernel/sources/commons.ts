import type { SourceRequest } from "./types";

// Wikimedia Commons as an image source (US-WUN-04, US-POK-03): only its own addresses are accepted, so an address that
// a keeper typed or a foreign answer carried can never make the server contact another host (no hotlinking, no SSRF).
// Which licenses are free is one shared rule (`free-license.ts`); what a feature does with a file (how long a credit is,
// how it is stored) belongs to that feature. This file only addresses a Commons file and reads what the Commons API says
// about it, without trusting its shape.

const FILE_PAGE = /^https:\/\/commons\.wikimedia\.org\/wiki\/File:([^/?#@\s]+)$/;
const UPLOAD =
  /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/[0-9a-f]\/[0-9a-f]{2}\/([^/?#@\s]+)$/;

// Wikipedia and Commons append a tracking query (`?utm_source=…`) to the address of an original (issue 3550). It names no
// file, so an upload address is read and stored without it.
const withoutQuery = (address: string): string => address.replace(/\?[^?#@\s]*$/, "");

/** The Commons file title of an address, `File:Name with spaces.jpg`; `null` for anything that is not a Commons file. */
export function commonsTitle(address: string): string | null {
  const name = (FILE_PAGE.exec(address) ?? UPLOAD.exec(withoutQuery(address)))?.[1];
  if (!name) return null;
  try {
    return `File:${decodeURIComponent(name).replaceAll("_", " ")}`;
  } catch {
    return null;
  }
}

/** Asks the Commons API for download address, license and author of one file. */
export const commonsRequest = (title: string): SourceRequest => ({
  source: "commons",
  path: "/w/api.php",
  query: {
    action: "query",
    titles: title,
    prop: "imageinfo",
    iiprop: "url|mime|extmetadata",
    format: "json",
  },
});

/** What the Commons API says about one file, as plain text; the license is the short name as Commons writes it. */
export interface CommonsInfo {
  /** Where the original is downloaded from (always on `upload.wikimedia.org`), without the query Commons appends. */
  readonly downloadUrl: string;
  /** The file page on Commons, the page that names author and license. */
  readonly filePageUrl: string;
  /** `LicenseShortName`, for example "CC BY-SA 4.0"; empty = the answer names none. */
  readonly license: string;
  /** The author as plain text, uncut; empty = the answer names none. */
  readonly author: string;
  /** The file is marked non-free (`NonFree`). */
  readonly nonFree: boolean;
}

type Meta = Record<string, { value?: unknown }>;
const text = (meta: Meta, key: string): string => {
  const v = meta[key]?.value;
  return typeof v === "string" ? v.trim() : "";
};

/**
 * Plain text of the author field (the API answer holds HTML): everything between `<` and `>` goes and no angle bracket
 * survives. A small scanner instead of a pattern, so nothing half-matched can remain.
 */
function stripTags(html: string): string {
  let out = "";
  let depth = 0;
  for (const ch of html) {
    if (ch === "<") depth += 1;
    else if (ch === ">") depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

interface ImageInfo {
  readonly url: string;
  readonly descriptionurl: string;
  readonly extmetadata: Meta;
}

const firstInfo = (data: unknown): Partial<ImageInfo> | undefined => {
  const pages = (data as { query?: { pages?: Record<string, unknown> } } | null)?.query?.pages;
  const page = pages ? Object.values(pages)[0] : undefined;
  return (page as { imageinfo?: Partial<ImageInfo>[] } | undefined)?.imageinfo?.[0];
};

/**
 * The first `imageinfo` of a Commons API answer if it has an address on Wikimedia's upload host; `null` otherwise (no such
 * file, an unreadable answer, a download address on another host). Nothing is assumed: a missing license is an empty one,
 * and the caller decides what an empty license allows.
 */
export function commonsInfo(data: unknown): CommonsInfo | null {
  const info = firstInfo(data);
  // A foreign answer: an address that is no text is no address, never an exception.
  const url: unknown = info?.url;
  const descriptionurl: unknown = info?.descriptionurl;
  if (typeof url !== "string" || !url.startsWith("https://upload.wikimedia.org/")) return null;
  if (typeof descriptionurl !== "string" || descriptionurl === "") return null;
  const meta = info?.extmetadata ?? {};
  return {
    downloadUrl: withoutQuery(url),
    filePageUrl: descriptionurl,
    license: text(meta, "LicenseShortName"),
    author: stripTags(text(meta, "Artist")),
    nonFree: text(meta, "NonFree").toLowerCase() === "true",
  };
}
