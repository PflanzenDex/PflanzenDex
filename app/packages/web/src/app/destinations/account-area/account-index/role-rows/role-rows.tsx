import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { rolePages } from "@/shared/patterns/navigation/navigation/navigation";
import type { Account } from "@/account";
import table from "./role-rows.de.json";

const t = texts(table);

/**
 * The rows "Prüfliste" and "Betreiber" of the Konto index (SG-NAV-01, US-BES-10, US-ACC-05): the pages only a role opens are
 * rows in "Konto", not destinations of the bar. Each row shows only with its role and pushes its page in the stack of
 * "Konto". They stand as their own group "Verwaltung" between the data and the app (issue 2053); a plain keeper gets nothing.
 */
export function RoleRows(props: { account: Pick<Account, "reviewer" | "operator"> }) {
  const pages = rolePages(props.account);
  if (pages.length === 0) return null;
  return (
    <GroupedList label={t("group")}>
      {pages.map((page) => (
        <GroupedRow key={page.href} to={page.href} title={page.label} />
      ))}
    </GroupedList>
  );
}
