import { functionName } from "@/app/flows/unlock";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  accountPageOf,
  accountTopicTitle,
  type AccountPage,
  type AccountTopic,
} from "@/shared/patterns/navigation/navigation/account-address";
import { PATHS, type AccountSection } from "@/shared/patterns/navigation/navigation/navigation";
import table from "../whats-new/whats-new.de.json";
import sectionTable from "./account-model.de.json";

const t = texts(table);
const section = texts(sectionTable);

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
  { key: "profile", title: section("profile.title"), loading: section("profile.loading") },
  { key: "settings", title: section("settings.title"), loading: section("settings.loading") },
  {
    key: "achievements",
    title: section("achievements.title"),
    loading: section("achievements.loading"),
  },
  { key: "reminders", title: section("reminders.title"), loading: section("reminders.loading") },
  { key: "aiClients", title: section("aiClients.title"), loading: section("aiClients.loading") },
  { key: "functions", title: section("functions.title"), loading: section("functions.loading") },
  { key: "news", title: t("section.title"), loading: t("section.loading") },
  { key: "data", title: section("data.title"), loading: section("data.loading") },
];

/**
 * The state of the address: `undefined` is the index, a key a section (also for the page of one of its topics),
 * `"unknown"` a segment that is no section. `/account/settings` and `/account/settings/` are the same.
 */
export function sectionOf(pathname: string): AccountSection | "unknown" | undefined {
  const page = accountPageOf(pathname);
  if (page) return page.section;
  const rest = pathname.slice(PATHS.account.length).replace(/^\/+|\/+$/g, "");
  if (rest === "") return undefined;
  const found = (Object.keys(ACCOUNT_SECTIONS) as AccountSection[]).find(
    (k) => ACCOUNT_SECTIONS[k] === rest,
  );
  return found ?? "unknown";
}

/** The name of the page of a topic: the topic's title, or in "Was die App kann" the name of the function (US-QS-17). */
export const topicName = (page: AccountPage): string =>
  page.section === "functions"
    ? functionName(page.topic)
    : accountTopicTitle(page.topic as AccountTopic);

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

/**
 * The column of the index: beside an open section it shows from 1280 px. It stays while a layer is open, because the layer
 * is a centred dialog over the dimmed page and the page behind it does not move (US-QS-32, DS-59). Beside the section that
 * opens by itself (`byDefault`, from 1024 px) it shows from 1024 px, because it is the way to the other sections (US-QS-17).
 */
export function indexClass(open: AccountSection | undefined, byDefault: boolean): string {
  if (open === undefined) return "min-w-0 flex-1 xl:w-[300px] xl:flex-none";
  if (byDefault) return "w-[300px] flex-none";
  return "hidden w-[300px] flex-none xl:block";
}
