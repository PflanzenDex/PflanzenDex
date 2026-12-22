import { useState } from "react";
import { localToday } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { DateField } from "@/shared/ui/input.date-field";
import { isHandedDate } from "@/shared/ui/input.date-schema";
import { currentTimeZone } from "../../../../shared/data";
import type { EquipmentRow } from "../../../equipment-api";
import type { MaintenanceInput } from "../../../upkeep-api";
import { wholeNumber } from "../../../lamp-light/parse";
import { dateText, keepTogether, summaryDate } from "@/shared/lib/format";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../equipment.de.json";

const ui = texts(table);

const LABEL = "flex min-w-0 flex-col gap-1 text-sm";
const UNKNOWN = ui("upkeep.unknown");

export interface MaintenanceActions {
  busy: boolean;
  onSave: (item: EquipmentRow, input: MaintenanceInput) => void;
  onChecked: (item: EquipmentRow, checkedOn: string) => void;
}

const blank = (text: string): string | null => text.trim() || null;

/** Builds the input from the form fields, or names what to fix. */
function toInput(f: Record<"since" | "interval" | "value" | "source", string>) {
  const interval = wholeNumber(f.interval);
  if (Number.isNaN(interval) || (interval !== null && (interval < 1 || interval > 3650)))
    return { problem: ui("upkeep.intervalProblem") };
  const value = blank(f.value);
  const source = blank(f.source);
  if ((value === null) !== (source === null)) return { problem: ui("upkeep.lifetimeProblem") };
  const input: MaintenanceInput = {
    inOperationSince: blank(f.since),
    checkIntervalDays: interval,
    lifetimeValue: value,
    lifetimeSource: source,
  };
  return { input };
}

function Values({ item }: { item: EquipmentRow }) {
  const today = localToday(new Date(), currentTimeZone());
  const lifetime =
    item.lifetimeValue === null
      ? UNKNOWN
      : ui("upkeep.lifetime", {
          value: item.lifetimeValue,
          source: item.lifetimeSource ?? UNKNOWN,
        });
  return (
    <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm tabular-nums">
      <dt>{ui("upkeep.since")}</dt>
      <dd className="m-0">{item.inOperationSince ? dateText(item.inOperationSince) : UNKNOWN}</dd>
      <dt>{ui("upkeep.interval")}</dt>
      <dd className="m-0">
        {item.checkIntervalDays === null
          ? ui("upkeep.intervalNone")
          : keepTogether(ui("upkeep.intervalEvery", { days: item.checkIntervalDays }))}
      </dd>
      <dt>{ui("upkeep.lastChecked")}</dt>
      <dd className="m-0">
        {item.lastCheckedOn ? summaryDate(item.lastCheckedOn, today) : ui("upkeep.never")}
      </dd>
      <dt>{ui("upkeep.lifetimeLabel")}</dt>
      <dd className="m-0 break-words">{lifetime}</dd>
    </dl>
  );
}

function MaintenanceForm(props: { item: EquipmentRow; actions: MaintenanceActions }) {
  const { item } = props;
  const [since, setSince] = useState(item.inOperationSince ?? "");
  const [interval, setInterval] = useState(item.checkIntervalDays?.toString() ?? "");
  const [value, setValue] = useState(item.lifetimeValue ?? "");
  const [source, setSource] = useState(item.lifetimeSource ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    // A typed text that is no day: its field shows the message on leaving it (US-QS-32), nothing is saved.
    if (!isHandedDate(since)) return;
    const checked = toInput({ since, interval, value, source });
    if ("problem" in checked) return setProblem(checked.problem);
    setProblem(null);
    props.actions.onSave(item, checked.input);
  };
  return (
    <FormRoot
      onSubmit={submit}
      aria-label={ui("upkeep.formLabel", { name: item.name })}
      className="flex flex-col gap-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <label className={LABEL}>
          {ui("upkeep.sinceOptional")}
          <DateField value={since} onChange={(e) => setSince(e.target.value)} />
        </label>
        <label className={LABEL}>
          {ui("upkeep.intervalOptional")}
          <Input
            inputMode="numeric"
            value={interval}
            suffix={ui("upkeep.days")}
            onChange={(e) => setInterval(e.target.value)}
          />
        </label>
        <label className={LABEL}>
          {ui("upkeep.lifetimeOptional")}
          <Input value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <label className={LABEL}>
          {ui("upkeep.source")}
          <Input value={source} onChange={(e) => setSource(e.target.value)} />
        </label>
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <Button type="submit" size="touch" variant="secondary" disabled={props.actions.busy}>
        {ui("upkeep.save")}
      </Button>
    </FormRoot>
  );
}

/**
 * Operation and maintenance of a device (US-EQU-04): what the keeper entered and the manufacturer's lifetime with its
 * source; what is missing reads "unbekannt", no wear value is invented (P-08). "Jetzt geprüft" restarts the interval.
 * A consumable has none of this.
 */
export function Maintenance(props: { item: EquipmentRow; actions: MaintenanceActions }) {
  const { item, actions } = props;
  if (item.status === null) return null;
  return (
    // The row takes no margin, it has 12 px of its own (SG-SHAPE-07); an open one ends in a button and keeps 12 px below.
    <details className="text-sm open:mb-3">
      <DisclosureSummary>{ui("upkeep.summary")}</DisclosureSummary>
      <div className="flex flex-col gap-3">
        <Values item={item} />
        <Button
          type="button"
          size="touch"
          variant="secondary"
          disabled={actions.busy}
          aria-label={ui("upkeep.checkedLabel", { name: item.name })}
          onClick={() => actions.onChecked(item, localToday(new Date(), currentTimeZone()))}
        >
          {ui("upkeep.checked")}
        </Button>
        <MaintenanceForm
          key={`${item.id}:${item.checkIntervalDays}:${item.lifetimeValue}`}
          item={item}
          actions={actions}
        />
      </div>
    </details>
  );
}
