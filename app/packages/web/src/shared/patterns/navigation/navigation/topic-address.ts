import { PATHS } from "./paths";

/**
 * The topics of the Sammlung that have a page of their own (US-QS-32, SG-NAV-04, issue 1855): the light zones, the
 * progress, the milestones and the collector cards. Each was a sheet of the list before.
 */
export const ZONES_PATH = `${PATHS.collection}/zones`;
export const PROGRESS_PATH = `${PATHS.collection}/progress`;
/** The page of the milestones, below the species of the Sammlung (US-POK-11, Q-96). */
export const MILESTONES_PATH = `${PATHS.collection}/milestones`;
export const CARDS_PATH = `${PATHS.collection}/cards`;

/** The title key of each page in the navigation table, by its address (US-QS-09). */
export const TOPIC_PAGE_TITLES = {
  [ZONES_PATH]: "title.zones",
  [PROGRESS_PATH]: "title.progress",
  [MILESTONES_PATH]: "title.milestones",
  [CARDS_PATH]: "title.cards",
} as const;

/** The former sheets and the pages that hold them now; "Noch nicht gezählt" is a section of the progress (owner Q-98). */
const SHEETS = new Map([
  ["zones", ZONES_PATH],
  ["progress", PROGRESS_PATH],
  ["uncounted", PROGRESS_PATH],
  ["milestones", MILESTONES_PATH],
  ["cards", CARDS_PATH],
]);

/**
 * Where the old address of one of these sheets leads (`/collection?sheet=zones`), else `null`. The redirect replaces the
 * entry, so Back does not return to the old address.
 */
export function legacySammlungSheet(pathname: string, search: string): string | null {
  if (pathname !== PATHS.collection) return null;
  return SHEETS.get(new URLSearchParams(search).get("sheet") ?? "") ?? null;
}
