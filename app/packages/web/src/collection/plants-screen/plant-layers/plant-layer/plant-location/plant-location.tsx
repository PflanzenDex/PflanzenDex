import type { LightLocation, SpecimenCard } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { LightNeedAction } from "@/light";
import type { ApiError } from "@/shared/data";
import { LocateControl } from "../../../../markers/locate/locate-control/locate-control";
import { Quiet } from "../../../../specimens/cards/parts/parts";
import { UNKNOWN, zoneText } from "../../../../specimens/model/text";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "./plant-location.de.json";

const t = texts(table);

/** A field value of the location: 16 px in the text colour (SG-TYPE-02), not a grey meta line. */
const FIELD = "text-base text-foreground";

/**
 * "Standort" (US-QS-23): the location and the light zone with where the zone comes from (unknown reads "unbekannt",
 * P-08), and the actions that change them: the own light zone (US-LIC-02) and the location, chosen from the own
 * locations (US-PHA-03). Without any location the control sends to the management (P-09). The quick actions of the page keep the
 * one filled button of the view ("Messen"), so the actions here are tinted (SG-BTN-02).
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
  // The select holds the location once, so the line stands only where there is no select (issue 1889, F-0042, Q14).
  const select = props.locations !== undefined && props.locations.length > 0 && props.onLocate;
  return (
    // Two sections, the light and the location, 24 px apart (SG-SHAPE-07, issue 3069).
    <PageSections>
      <Stack dense>
        {select ? null : (
          <Quiet className={FIELD}>{t("location", { value: card.location ?? UNKNOWN })}</Quiet>
        )}
        <Quiet className={FIELD}>{t("zone", { value: zoneText(card) })}</Quiet>
        {card.lightNeedUnknown ? (
          <ControlRow>
            <LightNeedAction
              speciesId={card.speciesId}
              speciesName={card.speciesName ?? card.name}
              tab="collection"
            />
          </ControlRow>
        ) : null}
        {props.onLightZone ? (
          <ControlRow>
            <Button
              type="button"
              variant="tinted"
              aria-label={t("zone.change.label", { name: card.name })}
              onClick={props.onLightZone}
            >
              {t("zone.change")}
            </Button>
          </ControlRow>
        ) : null}
      </Stack>
      {props.locations && props.onLocate ? (
        // The control brings margins of its own along; in this section only the 8 px of the column count.
        <div className="[&>*>*]:mt-0">
          <Stack dense>
            <LocateControl
              specimenName={card.name}
              locations={props.locations}
              current={card.location}
              plainLabel
              variant="tinted"
              busy={props.busy ?? false}
              onLocate={props.onLocate}
              onCreateLocation={props.onManage ?? (() => undefined)}
            />
          </Stack>
        </div>
      ) : null}
    </PageSections>
  );
}
