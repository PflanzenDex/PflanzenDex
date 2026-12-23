import { Suspense, type ReactNode } from "react";
import { RemindersSection } from "@/monitoring";
import { AiSection } from "@/ai";
import { PrivacySection } from "@/privacy";
import {
  CareRhythmSection,
  AchievementsOverviewSection,
  YearInReviewSection,
  useAchievementsVisible,
} from "@/achievements";
import { ProfilePage, SettingsPage } from "@/account";
import type { Account } from "@/account";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  MANAGE_ADDRESS,
  type AccountSection,
} from "@/shared/patterns/navigation/navigation/navigation";
// "Neu in PflanzenDéx" (US-DEV-06) is a section like the others: static here, in the lazy Konto area. A dynamic import
// would move shared modules into the first load (+1.5 kB gzip measured), so it stays in this chunk.
import { WhatsNewPage } from "../whats-new/whats-new-page/whats-new-page";
import table from "./account-sections.de.json";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

type Token = () => Promise<string | undefined>;
/** Renders the locked rows of some functions inside a section (US-ONB-05); wired by the app. */
export type Locks = (ids: readonly string[]) => ReactNode;

function LocksHere(props: { locks: Locks | undefined; ids: readonly string[] }) {
  return props.locks ? <Suspense fallback={null}>{props.locks(props.ids)}</Suspense> : null;
}

/**
 * The game parts of the achievements (US-ACH-02, US-ACH-04, US-ACH-07) as rows with their layers, in the columns of cards:
 * two once the column they sit in is 32 rem wide, three from 48 rem (a container query: a pane beside them can narrow it,
 * US-QS-15, issue 1640); the tracks are equal, so a wide part cannot squeeze the rows. Calm mode shows none of them
 * (US-ACH-08).
 */
function AchievementsParts(props: { api: string; token: Token }) {
  const visible = useAchievementsVisible(props.api, props.token);
  if (!visible) return null;
  return (
    <Columns kind="cards">
      <AchievementsOverviewSection api={props.api} token={props.token} />
      <CareRhythmSection api={props.api} token={props.token} />
      <YearInReviewSection api={props.api} token={props.token} />
    </Columns>
  );
}

export type SectionProps = {
  api: string;
  token: Token;
  account: Account;
  error?: string | undefined;
  /** The overview "Was die App kann" (US-ONB-06) from the shell, which no area imports. */
  overview?: ReactNode;
  locks?: Locks | undefined;
};

/**
 * The settings with the way to the management of the locations and light zones, which lives in the Sammlung: the last
 * group of the list, a row with a chevron that leaves the page (US-QS-32, SG-SHAPE-07), not a button below it.
 */
function SettingsContent(props: { api: string; token: Token }) {
  return (
    <SettingsPage
      api={props.api}
      token={props.token}
      host
      after={
        <GroupedList>
          <GroupedRow to={MANAGE_ADDRESS} title={t("manage")} />
        </GroupedList>
      }
    />
  );
}

/**
 * The content of one section of "Konto" (US-QS-17), without its heading: the view of the section names it. Every part
 * comes from its own module and is a lazy chunk (QG-U6). The last one says what is recorded about the use (US-QS-05) and
 * holds the download of all own data and the deletion of the account (US-ACC-04, Q-151).
 */
export function SectionContent({ section, ...p }: SectionProps & { section: AccountSection }) {
  switch (section) {
    case "profile":
      return (
        <ProfilePage
          api={p.api}
          token={p.token}
          account={p.account}
          {...(p.error ? { error: p.error } : {})}
        />
      );
    case "settings":
      return <SettingsContent api={p.api} token={p.token} />;
    case "achievements":
      return (
        <Stack>
          <LocksHere locks={p.locks} ids={["care_rhythm", "anniversaries", "year_in_review"]} />
          <AchievementsParts api={p.api} token={p.token} />
        </Stack>
      );
    case "reminders":
      return <RemindersSection api={p.api} token={p.token} />;
    case "aiClients":
      return (
        <>
          <LocksHere locks={p.locks} ids={["ai_access"]} />
          <AiSection api={p.api} token={p.token} />
        </>
      );
    case "functions":
      return <>{p.overview}</>;
    case "news":
      return <WhatsNewPage />;
    case "data":
      return <PrivacySection api={p.api} token={p.token} />;
  }
}
