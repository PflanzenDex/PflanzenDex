import { Link } from "react-router";
import { PRIVACY_SWITCH_ADDRESS } from "@/account";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  SHARED_KINDS,
  neverSharedNames,
  sharedFieldNames,
  sharedLine,
  sharedTitle,
} from "../../parts/shared-fields/shared-fields";
import table from "../../social.de.json";

const tx = texts(table);

/**
 * The read topic "Freunde und Freigaben" as a page below "Freunde" (US-QS-20, US-QS-32, HIG: a read topic is a page, F-0256):
 * how a friend is made, what friends see of a shared plant and of the other things the keeper shares, what they never see
 * (all from the one message source of the shared fields, F-0261, US-SOZ-04), and when a withdrawal takes effect. "Alles
 * privat" is a link to its switch.
 */
export function FriendsHelpPage() {
  return (
    <FullView
      title={tx("layers.help")}
      headingId="friends-help-title"
      back={{ label: tx("friendsPage.back"), to: PATHS.friends }}
    >
      <PageSections>
        <Stack>
          <p>{tx("help.code")}</p>
          <p>{tx("help.sharing")}</p>
        </Stack>
        <GroupedList label={tx("help.sees")}>
          {[...sharedFieldNames(), tx("help.seesPhoto")].map((field) => (
            <GroupedRow key={field} title={field} />
          ))}
        </GroupedList>
        <GroupedList label={tx("help.seesOther")}>
          {SHARED_KINDS.map((kind) => (
            <GroupedRow key={kind} title={sharedTitle(kind)} meta={sharedLine(kind)} />
          ))}
        </GroupedList>
        <GroupedList label={tx("help.neverSees")}>
          {neverSharedNames().map((field) => (
            <GroupedRow key={field} title={field} />
          ))}
        </GroupedList>
        <Stack>
          <p>{tx("help.withdraw")}</p>
          <p>
            <Link className="underline" to={PRIVACY_SWITCH_ADDRESS}>
              {tx("help.privateLink")}
            </Link>{" "}
            {tx("help.privateRest")}
          </p>
        </Stack>
      </PageSections>
    </FullView>
  );
}
