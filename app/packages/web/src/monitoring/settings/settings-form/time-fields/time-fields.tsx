import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Input } from "@/shared/ui/input";
import { FieldLegend, FieldSet } from "@/shared/ui/field.set";
import { Label } from "@/shared/ui/label";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../monitoring.de.json";

const ui = texts(table);

type TimeFieldsProps = {
  sendTime: string;
  quiet: readonly [string, string];
  days: string;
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
        onChange={(e) => props.onChange(e.target.value)}
      />
    </Stack>
  );
}

/** Time of the daily check, quiet hours and the days of an overdue measurement. */
export function TimeFields({ sendTime, quiet, days, on }: TimeFieldsProps) {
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
              onChange={(from) => on.quiet(from, quiet[1])}
            />
            <QuietHour
              id="quiet-to"
              label={ui("fields.to")}
              value={quiet[1]}
              onChange={(to) => on.quiet(quiet[0], to)}
            />
          </Columns>
          <p className="m-0 text-sm text-muted-foreground">{ui("fields.quietHint")}</p>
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
          onChange={(e) => on.days(e.target.value)}
        />
      </Stack>
    </>
  );
}
