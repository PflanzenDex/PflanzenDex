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
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

const LABEL = "min-w-0 text-sm";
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
    <div className="text-sm tabular-nums">
      <Columns kind="terms" as="dl">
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
      </Columns>
    </div>
  );
}

/** A label with its control below it, 8 px apart. */
function Field(props: { label: string; children: React.ReactNode }) {
  return (
    <label className={LABEL}>
      <Stack dense as="span">
        {props.label}
        {props.children}
      </Stack>
    </label>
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
    <FormRoot onSubmit={submit} aria-label={ui("upkeep.formLabel", { name: item.name })}>
      <Stack>
        <Columns kind="pair">
          <Field label={ui("upkeep.sinceOptional")}>
            <DateField value={since} onChange={(e) => setSince(e.target.value)} />
          </Field>
          <Field label={ui("upkeep.intervalOptional")}>
            <Input
              inputMode="numeric"
              value={interval}
              suffix={ui("upkeep.days")}
              onChange={(e) => setInterval(e.target.value)}
            />
          </Field>
          <Field label={ui("upkeep.lifetimeOptional")}>
            <Input value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
          <Field label={ui("upkeep.source")}>
            <Input value={source} onChange={(e) => setSource(e.target.value)} />
          </Field>
        </Columns>
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
        <Button type="submit" size="touch" variant="secondary" disabled={props.actions.busy}>
          {ui("upkeep.save")}
        </Button>
      </Stack>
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
    <details className="text-sm">
      <DisclosureSummary>{ui("upkeep.summary")}</DisclosureSummary>
      <Stack>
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
      </Stack>
    </details>
  );
}
