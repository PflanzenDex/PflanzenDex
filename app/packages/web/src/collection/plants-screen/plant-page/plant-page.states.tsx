import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { PlantLayerSkeleton } from "../plant-layers/plant-layer/plant-layer.skeleton";
import table from "./plant-page.de.json";
import type { usePlantRead } from "./use-plant-read";

const t = texts(table);

type Back = { label: string; onBack: () => void };

/** The code of the read that finds no plant of the keeper for an id: unknown, foreign or archived (the API answers 404). */
const PLANT_NOT_FOUND = "specimen.not_found";

/**
 * The page of a plant that is being read, or could not be read: its heading, its way back and the state (P-10, SG-NAV-09).
 * "Not found" is no failure to retry (unknown, foreign or archived, one answer for all, P-05): the plant is not there.
 */
export function UnreadPlant(props: {
  back: Back;
  direct: ReturnType<typeof usePlantRead>["direct"];
}) {
  const { direct } = props;
  if (direct.error?.code === PLANT_NOT_FOUND) return <MissingPlant back={props.back} />;
  return (
    <FullView title={t("title")} back={props.back}>
      <RequestState
        status={direct.status}
        {...(direct.error ? { errorText: refusalText(direct.error) } : {})}
        onRetry={direct.retry}
        skeleton={<PlantLayerSkeleton label={t("loading")} />}
      >
        {null}
      </RequestState>
    </FullView>
  );
}

/**
 * The page of an address that names no plant (an id that does not decode, or a well-formed id that no plant of the keeper has):
 * it keeps its address, says why and leads back (SG-NAV-09, P-09, P-10).
 */
export function MissingPlant(props: { back: Back }) {
  return (
    <FullView title={t("title")} back={props.back}>
      <EmptyState
        variant="error"
        level={2}
        title={t("notFound")}
        action={{ label: t("notFound.action"), onClick: props.back.onBack }}
      />
    </FullView>
  );
}
