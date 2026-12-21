// US-DEV-06 (#1486, #2409): the changelog lines. Shared by the app (whats-new.ts), the release tool (tools/repo/news-release.mjs)
// and the QG-U3 gate (tools/check/delivery/release/check-changelog.mjs), so the order and the fragment rule are defined once.
// One fragment per PR lives in unreleased/; news.de.json keeps the lines that predate the fragments (unreleased) and each
// released version (versions, newest first). A line is an object { title?, line, area, kind, highlight? }: `line` is the German
// text (one sentence), `title` an optional short name of the change (issue 2015: the page shows it as the title of the row and
// `line` under it), `area` the part of the app it belongs to, `kind` says feature or fix, `highlight` (only `true`, only with a
// feature) proposes the line for the dialog on "Heute". Pure functions only: no file system, no network.

/** Repo path of the fragment folder; the layout config (collection) and the gate use the same name pattern. */
export const FRAGMENT_DIR = "app/packages/web/src/news/unreleased";

/** The areas of a line, in the order the page "Neu in PflanzenDéx" shows them (US-DEV-06). */
export const AREAS = ["Heute", "Sammlung", "Entdecken", "Freunde", "Konto", "Überall"];

/** The kinds of a line: a feature is something the keeper can do now, a fix is a smaller improvement (US-DEV-06). */
export const KINDS = ["feature", "fix"];

const FRAGMENT_NAME = /^(\d+)-[a-z0-9-]+\.json$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a file name that is a fragment: the issue number, a dash, a slug and `.json`. */
export const isFragmentName = (name) => FRAGMENT_NAME.test(name);

const issueOf = (name) => {
  const match = FRAGMENT_NAME.exec(name);
  return match ? Number(match[1]) : -1;
};

/** True when a title is absent or a non-empty text (issue 2015). */
const isTitleOrAbsent = (title) =>
  title === undefined || (typeof title === "string" && title.trim() !== "");

/**
 * The line object a value stands for, or null when it is not one: `line` is a non-empty text (trimmed), `area` one of AREAS,
 * `kind` one of KINDS, and `highlight` is absent or `true` and `true` only with the kind `feature` (`false` is refused, so a
 * file has one way to say "no highlight"). `title` is absent or a non-empty text (trimmed); an empty or another value is
 * refused, so a file has one way to say "no title" (issue 2015). The result always has `highlight` as a boolean and has
 * `title` only when the line has one.
 * @param {unknown} value
 * @returns {{title?: string, line: string, area: string, kind: string, highlight: boolean} | null}
 */
export function lineObject(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { title, line, area, kind, highlight } = value;
  if (typeof line !== "string" || line.trim() === "") return null;
  if (!isTitleOrAbsent(title)) return null;
  if (!AREAS.includes(area) || !KINDS.includes(kind)) return null;
  if (highlight !== undefined && highlight !== true) return null;
  if (highlight === true && kind !== "feature") return null;
  const parsed = { line: line.trim(), area, kind, highlight: highlight === true };
  return title === undefined ? parsed : { title: title.trim(), ...parsed };
}

/** The shape of a line in a JSON file: the fields in a fixed order, `title` only when the line has one, `highlight` only when it is `true`. */
const toJson = ({ title, line, area, kind, highlight }) => ({
  ...(title === undefined ? {} : { title }),
  line,
  area,
  kind,
  ...(highlight ? { highlight: true } : {}),
});

/**
 * The fragments in display order: the newest issue first (the higher number), a tie by file name. The order follows from
 * the names alone, so every device and the release see the same order, without git history.
 * @param {readonly {name: string}[]} fragments
 */
export function orderFragments(fragments) {
  return [...fragments].sort(
    (a, b) => issueOf(b.name) - issueOf(a.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
}

/** The line object of a fragment file (see lineObject), or null when the file is not JSON or the object is not valid. */
export function fragmentEntry(content) {
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  return lineObject(parsed);
}

/** The line of a fragment file, or null when the file is not JSON with a non-empty `line` text. */
export function fragmentLine(content) {
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  const line = parsed?.line;
  return typeof line === "string" && line.trim() !== "" ? line.trim() : null;
}

/** A calendar date as German text: "2026-11-06" becomes "06.11.2026". Anything else is shown as it is. */
export function germanDate(date) {
  return ISO_DATE.test(date)
    ? `${date.slice(8)}.${date.slice(5, 7)}.${date.slice(0, 4)}`
    : String(date);
}

/**
 * The changelog as lines in display order: the fragments (newest issue first), the unreleased lines that predate them,
 * then each version (newest first). The first line of each group carries the group as its heading. A fragment or a line
 * that is not a valid line object is left out here; planRelease refuses it, so it cannot vanish at a release.
 */
export function newsEntries(news, fragments) {
  const valid = (list) => list.flatMap((item) => lineObject(item) ?? []);
  const unreleased = valid(orderFragments(fragments));
  const groups = [
    { heading: { version: null, date: null }, lines: [...unreleased, ...valid(news.unreleased)] },
    ...news.versions.map(({ version, date, lines }) => ({
      heading: { version, date },
      lines: valid(lines),
    })),
  ];
  return groups.flatMap(({ heading, lines }) =>
    lines.map((line, index) => ({ ...line, heading: index === 0 ? heading : null })),
  );
}

/**
 * Moves the unreleased lines into a new version entry (US-DEV-06). The lines keep their display order and their fields, so
 * newsEntries(before) and newsEntries(after) list the same lines in the same order: no line is new, lost or shown twice.
 * `remove` names the fragments to delete once the lines are in news.de.json, `highlights` lists the lines of the version that
 * carry `highlight` (the release keeps at most 3, US-DEV-06). Refuses a version that is not x.y.z or exists already, a date
 * that is not YYYY-MM-DD, a fragment or an unreleased line that is not a valid line object (nothing is changed), and a
 * release without any line.
 * @param {{news: {unreleased: object[], versions: object[]}, fragments: readonly {name: string}[], version: string, date: string}} input
 */
export function planRelease({ news, fragments, version, date }) {
  if (!VERSION.test(version)) throw new Error(`news-release: "${version}" is not a version x.y.z`);
  if (!ISO_DATE.test(date)) throw new Error(`news-release: "${date}" is not a date YYYY-MM-DD`);
  if (news.versions.some((entry) => entry.version === version)) {
    throw new Error(
      `news-release: version ${version} exists already in news.de.json, nothing was changed`,
    );
  }
  const ordered = orderFragments(fragments);
  const broken = ordered.filter((f) => lineObject(f) === null).map((f) => f.name);
  if (broken.length > 0) {
    throw new Error(
      `news-release: no valid "line", "area" and "kind" in ${broken.join(", ")}, nothing was changed`,
    );
  }
  const old = news.unreleased.map(lineObject);
  const badOld = old.flatMap((entry, index) => (entry === null ? [index + 1] : []));
  if (badOld.length > 0) {
    throw new Error(
      `news-release: unreleased line ${badOld.join(", ")} of news.de.json has no valid "line", "area" and "kind", nothing was changed`,
    );
  }
  const lines = [...ordered.map(lineObject), ...old].map((entry) => toJson(entry));
  if (lines.length === 0)
    throw new Error("news-release: no unreleased line, so there is no version to cut");
  return {
    news: { ...news, unreleased: [], versions: [{ version, date, lines }, ...news.versions] },
    remove: ordered.map((f) => f.name),
    lines,
    highlights: lines.filter((entry) => entry.highlight === true),
  };
}
