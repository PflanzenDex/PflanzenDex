import { useCallback, useMemo } from "react";
import { growthSinceText, useGrowthMoments } from "@/achievements";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { texts } from "@/shared/lib/text-rules/texts";
import { loadMeasurementView } from "../../shared/api/measurements-api";
import { GrowthFrame, GrowthLines } from "./growth-frame/growth-frame";
import table from "./plant-growth.de.json";

type Token = () => Promise<string | undefined>;

const t = texts(table);

/**
 * The growth trend of one plant for the overview of the plant layer (US-QS-23). It shares the data of the measure page,
 * so a new measurement shows here at once; it says that it loads, and why it failed with a way to retry (P-10). The line
 * holds one text line while it loads and is as high as its reading after (`GrowthFrame`, US-QS-32, SG-SHAPE-09).
 */
export function PlantGrowth(props: { api: string; token: Token; specimenId: string }) {
  const { api, token, specimenId } = props;
  const key = useMemo(() => ["care", "measurements", specimenId], [specimenId]);
  const load = useCallback(
    (accessToken: string) => loadMeasurementView(api, accessToken, specimenId),
    [api, specimenId],
  );
  const loading = t("loading");
  return (
    <GrowthFrame>
      <LoadFrame
        queryKey={key}
        token={token}
        load={load}
        loadingText={loading}
        loadingStatus={
          <p role="status" className="text-sm text-muted-foreground">
            {loading}
          </p>
        }
      >
        {(view) => <GrowthLines growth={view.growth} />}
      </LoadFrame>
    </GrowthFrame>
  );
}

/**
 * "N cm seit <Datum>" under "Letzte Messung" on the overview of the plant page (US-ACH-05): the computation and the words of
 * the announcement after a save (P-01), as plain text, because the sheet "Messen" already says it (no live region). Only a
 * current answer shows: a copy from before a write never stands beside the new value. While a newer answer is on its way,
 * a line that had a figure keeps its place, so nothing moves (DS-54); unknown, no growth, calm mode, a failed read and no
 * network take no room (P-08, SG-SHAPE-09). It lives in the chunk of the growth trend, so both are asked for at once.
 */
export function PlantGrowthSince(props: { api: string; token: Token; specimenId: string }) {
  const moments = useGrowthMoments(props.api, props.token, props.specimenId);
  const figure = growthSinceText(moments);
  if (figure === null || (moments?.stale && !moments.refreshing)) return null;
  if (moments?.stale) return <p aria-hidden="true">{"\u00a0"}</p>;
  return <p>{figure}</p>;
}
