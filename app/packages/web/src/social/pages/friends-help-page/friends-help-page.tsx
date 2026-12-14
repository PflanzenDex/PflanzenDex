import { Link } from "react-router";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS, accountAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { neverSharedNames, sharedFieldNames } from "../../parts/shared-fields/shared-fields";
import table from "../../social.de.json";

const tx = texts(table);

/**
 * The read topic "Freunde und Freigaben" as a page below "Freunde" (US-QS-20, US-QS-32, HIG: a read topic is a page, F-0256):
 * how a friend is made, two lists of what friends see and never see (both from the one message source of the shared fields,
 * F-0261), and when a withdrawal takes effect. "Alles privat" is a link to its switch.
 */
export function FriendsHelpPage() {
  return (
    <FullView
      title={tx("layers.help")}
      headingId="friends-help-title"
      back={{ label: tx("friendsPage.back"), to: PATHS.friends }}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <p>{tx("help.code")}</p>
        <p>{tx("help.sharing")}</p>
        <GroupedList label={tx("help.sees")}>
          {sharedFieldNames().map((field) => (
            <GroupedRow key={field} title={field} />
          ))}
        </GroupedList>
        <GroupedList label={tx("help.neverSees")}>
          {neverSharedNames().map((field) => (
            <GroupedRow key={field} title={field} />
          ))}
        </GroupedList>
        <p>{tx("help.withdraw")}</p>
        <p>
          <Link className="underline" to={accountAddress("settings")}>
            {tx("help.privateLink")}
          </Link>{" "}
          {tx("help.privateRest")}
        </p>
      </div>
    </FullView>
  );
}
