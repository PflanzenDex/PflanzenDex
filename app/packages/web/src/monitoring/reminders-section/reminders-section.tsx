import { Navigate } from "react-router";
import { AccountTopicRow } from "@/shared/patterns/navigation/account-topic-row/account-topic-row";
import { accountAddress } from "@/shared/patterns/navigation/navigation/paths";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { LayerPart } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part";
import { LayerPartGroup } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part.group";
import { texts } from "@/shared/lib/text-rules/texts";
import { Inbox } from "../inbox/inbox";
import { ReminderPausesForm, ReminderTimesForm } from "../settings/settings-form/settings-form";
import { Subscriptions } from "../settings/subscriptions/subscriptions";
import table from "../monitoring.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
type Props = { api: string; token: Token; topic?: string | undefined };

/**
 * Push is not built yet (issue 2028, US-QS-32): reminders reach the inbox only, so the section says so in one line and
 * shows no row "Push-Geräte" that could sign off browsers. The row "Erinnerungen" of "Konto" and the row
 * "Benachrichtigungen" of "Einstellungen" say the same; the three switch back together once push exists.
 */
const PUSH_SET_UP = false;

/** The page of the inbox or of the push devices; the devices have none while push is not set up, so their address leads back. */
function ReminderTopic({ topic, ...props }: Props) {
  if (topic !== "devices") return <Inbox {...props} />;
  if (!PUSH_SET_UP) return <Navigate to={accountAddress("reminders")} replace />;
  return <Subscriptions {...props} />;
}

/**
 * The reminders of an account (epic MON) as one section of "Konto" (US-QS-17): three rows while push is not set up. The inbox
 * with what was reminded (US-MON-01) and, once push is set up, the push devices are pages; the settings are two sheets
 * (US-MON-08: "Wann erinnern?" and "Erinnerungen aussetzen", each saved from the bar of its layer). Every part loads and fails
 * on its own (P-10); only the page or the layer that is open loads.
 */
export function RemindersSection(props: Props) {
  if (props.topic !== undefined) return <ReminderTopic {...props} />;
  return (
    <Stack>
      {!PUSH_SET_UP && (
        <p className="m-0 text-sm text-muted-foreground">{ui("reminders.inboxOnly")}</p>
      )}
      <LayerPartGroup>
        <AccountTopicRow section="reminders" topic="inbox" value={ui("parts.inbox.value")} />
        <LayerPart id="times" title={ui("parts.times.title")} value={ui("parts.times.value")}>
          <ReminderTimesForm {...props} />
        </LayerPart>
        <LayerPart id="pauses" title={ui("parts.pauses.title")} value={ui("parts.pauses.value")}>
          <ReminderPausesForm {...props} />
        </LayerPart>
        {PUSH_SET_UP && (
          <AccountTopicRow section="reminders" topic="devices" value={ui("parts.devices.value")} />
        )}
      </LayerPartGroup>
    </Stack>
  );
}
