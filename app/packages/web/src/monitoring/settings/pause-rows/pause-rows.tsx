import { REMINDER_OCCASIONS, type ReminderOccasion } from "@pflanzendex/core";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { DateField } from "@/shared/ui/input.date-field";
import { FieldLegend, FieldSet } from "@/shared/ui/field.set";
import { Label } from "@/shared/ui/label";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import { currentTimeZone } from "../../../shared/data";
import table from "../../monitoring.de.json";
import { addDays, localToday } from "./pause";

const ui = texts(table);

export type Paused = Readonly<Partial<Record<ReminderOccasion, string>>>;

export const OCCASION_TEXT: Record<ReminderOccasion, string> = {
  phase: ui("occasion.phase"),
  treatment: ui("occasion.treatment"),
  measurement: ui("occasion.measurement"),
  watering: ui("occasion.watering"),
  swap: ui("occasion.swap"),
  friends: ui("occasion.friends"),
  equipment: ui("occasion.equipment"),
};

/** `paused` with the pause of `o` set to `until`, or removed when `until` is empty. */
export const withPause = (paused: Paused, o: ReminderOccasion, until: string): Paused => {
  if (until !== "") return { ...paused, [o]: until };
  return Object.fromEntries(Object.entries(paused).filter(([k]) => k !== o));
};

/** One row of "Erinnerungen aussetzen": a date, "Eine Woche" and, while paused, "Pause beenden". */
export function PauseRow(props: {
  occasion: ReminderOccasion;
  until: string;
  onChange: (o: ReminderOccasion, until: string) => void;
}) {
  const { occasion: o, until } = props;
  const id = `pause-${o}`;
  return (
    <ControlRow align="bottom">
      <Stack dense>
        <Label htmlFor={id}>{ui("pause.until", { occasion: OCCASION_TEXT[o] })}</Label>
        <DateField id={id} value={until} onChange={(e) => props.onChange(o, e.target.value)} />
      </Stack>
      <Button
        type="button"
        variant="tinted"
        size="sm"
        aria-label={ui("pause.weekLabel", { occasion: OCCASION_TEXT[o] })}
        onClick={() => props.onChange(o, addDays(localToday(currentTimeZone()), 7))}
      >
        {ui("pause.week")}
      </Button>
      {until !== "" && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={ui("pause.endLabel", { occasion: OCCASION_TEXT[o] })}
          onClick={() => props.onChange(o, "")}
        >
          {ui("pause.end")}
        </Button>
      )}
    </ControlRow>
  );
}

/** Occasions per page of the pause layer (starting value, assumption; US-QS-15). */
const PAUSE_PAGE = 2;

/** All occasions as rows of one group, in pages of whole rows inside the layer (US-QS-15). */
export function PauseRows(props: {
  paused: Paused;
  onChange: (o: ReminderOccasion, until: string) => void;
}) {
  return (
    <FieldSet>
      <FieldLegend srOnly>{ui("pause.legend")}</FieldLegend>
      <p className="m-0 text-sm text-muted-foreground">{ui("pause.intro")}</p>
      <ScrollEntries
        items={REMINDER_OCCASIONS}
        pageSize={PAUSE_PAGE}
        label={ui("pause.list")}
        getKey={(o) => o}
        renderItem={(o) => (
          <PauseRow occasion={o} until={props.paused[o] ?? ""} onChange={props.onChange} />
        )}
      />
    </FieldSet>
  );
}
