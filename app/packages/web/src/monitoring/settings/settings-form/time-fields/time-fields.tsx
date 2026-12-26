import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Input } from "@/shared/ui/input";
import { FieldLegend, FieldSet } from "@/shared/ui/field.set";
import { Label } from "@/shared/ui/label";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../monitoring.de.json";

const ui = texts(table);

/** A refused input and the field it stands at (SG-FORM-05). */
export type TimeProblem = { readonly field: "quiet" | "days"; readonly text: string };

const QUIET_PROBLEM = "quiet-problem";
const DAYS_PROBLEM = "measurement-days-problem";

type TimeFieldsProps = {
  sendTime: string;
  quiet: readonly [string, string];
  days: string;
  /** The refused input of the last try; it is said at its field. */
  problem: TimeProblem | null;
  on: {
    sendTime: (v: string) => void;
    quiet: (from: string, to: string) => void;
    days: (v: string) => void;
  };
};

/** One end of the quiet hours; both may stay empty (SG-FORM-01). */
function QuietHour(props: {
  id: string;
  label: string;
  value: string;
  /** The quiet hours are refused: the field is marked and points at the complaint below the pair. */
  refused: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Stack dense>
      <Label htmlFor={props.id} optional>
        {props.label}
      </Label>
      <Input
        id={props.id}
        type="time"
        value={props.value}
        invalid={props.refused}
        aria-describedby={props.refused ? QUIET_PROBLEM : undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </Stack>
  );
}

/** The complaint at the field it belongs to; the field keeps its value (SG-FORM-05). */
function Complaint(props: { id: string; text: string }) {
  return (
    <p id={props.id} role="alert" className="m-0 text-sm font-semibold text-destructive">
      {props.text}
    </p>
  );
}

/** Time of the daily check, quiet hours and the days of an overdue measurement. */
export function TimeFields({ sendTime, quiet, days, problem, on }: TimeFieldsProps) {
  const quietRefused = problem?.field === "quiet";
  const daysRefused = problem?.field === "days";
  return (
    <>
      <Stack dense>
        <Label htmlFor="reminder-time">{ui("fields.time")}</Label>
        <Input
          id="reminder-time"
          type="time"
          value={sendTime}
          required
          onChange={(e) => on.sendTime(e.target.value)}
          aria-describedby="reminder-time-hint"
        />
        <p id="reminder-time-hint" className="m-0 text-sm text-muted-foreground">
          {ui("fields.timeHint")}
        </p>
      </Stack>
      <FieldSet>
        <FieldLegend variant="label">{ui("fields.quiet")}</FieldLegend>
        <Stack dense>
          <Columns kind="pair">
            <QuietHour
              id="quiet-from"
              label={ui("fields.from")}
              value={quiet[0]}
              refused={quietRefused}
              onChange={(from) => on.quiet(from, quiet[1])}
            />
            <QuietHour
              id="quiet-to"
              label={ui("fields.to")}
              value={quiet[1]}
              refused={quietRefused}
              onChange={(to) => on.quiet(quiet[0], to)}
            />
          </Columns>
          <p className="m-0 text-sm text-muted-foreground">{ui("fields.quietHint")}</p>
          {quietRefused && <Complaint id={QUIET_PROBLEM} text={problem.text} />}
        </Stack>
      </FieldSet>
      <Stack dense>
        <Label htmlFor="measurement-days">{ui("fields.days")}</Label>
        <Input
          id="measurement-days"
          inputMode="numeric"
          autoComplete="off"
          suffix={ui("fields.daysUnit")}
          value={days}
          invalid={daysRefused}
          aria-describedby={daysRefused ? DAYS_PROBLEM : undefined}
          onChange={(e) => on.days(e.target.value)}
        />
        {daysRefused && <Complaint id={DAYS_PROBLEM} text={problem.text} />}
      </Stack>
    </>
  );
}
