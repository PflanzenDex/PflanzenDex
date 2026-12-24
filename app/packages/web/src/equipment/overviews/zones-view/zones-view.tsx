import type { LampLightView, ZoneEquipmentView } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";
import type { LampLightActions } from "../../lamp-light/lamp-light";
import { LimitSection } from "../../lamp-light/limit-section/limit-section";
import table from "../../equipment.de.json";
import { lampSections } from "./lamp-sections";
import { LampRow } from "./lamp-row/lamp-row";
import type { LampActions } from "./lamp-row/lamp-row.actions";
import { useRowActions } from "./lamp-row/use-row-actions";
import { ZoneSection, type Fill } from "./zone-section/zone-section";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";

const ui = texts(table);

export type { LampActions } from "./lamp-row/lamp-row.actions";

/**
 * The sheet "Lampen und Zonen" as one list (US-EQU-02, US-QS-32, issue 1939, F-0151, F-0152): first the lamps without a
 * light zone, then one section per zone with the lamps that light it and a plain add row, last the section "Prüfung" with
 * the limit of deviation. Each lamp shows once. After a saved state "Rückgängig" shows at the end of the row of "Zustand"
 * of its lamp for the undo window (`ChangeLine`, SG-FEED-03): the live region says it once, and the undo writes the state
 * from before through the same validating operation. Nothing is guessed for zones the app does not count (P-08).
 */
export function ZonesView(props: {
  view: ZoneEquipmentView;
  light: LampLightView;
  actions: LampActions;
  lightActions: LampLightActions;
  fill: Fill;
}) {
  const { view, actions } = props;
  const rowActions = useRowActions(actions);
  const sections = lampSections(view, props.light);
  if (sections.zones.length === 0 && sections.unassigned.length === 0) return null;
  const hasLamp = sections.unassigned.length > 0 || sections.zones.some((z) => z.lamps.length > 0);
  return (
    <PageSections>
      {sections.unassigned.length > 0 ? (
        <GroupedList free level={2} label={ui("zones.unassignedTitle")}>
          <p className="text-sm text-muted-foreground">{ui("zones.unassigned")}</p>
          <ul className={GROUP}>
            {sections.unassigned.map((p) => (
              <LampRow
                key={p.lamp.id}
                placed={p}
                zoneId=""
                zones={view.zones}
                actions={rowActions}
                lightActions={props.lightActions}
              />
            ))}
          </ul>
        </GroupedList>
      ) : null}
      {sections.zones.map((data) => (
        <ZoneSection
          key={data.zone.zoneId}
          data={data}
          zones={view.zones}
          actions={rowActions}
          lightActions={props.lightActions}
          fill={props.fill}
        />
      ))}
      {hasLamp ? (
        <LimitSection
          limit={props.light.limit}
          busy={props.lightActions.busy}
          onLimit={props.lightActions.onLimit}
        />
      ) : null}
    </PageSections>
  );
}
