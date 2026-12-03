import type { LightLocation, SpecimenCard } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { LightNeedAction } from "@/light";
import type { ApiError } from "@/shared/data";
import { LocateControl } from "../../../../markers/locate/locate-control/locate-control";
import { Actions, Quiet } from "../../../../specimens/cards/parts/parts";
import { UNKNOWN, zoneText } from "../../../../specimens/model/text";

/** A field value of the location: 16 px in the text colour (SG-TYPE-02), not a grey meta line. */
const FIELD = "text-base text-foreground";

/**
 * "Standort" (US-QS-23): the location and the light zone with where the zone comes from (unknown reads "unbekannt",
 * P-08), and the actions that change them: the own light zone (US-LIC-02) and the location, chosen from the own
 * locations (US-PHA-03). Without any location the control sends to the management (P-09).
 */
export function PlantLocation(props: {
  card: SpecimenCard;
  locations?: readonly LightLocation[] | undefined;
  busy?: boolean;
  onLocate?: ((locationId: string, success: string) => Promise<ApiError | null>) | undefined;
  onLightZone?: (() => void) | undefined;
  onManage?: (() => void) | undefined;
}) {
  const { card } = props;
  return (
    <div className="grid gap-2">
      <Quiet className={FIELD}>Standort: {card.location ?? UNKNOWN}</Quiet>
      <Quiet className={FIELD}>Lichtzone: {zoneText(card)}</Quiet>
      {card.lightNeedUnknown ? (
        <Actions>
          <LightNeedAction
            speciesId={card.speciesId}
            speciesName={card.speciesName ?? card.name}
            tab="collection"
          />
        </Actions>
      ) : null}
      {props.onLightZone ? (
        <Actions>
          <Button
            type="button"
            variant="tinted"
            aria-label={`Lichtzone ändern: ${card.name}`}
            onClick={props.onLightZone}
          >
            Lichtzone ändern
          </Button>
        </Actions>
      ) : null}
      {props.locations && props.onLocate ? (
        <LocateControl
          specimenName={card.name}
          locations={props.locations}
          busy={props.busy ?? false}
          onLocate={props.onLocate}
          onCreateLocation={props.onManage ?? (() => undefined)}
        />
      ) : null}
    </div>
  );
}
