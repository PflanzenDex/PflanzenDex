// The last watering and the last measurement beside their actions on a pot label (US-BES-17, owner answer Q-136, P-08, P-09):
// "noch nie" or "noch keine" where nothing is logged. The fertilizing line is `last-fertilized` (US-MON-09).
import { localToday, type MeasurementView, type WateringView } from "@pflanzendex/core";
import { useLastWatered } from "@/monitoring";
import { currentTimeZone } from "@/shared/data";
import { onDate, summaryDate, valueText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../pot-label-page.de.json";
import { StateLine, type StateRead } from "../state-line/state-line";

type Token = () => Promise<string | undefined>;
const ui = texts(table);
const today = () => localToday(new Date(), currentTimeZone());

export function LastWatered(props: { api: string; token: Token; specimenId: string }) {
  const read = useLastWatered(props.api, props.token, props.specimenId);
  const text = ({ lastWateredOn }: WateringView) =>
    lastWateredOn === null
      ? ui("neverWatered")
      : ui("lastWatered", { date: summaryDate(lastWateredOn, today()) });
  return <StateLine read={read} text={text} />;
}

export function LastMeasured({ read }: { read: StateRead<MeasurementView> }) {
  const text = ({ last }: MeasurementView) =>
    last
      ? ui("lastMeasured", { value: valueText(last.value), when: onDate(last.date, today()) })
      : ui("neverMeasured");
  return <StateLine read={read} text={text} />;
}
