import { useId, useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { FormRoot } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { DateField } from "@/shared/ui/input.date-field";
import { isHandedDate } from "@/shared/ui/input.date-schema";
import type { EquipmentRow } from "../../../equipment-api";
import type { MaintenanceInput } from "../../../upkeep-api";
import { wholeNumber } from "../../../lamp-light/parse";
import { texts } from "@/shared/lib/text-rules/texts";
import { groupNumber } from "@/shared/lib/text-rules/typed-number";
import table from "../../../equipment.de.json";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

const LABEL = "min-w-0 text-sm";

export interface MaintenanceActions {
  busy: boolean;
  onSave: (item: EquipmentRow, input: MaintenanceInput) => void;
  onChecked: (item: EquipmentRow, checkedOn: string) => void;
}

const blank = (text: string): string | null => text.trim() || null;

/** What to fix, and at which field it stands (SG-FORM-01). */
type Problem = { field: "interval" | "source"; text: string };

/** Builds the input from the form fields, or names what to fix. */
function toInput(f: Record<"since" | "interval" | "value" | "source", string>) {
  const interval = wholeNumber(f.interval);
  if (Number.isNaN(interval) || (interval !== null && (interval < 1 || interval > 3650)))
    return { problem: { field: "interval", text: ui("upkeep.intervalProblem") } as Problem };
  const value = blank(f.value);
  const source = blank(f.source);
  if ((value === null) !== (source === null))
    return { problem: { field: "source", text: ui("upkeep.lifetimeProblem") } as Problem };
  const input: MaintenanceInput = {
    inOperationSince: blank(f.since),
    checkIntervalDays: interval,
    lifetimeValue: value,
    lifetimeSource: source,
  };
  return { input };
}

/** A label with its control below it, 8 px apart, and below that what to fix in it (DS-38). */
function Field(props: {
  label: string;
  error?: { id: string; text: string } | undefined;
  children: React.ReactNode;
}) {
  return (
    <Stack dense>
      <label className={LABEL}>
        <Stack dense as="span">
          {props.label}
          {props.children}
        </Stack>
      </label>
      {props.error ? (
        <p id={props.error.id} role="alert" className="m-0 text-sm text-destructive">
          {props.error.text}
        </p>
      ) : null}
    </Stack>
  );
}

/** The state of a field with a problem: the message below it and the attributes that tie the two. */
function useProblem(problem: Problem | null, field: Problem["field"]) {
  const id = useId();
  const text = problem?.field === field ? problem.text : null;
  return {
    error: text === null ? undefined : { id, text },
    input: text === null ? {} : { invalid: true, "aria-describedby": id },
  };
}

const WHOLE_NUMBER = { inputMode: "numeric", grouped: true } as const;

/** The form of operation and maintenance. A lifetime needs its source and the other way round, so the source field comes with the first of the two. */
export function MaintenanceForm(props: { item: EquipmentRow; actions: MaintenanceActions }) {
  const { item } = props;
  const [since, setSince] = useState(item.inOperationSince ?? "");
  const [interval, setInterval] = useState(groupNumber(item.checkIntervalDays?.toString() ?? ""));
  const [value, setValue] = useState(item.lifetimeValue ?? "");
  const [source, setSource] = useState(item.lifetimeSource ?? "");
  const [problem, setProblem] = useState<Problem | null>(null);
  const atInterval = useProblem(problem, "interval");
  const atSource = useProblem(problem, "source");
  const intervalRef = useRef<HTMLInputElement>(null);
  const sourceRef = useRef<HTMLInputElement>(null);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    // A typed text that is no day: its field shows the message on leaving it (US-QS-32), nothing is saved.
    if (!isHandedDate(since)) return;
    const checked = toInput({ since, interval, value, source });
    if (checked.problem) {
      (checked.problem.field === "interval" ? intervalRef : sourceRef).current?.focus();
      return setProblem(checked.problem);
    }
    setProblem(null);
    props.actions.onSave(item, checked.input);
  };
  return (
    <FormRoot onSubmit={submit} aria-label={ui("upkeep.formLabel", { name: item.name })}>
      <Stack>
        <Columns kind="fields">
          <Field label={ui("upkeep.sinceOptional")}>
            <DateField value={since} onChange={(e) => setSince(e.target.value)} />
          </Field>
          <Field label={ui("upkeep.intervalOptional")} error={atInterval.error}>
            <Input
              ref={intervalRef}
              {...atInterval.input}
              {...WHOLE_NUMBER}
              value={interval}
              suffix={ui("upkeep.days")}
              onChange={(e) => setInterval(e.target.value)}
            />
          </Field>
          <Field label={ui("upkeep.lifetimeOptional")}>
            <Input value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
          {value.trim() || source ? (
            <Field label={ui("upkeep.source")} error={atSource.error}>
              <Input
                ref={sourceRef}
                {...atSource.input}
                value={source}
                onChange={(e) => setSource(e.target.value)}
              />
            </Field>
          ) : null}
        </Columns>
        <Button type="submit" size="touch" variant="secondary" blocked={props.actions.busy}>
          {ui("upkeep.save")}
        </Button>
      </Stack>
    </FormRoot>
  );
}
