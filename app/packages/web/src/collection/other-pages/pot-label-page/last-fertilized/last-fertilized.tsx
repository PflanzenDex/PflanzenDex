// The date of the latest fertilizing of a plant beside its action on a pot label (US-MON-09, P-08, P-09).
import { localToday, type FertilizingView } from "@pflanzendex/core";
import { loadLastFertilized } from "@/monitoring";
import { currentTimeZone, useRequest } from "@/shared/data";
import { summaryDate } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { StateLine } from "../quick-actions/state-line/state-line";
import table from "../pot-label-page.de.json";

type Token = () => Promise<string | undefined>;
const ui = texts(table);

export function LastFertilized(props: { api: string; token: Token; specimenId: string }) {
  const { api, token, specimenId } = props;
  const read = useRequest<FertilizingView>({
    queryKey: ["monitoring", "fertilizing", specimenId],
    token,
    load: (t) => loadLastFertilized(api, t, specimenId),
  });
  const text = ({ lastFertilizedOn }: FertilizingView) =>
    lastFertilizedOn === null
      ? ui("neverFertilized")
      : ui("lastFertilized", {
          date: summaryDate(lastFertilizedOn, localToday(new Date(), currentTimeZone())),
        });
  return <StateLine read={read} text={text} />;
}
