import { zoneDerive, zoneLabel, type LightZone, type Species } from "@pflanzendex/core";
import { Select } from "@/shared/ui/select";
import { Label } from "@/shared/ui/label";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./zone-field.de.json";

const ui = texts(table);

/** The zone the species needs, derived live from its light demand (FR-BES-10); `null` = unknown (P-08). */
export const derivedZone = (species: Species, zones: readonly LightZone[]): LightZone | null => {
  const d = zoneDerive(
    {
      lightDemandLux: species.lightDemandLux,
      standardLevel: species.standardLevel,
      softLeaf: species.softLeaf,
    },
    zones,
  );
  return d.kind === "zone" ? d.zone : null;
};

/**
 * The light need field: the select with the derived value first. While the zones are missing, the reason and a retry
 * replace the whole block, so no empty list looks like a choice (US-ONB-01, issue 2098, P-10).
 */
export function ZoneField(props: {
  zones: readonly LightZone[] | null;
  derived: LightZone | null;
  zoneId: string;
  onZone: (id: string) => void;
  zonesError: string | null | undefined;
  onRetryZones: (() => void) | undefined;
  /** What the hint under the select says: where the value comes from, or that the species names none (Q-119). */
  hint: string;
}) {
  // The zones load again by themselves when the device is back online (useOwnZones, issue 2098): `ownOffline` keeps
  // RequestState from loading them a second time (US-QS-32).
  if (props.zonesError)
    return (
      <RequestState
        status="error"
        errorText={props.zonesError}
        onRetry={props.onRetryZones ?? (() => undefined)}
        ownOffline
      />
    );
  return (
    <>
      <Label htmlFor="first-plant-zone">{ui("zoneLabel")}</Label>
      <Select
        id="first-plant-zone"
        value={props.zoneId}
        disabled={props.zones === null}
        onChange={(e) => props.onZone(e.target.value)}
      >
        <option value="">
          {props.derived ? ui("derived", { name: zoneLabel(props.derived.name) }) : ui("unknown")}
        </option>
        {(props.zones ?? []).map((z) => (
          <option key={z.id} value={z.id}>
            {zoneLabel(z.name)}
          </option>
        ))}
      </Select>
      <p className="m-0 text-sm text-muted-foreground">{props.hint}</p>
    </>
  );
}
