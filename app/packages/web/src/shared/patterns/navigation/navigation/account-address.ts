import { matchPath } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import table from "./account-address.de.json";
import { PATHS, accountAddress, type AccountSection } from "./paths";

const ui = texts(table);

/**
 * The topics of a section of "Konto" that are only read or switch at once: each is a page pushed in the stack of the tab at
 * `/account/<section>/<topic>`, not a sheet (US-QS-17, US-QS-32, SG-NAV-04). A task with its own save stays a sheet. The
 * functions of "Was die App kann" are pages too, one for each function id.
 */
export const ACCOUNT_TOPICS = {
  settings: ["notifications", "privacy", "style", "control"],
  achievements: ["earned", "rhythm", "year"],
  reminders: ["inbox", "devices"],
  aiClients: ["howto", "clients", "tasks", "drafts", "log"],
} as const;

export type AccountTopicSection = keyof typeof ACCOUNT_TOPICS | "functions";
export type AccountTopic = (typeof ACCOUNT_TOPICS)[keyof typeof ACCOUNT_TOPICS][number];
export type AccountPage = { section: AccountTopicSection; topic: string };

const SECTIONS_WITH_TOPICS: readonly AccountTopicSection[] = [
  ...(Object.keys(ACCOUNT_TOPICS) as (keyof typeof ACCOUNT_TOPICS)[]),
  "functions",
];

const isTopic = (section: AccountSection, topic: string): boolean =>
  (ACCOUNT_TOPICS as Partial<Record<AccountSection, readonly string[]>>)[section]?.includes(
    topic,
  ) === true;

export const accountTopicAddress = (section: AccountTopicSection, topic: string): string =>
  `${accountAddress(section)}/${encodeURIComponent(topic)}`;

/**
 * The id of the row that opens a topic page: the focus returns to it on Back, also when the value under its name changed
 * meanwhile (DS-68).
 */
export const accountTopicRowId = (section: AccountTopicSection, topic: string): string =>
  `konto-row${accountTopicAddress(section, topic).slice(PATHS.account.length).replaceAll("/", "-")}`;

/**
 * What the row of a topic links with: its id, the address of its page and the history state that names the page below
 * (`from`), so that the chevron of the topic page goes one entry back (SG-NAV-05).
 */
export const accountTopicLink = (section: AccountTopicSection, topic: string, from: string) => ({
  id: accountTopicRowId(section, topic),
  to: accountTopicAddress(section, topic),
  state: pushedFrom(from),
});

/** The section and the topic the path of a topic page names, or `null` for every other path. */
export function accountPageOf(pathname: string): AccountPage | null {
  for (const section of SECTIONS_WITH_TOPICS) {
    const topic = matchPath(`${accountAddress(section)}/:topic`, pathname)?.params.topic;
    if (topic !== undefined)
      return section === "functions" || isTopic(section, topic) ? { section, topic } : null;
  }
  return null;
}

/** The name of a topic: its row, the heading of its page and its title in the tab (US-QS-09). */
export const accountTopicTitle = (topic: AccountTopic): string => ui(`title.${topic}`);

/** The title of a topic page with a fixed name; the page of a function names itself (its name is the function's). */
export function accountTopicTitleOf(pathname: string): string | null {
  const page = accountPageOf(pathname);
  if (!page || page.section === "functions") return null;
  return accountTopicTitle(page.topic as AccountTopic);
}

const FUNCTION_SHEET = "fn-";

/**
 * Where the old address of a topic leads (`/account/<section>?sheet=<id>`, US-QS-17): its page; the sheet of a function was
 * `fn-<id>`. `null` for every other sheet, which stays a sheet.
 */
export function legacyTopicAddress(section: AccountSection, sheet: string | null): string | null {
  if (sheet === null) return null;
  if (section === "functions") {
    const id = sheet.startsWith(FUNCTION_SHEET) ? sheet.slice(FUNCTION_SHEET.length) : "";
    return id === "" ? null : accountTopicAddress(section, id);
  }
  return isTopic(section, sheet)
    ? accountTopicAddress(section as AccountTopicSection, sheet)
    : null;
}
