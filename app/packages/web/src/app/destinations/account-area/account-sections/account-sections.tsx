import { useCallback, type ReactNode } from "react";
import { RemindersSection } from "@/monitoring";
import { AiSection } from "@/ai";
import { PrivacySection } from "@/privacy";
import { ACHIEVEMENTS_FIRST_PLANT, ContextHint } from "@/app/flows";
import {
  CareRhythmPage,
  CareRhythmSection,
  AchievementsOverviewSection,
  EarnedPage,
  YearInReviewPage,
  YearInReviewSection,
  loadAchievementSettings,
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
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { AccountSectionSkeleton } from "../account-area.skeleton";
import { SECTIONS } from "../account-model/account-model";

const t = texts(table);
/** The loading text of the achievements section, the one its route skeleton says (US-QS-14). */
const ACHIEVEMENTS_LOADING = SECTIONS.find((s) => s.key === "achievements")?.loading ?? "";

type Token = () => Promise<string | undefined>;

/**
 * The game parts of the achievements (US-ACH-02, US-ACH-04, US-ACH-07) as rows with their layers, one inset grouped list
 * (SG-SHAPE-03): the overview draws the group and takes the other parts as its further rows, so the rows take the width of
 * their column (US-QS-15, issue 1640). Calm mode shows none of them (US-ACH-08). Until the setting is known the section
 * shows its skeleton, and a setting that cannot be loaded is its error with "Erneut versuchen", never an empty section
 * (US-QS-32, P-10, issue 3207).
 */
function AchievementsParts(props: { api: string; token: Token }) {
  const { api } = props;
  const load = useCallback((token: string) => loadAchievementSettings(api, token), [api]);
  return (
    <LoadFrame
      // The key of `useCalmMode`, so the setting is asked for once.
      queryKey={["achievements", "settings"]}
      token={props.token}
      load={load}
      loadingText={ACHIEVEMENTS_LOADING}
      // This skeleton waits for the delay of DS-57 itself, so the frame adds none.
      loadingFallback={
        <AccountSectionSkeleton section="achievements" label={ACHIEVEMENTS_LOADING} />
      }
      skeletonAtOnce
    >
      {({ calmMode }) =>
        calmMode ? null : (
          // Asked for beside the overview, so the note of an account without a plant is there with the rows.
          <ContextHint api={api} token={props.token} applicable={[ACHIEVEMENTS_FIRST_PLANT]}>
            {(note) => (
              <AchievementsOverviewSection
                api={api}
                token={props.token}
                firstPlantNote={note(ACHIEVEMENTS_FIRST_PLANT)}
              >
                <CareRhythmSection api={api} token={props.token} />
                <YearInReviewSection />
              </AchievementsOverviewSection>
            )}
          </ContextHint>
        )
      }
    </LoadFrame>
  );
}

type OnTitle = (title: string | undefined) => void;

/** The page of one achievement topic (US-QS-17, US-ACH-08): it says itself when the quiet mode is on. */
function AchievementTopic({
  topic,
  ...p
}: {
  topic: string;
  api: string;
  token: Token;
  onTitle: OnTitle | undefined;
}) {
  if (topic === "rhythm") return <CareRhythmPage api={p.api} token={p.token} />;
  if (topic === "year") return <YearInReviewPage api={p.api} token={p.token} onTitle={p.onTitle} />;
  return <EarnedPage api={p.api} token={p.token} />;
}

export type SectionProps = {
  api: string;
  token: Token;
  account: Account;
  error?: string | undefined;
  /** The overview "Was die App kann" (US-ONB-06) from the shell, which no area imports. */
  overview?: ReactNode;
  /** The topic of the address `/account/<section>/<topic>`: the page of one topic of the section (US-QS-17). */
  topic?: string | undefined;
  /** A topic page with more in its title than its name (the year in review) says it here. */
  onTitle?: OnTitle;
};

/**
 * The settings with the way to the management of the locations and light zones, which lives in the Sammlung: the last
 * group of the list, a row with a chevron that leaves the page (US-QS-32, SG-SHAPE-07), not a button below it.
 */
function SettingsContent(props: { api: string; token: Token; topic?: string | undefined }) {
  return (
    <SettingsPage
      api={props.api}
      token={props.token}
      topic={props.topic}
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
      return <SettingsContent api={p.api} token={p.token} topic={p.topic} />;
    case "achievements":
      return p.topic ? (
        <AchievementTopic topic={p.topic} api={p.api} token={p.token} onTitle={p.onTitle} />
      ) : (
        <AchievementsParts api={p.api} token={p.token} />
      );
    case "reminders":
      return <RemindersSection api={p.api} token={p.token} topic={p.topic} />;
    case "aiClients":
      return <AiSection api={p.api} token={p.token} topic={p.topic} />;
    case "functions":
      return <>{p.overview}</>;
    case "news":
      return <WhatsNewPage />;
    case "data":
      return <PrivacySection api={p.api} token={p.token} />;
  }
}
