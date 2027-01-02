import { matchPath } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { EQUIPMENT_MODE_ADDRESS } from "./device-address";
import { MANAGE_ADDRESS, MANAGE_PARAM, PLANTS_MODE_ADDRESS } from "./plant-address";
import { PATHS } from "./paths";
import table from "./nav-list/nav-list.de.json";

const ui = texts(table);

/**
 * The topics of the Sammlung that are only read, each a page pushed in the stack of the tab (US-QS-32, SG-NAV-04): the
 * parts of the equipment and "Lichtbedarf und Einstufung" of the locations. "Wünsche" alone is the Wunschliste, so the
 * path of the equipment wishes says what they are.
 */
export const READ_PAGE_PATHS = {
  costs: `${PATHS.collection}/costs`,
  needs: `${PATHS.collection}/needs`,
  lamps: `${PATHS.collection}/lamps`,
  sensors: `${PATHS.collection}/sensors`,
  equipmentWishes: `${PATHS.collection}/equipment-wishes`,
  substrate: `${PATHS.collection}/substrate`,
  lightReference: `${PATHS.collection}/light-reference`,
} as const;
export type ReadPage = keyof typeof READ_PAGE_PATHS;

/** The title key of each read page in the navigation table, by the address of the page (US-QS-09). */
export const READ_PAGE_TITLES: Readonly<Record<string, `title.${ReadPage}`>> = Object.fromEntries(
  (Object.entries(READ_PAGE_PATHS) as [ReadPage, string][]).map(
    ([page, path]) => [path, `title.${page}`] as const,
  ),
);

/** The title of a read page, the words of the navigation table: the same as its page title and its heading (US-QS-09). */
export const readPageTitle = (page: ReadPage): string => ui(`title.${page}`);

/** The page of a read topic the path names, or `null` for every other path. */
export const readPageOf = (pathname: string): ReadPage | null =>
  (Object.keys(READ_PAGE_PATHS) as ReadPage[]).find(
    (page) => matchPath(READ_PAGE_PATHS[page], pathname) !== null,
  ) ?? null;

/** The modes of the list in the address, read from the addresses, so no literal of a mode stands in a comparison. */
const modeOf = (address: string) => new URL(address, "http://app.invalid").searchParams.get("view");
const EQUIPMENT_MODE = modeOf(EQUIPMENT_MODE_ADDRESS);
const PLANTS_MODE = modeOf(PLANTS_MODE_ADDRESS);

/** The former sheets of the equipment and the pages that hold them now. */
const EQUIPMENT_SHEETS = new Map<string, ReadPage>([
  ["costs", "costs"],
  ["needs", "needs"],
  ["lamps", "lamps"],
  ["sensors", "sensors"],
  ["wishes", "equipmentWishes"],
]);
/** The form of an equipment wish was opened from the sheet of the wishes, so it opens above the page of the wishes now. */
const WISH_FORM_SHEET = "new-equipment-wish";

function equipmentTarget(sheet: string): string | null {
  const page = EQUIPMENT_SHEETS.get(sheet);
  if (page) return READ_PAGE_PATHS[page];
  return sheet === WISH_FORM_SHEET
    ? `${READ_PAGE_PATHS.equipmentWishes}?sheet=${WISH_FORM_SHEET}`
    : null;
}

/** "Hinweise" has no page (owner Q-110): a location without a zone says so in its own row of the list of the locations. */
function locationsTarget(sheet: string): string | null {
  if (sheet === "reference") return READ_PAGE_PATHS.lightReference;
  return sheet === "hints" ? `${MANAGE_ADDRESS}&list=locations` : null;
}

/**
 * Where the old address of a sheet that is only read leads (US-QS-32): `/collection?view=equipment&sheet=costs` to the page
 * "Kosten" and so on, the sheets of the locations to their page or list. An address that names no mode counts too: the
 * device remembers it. `null` for every other address. The redirect replaces the entry, so Back does not return to the old one.
 */
export function legacyReadAddress(pathname: string, search: string): string | null {
  if (pathname !== PATHS.collection) return null;
  const params = new URLSearchParams(search);
  const mode = params.get("view");
  const sheet = params.get("sheet") ?? "";
  if (mode === null || mode === EQUIPMENT_MODE) {
    const target = equipmentTarget(sheet);
    if (target) return target;
  }
  const managing = params.get(MANAGE_PARAM) === "locations";
  return managing && (mode === null || mode === PLANTS_MODE) ? locationsTarget(sheet) : null;
}
