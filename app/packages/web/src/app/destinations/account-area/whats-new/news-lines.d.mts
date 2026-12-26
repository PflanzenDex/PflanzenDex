// Types of news-lines.mjs (US-DEV-06, #1486, #2409): the changelog file, the fragments and the lines in display order.

/** The areas of a line in the order of the page "Neu in PflanzenDéx". */
export type Area = "Heute" | "Sammlung" | "Entdecken" | "Freunde" | "Konto" | "Überall";
/** A feature is something the keeper can do now; a fix is a smaller improvement. */
export type Kind = "feature" | "fix";
/**
 * A line in a JSON file (fragment or news.de.json): `highlight` is only ever `true`, and only with a feature. `title` is the
 * short name of the change (issue 2015); a line with a title shows as a row with the title and the one sentence `line`.
 */
export type LineObject = {
  title?: string;
  line: string;
  area: Area;
  kind: Kind;
  highlight?: true;
};
/** A valid line read from a file: `highlight` is always a boolean here, `title` is there only when the file has one. */
export type ParsedLine = {
  title?: string;
  line: string;
  area: Area;
  kind: Kind;
  highlight: boolean;
};
export type NewsVersion = { version: string; date: string; lines: LineObject[] };
export type NewsFile = { unreleased: LineObject[]; versions: NewsVersion[] };
/** A fragment file: its name and its line object; the fields are unusable (`line` null) when the file is not valid. */
export type Fragment = { name: string } & (LineObject | { line: null });
/** The heading of a group: the unreleased lines (version null) or a released version with its date. */
export type NewsHeading = { version: null; date: null } | { version: string; date: string };
/** One line in display order; `heading` is set on the first line of each group. */
export type NewsEntry = ParsedLine & { heading: NewsHeading | null };

export const FRAGMENT_DIR: string;
export const AREAS: readonly Area[];
export const KINDS: readonly Kind[];
export function isFragmentName(name: string): boolean;
export function lineObject(value: unknown): ParsedLine | null;
export function orderFragments<T extends { name: string }>(fragments: readonly T[]): T[];
export function fragmentEntry(content: string): ParsedLine | null;
export function fragmentLine(content: string): string | null;
export function germanDate(date: string): string;
export function newsEntries(news: NewsFile, fragments: readonly Fragment[]): NewsEntry[];
export function planRelease(input: {
  news: NewsFile;
  fragments: readonly { name: string }[];
  version: string;
  date: string;
}): { news: NewsFile; remove: string[]; lines: LineObject[]; highlights: LineObject[] };
