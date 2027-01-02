// German texts of the lock states (US-ONB-05, FR-QG-11): the API sends reasons and ways as data, the words live here.
// No countdown pressure: every line is a plain fact (FR-ONB-08).
import type { UnlockFunctionId, UnlockReason, UnlockWay } from "@pflanzendex/core";
import {
  PATHS,
  CATALOG_ADDRESS,
  IMPORT_PATH,
  BATCH_PATH,
  EXCHANGE_PATH,
  MANAGE_ADDRESS,
  SPECIES_MODE_ADDRESS,
  WISHLIST_MODE_ADDRESS,
  accountAddress,
  todayAddress,
} from "../../../../shared/patterns/navigation/navigation/navigation";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import table from "../../flows.de.json";
import type { UnlockEntry } from "./unlock-api";

const t = texts(table);
const plural = plurals(table);

/** The mark next to a locked entry: text, never colour or an icon alone (NFR-13). */
/** The text of a mark: "Bald" or "Noch gesperrt" from the table (read by the lock cards and the bar). */
export type LockMark = string;

export const FUNCTION_NAMES: Record<UnlockFunctionId, string> = {
  today: t("name.today"),
  collection: t("name.collection"),
  species_catalog: t("name.speciesCatalog"),
  light_zones: t("name.lightZones"),
  measuring: t("name.measuring"),
  photos: t("name.photos"),
  growth: t("name.growth"),
  leaf_log: t("name.leafLog"),
  variegation: t("name.variegation"),
  pot_labels: t("name.potLabels"),
  csv_import: t("name.csvImport"),
  batch_actions: t("name.batchActions"),
  repot_planner: t("name.repotPlanner"),
  treatments: t("name.treatments"),
  pokedex: t("name.pokedex"),
  wishlist: t("name.wishlist"),
  discover: t("name.discover"),
  equipment: t("name.equipment"),
  friends: t("name.friends"),
  swapping: t("name.swapping"),
  ai_access: t("name.aiAccess"),
  care_rhythm: t("name.careRhythm"),
  anniversaries: t("name.anniversaries"),
  year_in_review: t("name.yearInReview"),
};

/** What may still be empty once the keeper opens the function early (US-ONB-05): one sentence each. */
export const FUNCTION_EMPTY: Record<UnlockFunctionId, string> = {
  today: t("empty.today"),
  collection: t("empty.collection"),
  species_catalog: t("empty.speciesCatalog"),
  light_zones: t("empty.lightZones"),
  measuring: t("empty.measuring"),
  photos: t("empty.photos"),
  growth: t("empty.growth"),
  leaf_log: t("empty.leafLog"),
  variegation: t("empty.variegation"),
  pot_labels: t("empty.potLabels"),
  csv_import: t("empty.csvImport"),
  batch_actions: t("empty.batchActions"),
  repot_planner: t("empty.repotPlanner"),
  treatments: t("empty.treatments"),
  pokedex: t("empty.pokedex"),
  wishlist: t("empty.wishlist"),
  discover: t("empty.discover"),
  equipment: t("empty.equipment"),
  friends: t("empty.friends"),
  swapping: t("empty.swapping"),
  ai_access: t("empty.aiAccess"),
  care_rhythm: t("empty.careRhythm"),
  anniversaries: t("empty.anniversaries"),
  year_in_review: t("empty.yearInReview"),
};

const ADDRESSES: Record<UnlockFunctionId, string> = {
  today: PATHS.today,
  collection: PATHS.collection,
  species_catalog: CATALOG_ADDRESS,
  light_zones: MANAGE_ADDRESS,
  measuring: PATHS.collection,
  photos: PATHS.collection,
  growth: PATHS.collection,
  leaf_log: PATHS.collection,
  variegation: PATHS.collection,
  pot_labels: PATHS.collection,
  csv_import: IMPORT_PATH,
  batch_actions: BATCH_PATH,
  repot_planner: PATHS.collection,
  treatments: todayAddress("treatments"),
  pokedex: SPECIES_MODE_ADDRESS,
  wishlist: WISHLIST_MODE_ADDRESS,
  discover: PATHS.discover,
  equipment: `${PATHS.collection}?view=equipment`,
  friends: PATHS.friends,
  swapping: EXCHANGE_PATH,
  ai_access: accountAddress("aiClients"),
  care_rhythm: accountAddress("achievements"),
  anniversaries: accountAddress("achievements"),
  year_in_review: accountAddress("achievements"),
};

