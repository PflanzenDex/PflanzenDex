import { useState } from "react";
import { Button } from "@/shared/ui/button.with-write";
import { ConfirmAlert } from "@/shared/patterns/responsive/confirm-alert/confirm-alert";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import table from "../../social.de.json";
import { plantsLine } from "../shared-fields/shared-fields";

const tx = texts(table);
const px = plurals(table);

/**
 * The two bulk actions above the plants (US-SOZ-04, US-QS-32, Q-147, P-05). "Alle teilen" widens what friends see, so it
 * asks first, with an alert whose verb names the step ("5 Pflanzen teilen", SG-SHEET-05) and whose line tells the fields
 * friends see. "Alle zurückziehen" only narrows it: it acts at once and the page offers the undo (`SharingSection`). An action
 * that would change nothing is not offered: "Alle teilen" when every plant is shared, "Alle zurückziehen" when none is.
 */
export function BulkActions(props: {
  /** The active plants, and how many of them are shared. */
  count: number;
  shared: number;
  busy: boolean;
  onSetAll: (share: boolean) => void;
}) {
  const [ask, setAsk] = useState(false);
  const { count, shared } = props;
  return (
    <>
      <ControlRow as="span">
        {shared < count && (
          <Button
            type="button"
            size="sm"
            variant="plain"
            writing={props.busy}
            onClick={() => setAsk(true)}
          >
            {tx("sharing.bulk.share")}
          </Button>
        )}
        {shared > 0 && (
          <Button
            type="button"
            size="sm"
            variant="plain"
            writing={props.busy}
            onClick={() => props.onSetAll(false)}
          >
            {tx("sharing.bulk.withdraw")}
          </Button>
        )}
      </ControlRow>
      <ConfirmAlert
        open={ask}
        title={px.counted("sharing.bulk.shareTitle", count)}
        text={plantsLine()}
        confirmLabel={px.counted("sharing.bulk.shareVerb", count)}
        onCancel={() => setAsk(false)}
        onConfirm={() => {
          setAsk(false);
          props.onSetAll(true);
        }}
      />
    </>
  );
}
