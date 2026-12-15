import { texts } from "@/shared/lib/text-rules/texts";
import { PROFILE_LAYER, SETTINGS_LAYER_IDS } from "@/account";
import { PATHS, type AccountSection } from "@/shared/patterns/navigation/navigation/navigation";
import table from "../whats-new/whats-new.de.json";

const t = texts(table);

/** The path segment of each section (US-QS-17); `accountAddress` derives the same segments. */
export const ACCOUNT_SECTIONS = {
  profile: "profile",
  settings: "settings",
  achievements: "achievements",
  reminders: "reminders",
  aiClients: "ai-clients",
  functions: "functions",
  news: "news",
  data: "data",
} as const;

/**
 * The path segments that were sections once and lead to the section that took their place (Q-151): "Nutzungsdaten"
 * (`/account/measured`) is the first part of "Daten und Datenschutz" now.
 */
export const RENAMED_ACCOUNT_SEGMENTS: Readonly<Record<string, AccountSection>> = {
  measured: "data",
};

/** The former anchors of the stacked "Konto" (`/account#erfolge`): old links and bookmarks lead to the matching section (US-QS-17). */
export const LEGACY_ACCOUNT_ANCHORS: Readonly<Record<string, AccountSection>> = {
  profil: "profile",
  einstellungen: "settings",
  erfolge: "achievements",
  erinnerungen: "reminders",
  "ki-clients": "aiClients",
  gemessen: "data",
  funktionen: "functions",
  daten: "data",
};

/** The sections of "Konto" in the order of the index (US-QS-17): key, name and the loading text. */
export const SECTIONS: readonly { key: AccountSection; title: string; loading: string }[] = [
  { key: "profile", title: "Profil", loading: "Profil wird geladen …" },
  { key: "settings", title: "Einstellungen", loading: "Einstellungen werden geladen …" },
  {
    key: "achievements",
    title: "Erfolge und Rückblick",
    loading: "Erfolge und Rückblick werden geladen …",
  },
  { key: "reminders", title: "Erinnerungen", loading: "Erinnerungen werden geladen …" },
  { key: "aiClients", title: "KI-Clients", loading: "KI-Clients werden geladen …" },
  { key: "functions", title: "Was die App kann", loading: "Funktionen werden geladen …" },
  { key: "news", title: t("section.title"), loading: t("section.loading") },
  {
    key: "data",
    title: "Daten und Datenschutz",
    loading: "Daten und Datenschutz werden geladen …",
  },
];

/**
 * The state of the address: `undefined` is the index, a key a section, `"unknown"` a segment that is no section.
 * `/account/settings` and `/account/settings/` are the same.
 */
export function sectionOf(pathname: string): AccountSection | "unknown" | undefined {
  const rest = pathname.slice(PATHS.account.length).replace(/^\/+|\/+$/g, "");
  if (rest === "") return undefined;
  const found = (Object.keys(ACCOUNT_SECTIONS) as AccountSection[]).find(
    (k) => ACCOUNT_SECTIONS[k] === rest,
  );
  return found ?? "unknown";
}

/**
 * The section a former address leads to (US-QS-17, Q-151), else `undefined`: a renamed path (`/account/measured` is "Daten und
 * Datenschutz" now) or, on the index, a former anchor (`/account#erfolge`).
 */
export function movedSectionOf(pathname: string, hash: string): AccountSection | undefined {
  const rest = pathname.slice(PATHS.account.length).replace(/^\/+|\/+$/g, "");
  return (
    RENAMED_ACCOUNT_SEGMENTS[rest] ??
    (rest === "" ? LEGACY_ACCOUNT_ANCHORS[hash.slice(1)] : undefined)
  );
}

/** The id of the row of a section in the index: the target of the focus when Back returns to the index. */
export const rowId = (key: AccountSection) => `konto-row-${ACCOUNT_SECTIONS[key]}`;

/**
 * Whether a section is off for the keeper, so its address leads to the index (US-QS-17): AI access without the AI
 * function, "Erfolge" while the keeper's switch of the achievements is off (US-ONB-09), "Was die App kann" without its
 * overview.
 */
export function isOff(
  open: AccountSection | undefined,
  ai: boolean | undefined,
  achievements: boolean,
  hasOverview: boolean,
): boolean {
  return (
    (open === "aiClients" && !ai) ||
    (open === "achievements" && !achievements) ||
    (open === "functions" && !hasOverview)
  );
}

/** A layer of the open section is open: the settings layers in Einstellungen, the form in Profil (US-QS-15). */
export function layerOpen(open: AccountSection | undefined, sheet: string | null): boolean {
  if (sheet === null) return false;
  return (
    (open === "settings" && SETTINGS_LAYER_IDS.includes(sheet)) ||
    (open === "profile" && sheet === PROFILE_LAYER)
  );
}

/**
 * The column of the index: beside an open section it shows from 1280 px, and it yields then while a layer of the section
 * is open, so the section keeps the room a layer needs beside its list (US-QS-15). Beside the section that opens by
 * itself (`byDefault`, from 1024 px) it stays, because it is the way to the other sections (US-QS-17).
 */
export function indexClass(
  open: AccountSection | undefined,
  layered: boolean,
  byDefault: boolean,
): string {
  if (open === undefined) return "min-w-0 flex-1 xl:w-[300px] xl:flex-none";
  if (layered) return "hidden w-[300px] flex-none";
  if (byDefault) return "w-[300px] flex-none";
  return "hidden w-[300px] flex-none xl:block";
}
