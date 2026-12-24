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

/**
 * Push is not built yet (issue 2028, US-QS-32): reminders reach the inbox only, so the section says so in one line and
 * shows no row "Push-Geräte" that could sign off browsers. The row "Erinnerungen" of "Konto" and the row
 * "Benachrichtigungen" of "Einstellungen" say the same; the three switch back together once push exists.
 */
const PUSH_SET_UP = false;

/**
 * The reminders of an account (epic MON) as one section of "Konto" (US-QS-17): three rows while push is not set up,
 * each opens its layer (US-QS-15). The inbox with what was reminded (US-MON-01), the settings in two layers (US-MON-08:
 * "Wann erinnern?" and "Erinnerungen aussetzen", each saved from the bar of its layer) and, once push is set up, the push devices.
 * Every part loads and fails on its own (P-10); a closed layer loads nothing.
 */
export function RemindersSection(props: { api: string; token: Token }) {
  return (
    <Stack>
      {!PUSH_SET_UP && (
        <p className="m-0 text-sm text-muted-foreground">{ui("reminders.inboxOnly")}</p>
      )}
      <LayerPartGroup>
        <LayerPart id="inbox" title={ui("parts.inbox.title")} value={ui("parts.inbox.value")}>
          <Inbox {...props} />
        </LayerPart>
        <LayerPart id="times" title={ui("parts.times.title")} value={ui("parts.times.value")}>
          <ReminderTimesForm {...props} />
        </LayerPart>
        <LayerPart id="pauses" title={ui("parts.pauses.title")} value={ui("parts.pauses.value")}>
          <ReminderPausesForm {...props} />
        </LayerPart>
        {PUSH_SET_UP && (
          <LayerPart
            id="devices"
            title={ui("parts.devices.title")}
            value={ui("parts.devices.value")}
          >
            <Subscriptions {...props} />
          </LayerPart>
        )}
      </LayerPartGroup>
    </Stack>
  );
}
