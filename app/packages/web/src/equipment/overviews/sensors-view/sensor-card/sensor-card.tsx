import { useId, useRef, useState } from "react";
import type { SensorView } from "@pflanzendex/core";
import { OpenRow } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part.row";
import { ChangeLine } from "@/shared/feedback/change-line/change-line";
import type { ChangeResult } from "@/shared/feedback/change-line/use-change-undo";
import { BUSY_LOOK, cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../equipment.de.json";
import { SensorPick } from "../sensor-pick/sensor-pick";
import { valueOf } from "../sensor-target";

const ui = texts(table);

export type Sensor = SensorView["sensors"][number];

/**
 * One sensor: its name and the row of its place. The row names the place in its meta line, which
 * wraps and is never cut (SG-TYPE-05, Q-108), and opens the pick list. Its name is its visible text, "Zugeordnet zu" and the
 * place, and then the sensor's name, which tells two rows apart (WCAG 2.5.3, issue 1942, F-0158). While a write runs the row is
 * `aria-disabled`, not `disabled`, and a tap is ignored: a disabled control loses the focus to the sheet (F-0094, issue 2463,
 * SG-BASE-01). After a saved assignment "Rückgängig" shows at the end of the name's row for the undo window (`ChangeLine`,
 * SG-FEED-03); nothing is reserved under the row (SG-SHAPE-09).
 */
export function SensorCard(props: {
  sensor: Sensor;
  view: SensorView;
  busy: boolean;
  result: ChangeResult | null;
  onAssign: (value: string) => void;
}) {
  const { sensor: s, result } = props;
  const ids = useId();
  const titleId = `${ids}-title`;
  const valueId = `${ids}-value`;
  const nameId = `${ids}-name`;
  const row = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <li className="min-w-0 rounded-lg border border-border p-3">
      <ChangeLine
        className="gap-y-2"
        result={result}
        subject={ui("sensors.undoSubject", { name: s.name })}
        busy={props.busy}
        label={
          <span id={nameId} className="break-words font-semibold">
            {s.name}
          </span>
        }
      >
        <OpenRow
          ref={row}
          title={ui("sensors.assign")}
          titleId={titleId}
          value={s.target?.name ?? ui("sensors.unassigned")}
          valueId={valueId}
          aria-labelledby={`${titleId} ${valueId} ${nameId}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-disabled={props.busy || undefined}
          // The card has the border and the padding: the row inside takes the whole width, so a long name keeps its room (200 % text).
          className={cn(BUSY_LOOK, "border-0 px-0")}
          onClick={() => {
            if (!props.busy) setOpen(true);
          }}
        />
      </ChangeLine>
      <SensorPick
        sensorName={s.name}
        view={props.view}
        current={valueOf(s.target)}
        open={open}
        busy={props.busy}
        onOpenChange={setOpen}
        onPick={(value) => {
          setOpen(false);
          props.onAssign(value);
        }}
        returnFocusTo={row}
      />
    </li>
  );
}
