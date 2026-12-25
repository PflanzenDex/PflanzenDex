import { useLocation } from "react-router";
import {
  accountTopicLink,
  accountTopicTitle,
  type AccountTopic,
  type AccountTopicSection,
} from "@/shared/patterns/navigation/navigation/account-address";
import { LinkOpenRow } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part.row";

/**
 * The row of a topic of "Konto" that is a page (US-QS-17, SG-NAV-04): the name of the page, one line of value and a chevron.
 * It names the page below it, so the chevron of the page goes one step back, and its id brings the focus back to it (DS-68).
 */
export function AccountTopicRow({
  section,
  topic,
  value,
}: {
  section: AccountTopicSection;
  topic: AccountTopic;
  value?: React.ReactNode;
}) {
  const { pathname } = useLocation();
  return (
    <LinkOpenRow
      {...accountTopicLink(section, topic, pathname)}
      title={accountTopicTitle(topic)}
      {...(value === undefined ? {} : { value })}
    />
  );
}
