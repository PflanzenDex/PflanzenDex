import { useCallback, useMemo } from "react";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { texts } from "@/shared/lib/text-rules/texts";
import { loadMeasurementView } from "../../shared/api/measurements-api";
import { GrowthFrame, GrowthLines } from "./growth-frame/growth-frame";
import { GrowthLineSkeleton } from "./plant-growth.skeleton";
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
        loadingFallback={<GrowthLineSkeleton label={loading} />}
        skeletonAtOnce
      >
        {(view) => <GrowthLines growth={view.growth} />}
      </LoadFrame>
    </GrowthFrame>
  );
}
