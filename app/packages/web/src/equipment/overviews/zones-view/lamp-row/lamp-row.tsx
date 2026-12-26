import type { ZoneEquipment } from "@pflanzendex/core";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { Badge } from "@/shared/ui/badge";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { texts } from "@/shared/lib/text-rules/texts";
import { DEFECTIVE_STATUS, STATUS_LABELS } from "../../../labels";
import table from "../../../equipment.de.json";
import {
  CheckAlert,
  LampLightBody,
  LampValues,
  type LampLightActions,
} from "../../../lamp-light/lamp-light";
import type { PlacedLamp } from "../lamp-sections";
import type { LampRowActions } from "./lamp-row.actions";
import { LampControls } from "./lamp-controls/lamp-controls";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const ui = texts(table);

/** The line under the name: the power, "Leistung unbekannt" while it is not known (SG-STATE-06, P-08). */
function powerLine(power: number | null): string {
  if (power === null) return ui("lamp.powerUnknown");
  return ui("lamp.power", { power: power.toLocaleString("de-DE", { maximumFractionDigits: 1 }) });
}

/**
 * One lamp, once, as a row of the section of its zone (US-QS-32, issue 1939, F-0151, Q14): name and power in the row, a
 * defective lamp with the amber badge (SG-COLOR-04); the row opens in place with the light values first, then the state and
 * the zone, then the history and the forms to measure and to change the manufacturer's data (owner decision 2026-12-22,
 * issue 3119). A lamp whose zone is to check opens by itself.
 */
export function LampRow(props: {
  placed: PlacedLamp;
  zoneId: string;
  zones: readonly ZoneEquipment[];
  actions: LampRowActions;
  lightActions: LampLightActions;
}) {
  const { lamp, light } = props.placed;
  return (
    <li className={HAIRLINE}>
      <details className="min-w-0" open={light?.check ? true : undefined}>
        <DisclosureSummary className="rounded-none px-4 py-3 focus-visible:ring-inset">
          {/* The text wraps in its own block, so the chevron keeps the first line at 200 % text (SG-ICON-01). */}
          <span className="min-w-0 flex-1">
            <TextPair as="span">
              <MetaLine as="span">
                <span className="text-base [overflow-wrap:anywhere]">{lamp.name}</span>
                {lamp.status === DEFECTIVE_STATUS ? (
                  <Badge variant="warning">{STATUS_LABELS.defective}</Badge>
                ) : null}
              </MetaLine>
              <span className="text-sm text-muted-foreground">
                {metaParts(powerLine(light?.powerW ?? null))}
              </span>
            </TextPair>
          </span>
        </DisclosureSummary>
        <div className="px-4 pb-3 pt-1">
          <Stack>
            <CheckAlert check={light?.check ?? null} />
            <LampValues lamp={light} zoned={props.zoneId !== ""} />
            <LampControls
              lamp={lamp}
              zoneId={props.zoneId}
              zones={props.zones}
              actions={props.actions}
            />
            {light ? <LampLightBody lamp={light} actions={props.lightActions} /> : null}
          </Stack>
        </div>
      </details>
    </li>
  );
}
