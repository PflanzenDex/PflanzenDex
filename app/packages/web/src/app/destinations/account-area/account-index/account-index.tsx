import { useFeature } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import {
  accountAddress,
  type AccountSection,
} from "@/shared/patterns/navigation/navigation/navigation";
import type { Account } from "@/account";
import { useDeletionDue } from "@/privacy";
import { rowId } from "../account-model/account-model";
import { GROUP_KEYS, rowsOf, useAccountValues, type Values } from "./account-values";
import { InstallRow } from "./install-row/install-row";
import { ProfileRow } from "./profile-row/profile-row";
import { RoleRows } from "./role-rows/role-rows";
import { SignOutRows } from "./sign-out-rows/sign-out-rows";
import table from "./account-index.de.json";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";

const t = texts(table);

type Token = () => Promise<string | undefined>;

type IndexProps = {
  api: string;
  token: Token;
  account: Account;
  /** The section that is open beside the index on a wide screen. */
  current: AccountSection | undefined;
  hasOverview: boolean;
  onSignOut: () => void;
  onEverywhereSignOut: () => void;
  /** The error of a failed sign-out (US-ACC-01), shown above its rows. */
  error?: string;
  everywhereError?: string;
  /** "Auf allen Geräten abmelden" runs (US-ACC-01): busy until its answer. */
  everywhereBusy?: boolean;
};

/** The rows of one group of the index: a link per section with its value after its name (US-QS-17). */
function GroupRows(props: {
  group: keyof typeof GROUP_KEYS;
  values: Values;
  ai: boolean | undefined;
  hasOverview: boolean;
  current: AccountSection | undefined;
  /** A second line for the row of a section, for example the day of a requested deletion. */
  meta?: Partial<Record<AccountSection, string | undefined>>;
}) {
  return rowsOf(props.group, props.values, props.ai, props.hasOverview).map((s) => {
    const value = props.values[s.key];
    return (
      <GroupedRow
        key={s.key}
        to={accountAddress(s.key)}
        id={rowId(s.key)}
        current={props.current === s.key}
        title={s.title}
        meta={props.meta?.[s.key]}
        trailing={typeof value === "string" ? value : undefined}
      />
    );
  });
}

/**
 * The index of "Konto" (US-QS-17, US-QS-32, issue 2053): flat grouped lists, 24 px apart. The profile row stands alone on top,
 * then the groups "Konto" (Einstellungen, Erinnerungen, Erfolge, KI-Clients), "Daten" (one row "Daten und Datenschutz",
 * Q-151), for an account with a role "Verwaltung" ("Prüfliste", "Betreiber", SG-NAV-01) and "App" (Was die App kann, Neu in
 * PflanzenDéx, App installieren, Q-48); "Abmelden" stands alone at the end. Each row opens its section or page as a view of its
 * own. The open section is marked by `aria-current` and bold text, not by colour alone. Sections that are off (calm mode, the
 * keeper's switch of the achievements, function "ai", no overview) have no row. A row whose summary failed shows no value; the
 * page behind it shows the failure (issue 2800).
 */
export function AccountIndex(props: IndexProps) {
  const ai = useFeature("ai");
  const values = useAccountValues(props.api, props.token);
  const due = useDeletionDue(props);
  const rows = { values, ai, hasOverview: props.hasOverview, current: props.current };
  return (
    <nav aria-label={t("nav")}>
      <PageSections>
        <GroupedList>
          <ProfileRow
            account={props.account}
            name={values.profileName}
            current={props.current === "profile"}
          />
        </GroupedList>
        <GroupedList label={t("group.account")}>
          <GroupRows group="account" {...rows} />
        </GroupedList>
        <GroupedList label={t("group.data")}>
          <GroupRows
            group="data"
            {...rows}
            meta={{ data: due === undefined ? undefined : t("data.due", { date: due }) }}
          />
        </GroupedList>
        <RoleRows account={props.account} />
        <GroupedList label={t("group.app")}>
          <GroupRows group="app" {...rows} />
          <InstallRow />
        </GroupedList>
        <SignOutRows
          onSignOut={props.onSignOut}
          onEverywhereSignOut={props.onEverywhereSignOut}
          error={props.error}
          everywhereError={props.everywhereError}
          busy={props.everywhereBusy}
        />
      </PageSections>
    </nav>
  );
}