/** The address of the lock page of a function: it opens for bookmarks and links, never blank (FR-ONB-02). */
export const lockAddress = (id: string) => `/unlock/${encodeURIComponent(id)}`;

const lookup = (table: Readonly<Record<string, string>>, id: string, fallback: string): string =>
  (Object.hasOwn(table, id) ? table[id] : undefined) ?? fallback;

export const functionName = (id: string): string => lookup(FUNCTION_NAMES, id, t("name.unknown"));
export const functionAddress = (id: string): string => lookup(ADDRESSES, id, PATHS.today);
export const functionEmpty = (id: string): string => lookup(FUNCTION_EMPTY, id, "");

/** "1 Pflanze", "3 Pflanzen" (a plain space: the count and its noun are one line of a sentence, not a unit label). */
const plants = (n: number): string => t(n === 1 ? "plant.one" : "plant.other", { n });

/** One way as a plain fact: "noch 112 Tage", "lege 3 Pflanzen an" (the reason says how many plants exist). */
function wayText(way: UnlockWay, reason: UnlockReason | undefined): string {
  if (way.kind === "add_first_specimen") return t("way.firstPlant");
  if (way.kind === "add_specimens") {
    const some = reason?.kind === "specimens" && reason.have > 0;
    return t(some ? "way.addSome" : "way.add", { plants: plants(way.missing) });
  }
  if (way.days <= 0) return t("way.tomorrow");
  return t(way.days === 1 ? "way.day" : "way.days", { n: way.days });
}

/** The way: all ways, any one opens the function ("noch 28 Tage oder lege 5 Pflanzen an"). */
export function waysText(entry: UnlockEntry): string {
  return entry.ways.map((w, i) => wayText(w, entry.reasons[i])).join(t("locked.or"));
}

/** "Tauschbörse: lege 3 Pflanzen an" / "Jahresrückblick: noch 112 Tage" (US-ONB-05). */
export const lockLine = (entry: UnlockEntry): string =>
  t("lockLine", { name: functionName(entry.id), ways: waysText(entry) });

/** Only time is missing: every way waits (`lockMark` shows "Bald" for these, the rows group them under time). */
export const waitsOnlyForTime = (entry: UnlockEntry): boolean =>
  entry.ways.length > 0 && entry.ways.every((w) => w.kind === "wait");

/** "Bald" when only time is missing, "Noch gesperrt" when plants are needed. */
export const lockMark = (entry: UnlockEntry): LockMark =>
  waitsOnlyForTime(entry) ? t("mark.soon") : t("mark.locked");

/**
 * The functions that the app really holds back while the registry has them locked (US-ONB-05, FR-ONB-04, F-0099): each has a
 * lock page, a lock row or a lock mark in the bar. A function outside the list is only staged by the registry; it works, so
 * no page marks it as locked, lists it or offers "Jetzt freischalten" for it ("Wunschliste", "Vorschläge entdecken",
 * "Geräte", "KI-Zugang", "Pflegerhythmus", "Jubiläen", "Jahresrückblick", the functions that wait only for the first plant).
 * One list for the bar, the lock pages, the rows, the tile and the overview, so no page contradicts another.
 */
const HELD_BACK: ReadonlySet<string> = new Set(["friends", "swapping", "pot_labels"]);

/** Announced, locked and really held back: the only entries the navigation, the start page and the overview mark (calm mode hides ACH). */
export const isShownLocked = (e: UnlockEntry): boolean =>
  e.state === "locked" && e.announced && HELD_BACK.has(e.id);

/** What a way still needs, as a noun phrase: "4 Pflanzen", "28 Tage", "deine erste Pflanze" (the number and its noun never break). */
function needText(way: UnlockWay): string {
  if (way.kind === "add_first_specimen") return t("locked.need.firstPlant");
  if (way.kind === "add_specimens") return plural.counted("locked.need.plants", way.missing);
  return plural.counted("locked.need.days", way.days);
}

/**
 * The line of a locked row as one sentence, the condition only (the name is the row's title; F-0031, SG-COPY-01): "Braucht noch
 * 4 Pflanzen oder 28 Tage." Any one of the ways opens the function. A way that waits no more than until tomorrow says so.
 */
export function lockSentence(entry: UnlockEntry): string {
  if (entry.ways.some((w) => w.kind === "wait" && w.days <= 0)) return t("locked.tomorrow");
  if (entry.ways.length === 0) return "";
  return t("locked.needs", { needs: entry.ways.map(needText).join(t("locked.or")) });
}
