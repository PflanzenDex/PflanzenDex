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
      <div className="flex flex-col gap-1">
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
      </div>
      <FieldSet className="gap-2">
        <FieldLegend variant="label" className="mb-1">
          {ui("fields.quiet")}
        </FieldLegend>
        <div className="flex flex-wrap gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="quiet-from">{ui("fields.from")}</Label>
            <Input
              id="quiet-from"
              type="time"
              value={quiet[0]}
              onChange={(e) => on.quiet(e.target.value, quiet[1])}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="quiet-to">{ui("fields.to")}</Label>
            <Input
              id="quiet-to"
              type="time"
              value={quiet[1]}
              onChange={(e) => on.quiet(quiet[0], e.target.value)}
            />
          </div>
        </div>
        <p className="m-0 text-sm text-muted-foreground">{ui("fields.quietHint")}</p>
      </FieldSet>
      <div className="flex flex-col gap-1">
        <Label htmlFor="measurement-days">{ui("fields.days")}</Label>
        <Input
          id="measurement-days"
          inputMode="numeric"
          autoComplete="off"
          value={days}
          onChange={(e) => on.days(e.target.value)}
        />
      </div>
    </>
  );
}
