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
            <Stack dense>
              <Label htmlFor="quiet-from">{ui("fields.from")}</Label>
              <Input
                id="quiet-from"
                type="time"
                value={quiet[0]}
                onChange={(e) => on.quiet(e.target.value, quiet[1])}
              />
            </Stack>
            <Stack dense>
              <Label htmlFor="quiet-to">{ui("fields.to")}</Label>
              <Input
                id="quiet-to"
                type="time"
                value={quiet[1]}
                onChange={(e) => on.quiet(quiet[0], e.target.value)}
              />
            </Stack>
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
          value={days}
          onChange={(e) => on.days(e.target.value)}
        />
      </Stack>
    </>
  );
}
