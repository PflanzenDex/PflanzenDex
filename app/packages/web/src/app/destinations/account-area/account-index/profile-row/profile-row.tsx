import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { accountAddress } from "@/shared/patterns/navigation/navigation/navigation";
import type { Account } from "@/account";
import { rowId } from "../../account-model/account-model";

/**
 * The row of the profile at the top of the index, a group of its own (US-QS-17, issue 2053): the initial of the name, the name
 * and the e-mail. It opens the profile page; beside the index the open page marks it as the current row.
 */
export function ProfileRow(props: { account: Account; name?: string | null; current: boolean }) {
  // The stored name once it is loaded (an edit of the profile shows at once), else the one of the session, else the e-mail.
  const name = props.name || props.account.displayName || props.account.email;
  return (
    <GroupedRow
      to={accountAddress("profile")}
      id={rowId("profile")}
      current={props.current}
      leading={
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-base font-semibold text-accent-foreground"
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
      }
      title={<span className="font-semibold">{name}</span>}
      meta={props.account.email}
    />
  );
}
