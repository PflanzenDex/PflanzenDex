import { PATHS, idAfterBase } from "./paths";

/**
 * The lists of "Heute" are pages pushed in its stack (US-QS-18, DS-58, SG-NAV-04): `/today/<section>`, e.g. `/today/watering`.
 * Each lies below the path of its tab, so the bar keeps "Heute" selected. "Behandlung planen" is no page: it is the sheet
 * `?sheet=plan` above `/today/treatments`.
 */
export const TODAY_SECTION = {
  treatments: "treatments",
  watering: "watering",
  hints: "hints",
  anniversaries: "anniversaries",
  news: "news",
  locked: "locked",
} as const;
export type TodaySection = (typeof TODAY_SECTION)[keyof typeof TODAY_SECTION];
export const TODAY_SECTIONS: readonly TodaySection[] = Object.values(TODAY_SECTION);
export const todayAddress = (section: TodaySection) => `${PATHS.today}/${section}`;

/** The path without its trailing slash: the router matches `/today/watering/` as `/today/watering`, so this code does the same. */
const bare = (pathname: string) => pathname.replace(/\/+$/, "");

/** The list of "Heute" that the path names (`/today/<section>`, a trailing slash is ignored), or `null` for every other path. */
export function todaySectionOf(pathname: string): TodaySection | null {
  const prefix = `${PATHS.today}/`;
  const path = bare(pathname);
  if (!path.startsWith(prefix)) return null;
  const name = path.slice(prefix.length);
  return TODAY_SECTIONS.find((section) => section === name) ?? null;
}

/** The page of one open treatment lies below the list "Behandlungen" (US-BEH-01, US-QS-32): `/today/treatments/<id>`. */
const TREATMENT_BASE = todayAddress(TODAY_SECTION.treatments);
export const treatmentAddress = (id: string) => `${TREATMENT_BASE}/${encodeURIComponent(id)}`;
/** The id of the treatment whose page the path names (a trailing slash is ignored), decoded; `null` for every other path. */
export function treatmentIdOf(pathname: string): string | null {
  const path = bare(pathname);
  const deeper = path.slice(TREATMENT_BASE.length + 1).includes("/");
  return deeper ? null : idAfterBase(TREATMENT_BASE, path);
}

/** The former anchors of the sections of "Heute" (US-QS-14): `/today#behandlungen` and the like. */
const FORMER_ANCHORS: Readonly<Record<string, TodaySection>> = {
  behandlungen: TODAY_SECTION.treatments,
  giessen: TODAY_SECTION.watering,
  "fehlt-noch": TODAY_SECTION.hints,
};
/** The sheet that plans a treatment: above the page "Behandlungen" (US-QS-18). */
const PLAN_SHEET = "plan";
/** The plant that sheet starts with (US-QS-04, US-BEH-01); the sheet owns it, so it leaves the address with it (`LAYER_PARTS`). */
export const PLAN_PLANT_PARAM = "planfor";
/** The address that plans a treatment for one plant: the sheet above the page "Behandlungen", with that plant chosen. */
export const planTreatmentAddress = (specimenId: string): string =>
  `${todayAddress(TODAY_SECTION.treatments)}?sheet=${PLAN_SHEET}&${PLAN_PLANT_PARAM}=${encodeURIComponent(specimenId)}`;
/** The former layer of the further tasks, now only the rows of "Heute" itself (US-QS-18, US-QS-32). */
const TASKS_SHEET = "tasks";

/**
 * Where a former address of "Heute" leads: `/today?sheet=<list>` (the layers of the lists, before they were pages) and the
 * anchors `/today#behandlungen`, `#giessen` and `#fehlt-noch`; the old `?sheet=plan` opens the plan above the page
 * "Behandlungen"; the old `?sheet=tasks` leads to "Heute", which lists those tasks itself. The other query parts stay (`?tasks=watering` is no list). `null` for every other address, also for the
 * address of a page of its own (US-QS-18, F-0103: no address is dead).
 */
export function formerTodayAddress(pathname: string, search: string, hash: string): string | null {
  if (bare(pathname) !== PATHS.today) return null;
  const params = new URLSearchParams(search);
  const sheet = params.get("sheet");
  const anchor = hash.slice(1);
  const named = TODAY_SECTIONS.find((section) => section === sheet);
  // The layer of a list is the page now, the layer of the further tasks is "Heute" itself; the plan keeps its sheet, above the
  // page of the treatments.
  if (named !== undefined || sheet === TASKS_SHEET) params.delete("sheet");
  if (sheet === TASKS_SHEET) return withQuery(PATHS.today, params);
  const section =
    named ??
    (sheet === PLAN_SHEET ? TODAY_SECTION.treatments : undefined) ??
    (Object.hasOwn(FORMER_ANCHORS, anchor) ? FORMER_ANCHORS[anchor] : undefined);
  return section === undefined ? null : withQuery(todayAddress(section), params);
}

function withQuery(path: string, params: URLSearchParams): string {
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
