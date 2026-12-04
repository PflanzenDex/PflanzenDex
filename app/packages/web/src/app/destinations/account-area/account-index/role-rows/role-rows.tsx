import { texts } from "@/shared/lib/text-rules/texts";
import { rolePages } from "@/shared/patterns/navigation/navigation/navigation";
import type { Account } from "@/account";
import { Row } from "../row/row";
import table from "./role-rows.de.json";

const t = texts(table);

/** A group stands 24 px away from what comes before and after it, "Abmelden …" included: 24 px between sections (SG-SHAPE-07). */
const GROUP_GAP = "my-6";

/** The rows of one group stand without a gap, like the rows of the index; in forced colors a gap keeps their borders apart. */
const GROUP = "m-0 flex list-none flex-col gap-0 p-0 forced-colors:gap-1";

/**
 * The rows "Prüfliste" and "Betreiber" of the Konto index (SG-NAV-01, US-BES-10, US-ACC-05): the pages only a role opens are
 * rows in "Konto", not destinations of the bar. Each row shows only with its role and pushes its page in the stack of "Konto". They
 * stand as their own group, which assistive technology names "Verwaltung", set apart by `GROUP_GAP`; a plain keeper gets nothing.
 */
export function RoleRows(props: { account: Pick<Account, "reviewer" | "operator"> }) {
  const pages = rolePages(props.account);
  if (pages.length === 0) return null;
  return (
    <li className={GROUP_GAP}>
      <div role="group" aria-label={t("group")}>
        <ul className={GROUP}>
          {pages.map((page) => (
            <li key={page.href}>
              <Row to={page.href}>{page.label}</Row>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}
