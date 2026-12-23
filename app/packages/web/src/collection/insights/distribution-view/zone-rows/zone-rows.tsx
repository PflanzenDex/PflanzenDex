import type { CSSProperties } from "react";
import { zoneLabel, type Distribution, type ZoneCount } from "@pflanzendex/core";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  UNCOUNTED_LIST,
  zoneListAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import table from "./zone-rows.de.json";

const t = texts(table);

/**
 * A thin line under the name, neutral for every zone and also for the thinnest: green marks an action or a selection only
 * (SG-COLOR-01), and a thin zone is no deviation to look at (SG-COLOR-04). The words "am leersten" carry the meaning of the
 * thinnest zone (DS-38, SG-COLOR-05); the line is decoration, so it has no name of its own.
 */
const TRACK = "block h-1 w-full overflow-hidden rounded-full bg-border";
const BAR = "block h-full w-[calc(var(--value)*1%)] rounded-full bg-muted-foreground";

const specimens = (count: number) =>
  t(count === 1 ? "specimens.one" : "specimens.other", { count });

/**
 * A row that holds plants opens their list in the Sammlung and replaces the entry of the sheet, so Back lands on the plants
 * (SG-NAV-05). A row of 0 has no list to open, so it is no link and shows no chevron (SG-TOUCH-02).
 */
const opens = (count: number, to: string) =>
  count > 0 ? { to, linkState: pushedState(), replace: true } : {};

/** One row per adult zone: its name, the count at the trailing edge and, for the thinnest zones, the words "am leersten". */
export function ZoneRows({ distribution }: { distribution: Distribution }) {
  const thin = new Set(distribution.thinnest.map((z) => z.id));
  const highest = Math.max(1, ...distribution.zones.map((z) => z.count));
  return (
    <ul aria-label={t("zones.label")} className={GROUP}>
      {distribution.zones.map(({ zone, count }) => (
        <GroupedRow
          key={zone.id}
          title={zoneLabel(zone.name)}
          trailing={specimens(count)}
          meta={
            <TextPair as="span">
              {thin.has(zone.id) && <strong className="font-semibold">{t("thinnest")}</strong>}
              <span aria-hidden="true" className={TRACK}>
                <span
                  data-bar=""
                  className={BAR}
                  style={{ "--value": (count / highest) * 100 } as CSSProperties}
                />
              </span>
            </TextPair>
          }
          {...opens(count, zoneListAddress(zone.id))}
        />
      ))}
    </ul>
  );
}

/**
 * What the comparison leaves out, set apart from it (Q-88, US-LIC-05): the cutting light, its own row that is never "am
 * leersten", and the plants that no zone counts as one row with a list behind it (P-10). The count of the cutting light
 * stands under its name, not beside it: the name "Zone 1 · Stecklingslicht" is wider than the room that a count of two digits
 * leaves it at 360 px, and it keeps its one line (FX-41.7, issue 1917).
 */
export function ApartRows(props: { cutting: ZoneCount | null; uncounted: number }) {
  const { cutting, uncounted } = props;
  return (
    <ul aria-label={t("apart.label")} className={GROUP}>
      {cutting && (
        <GroupedRow
          title={zoneLabel(cutting.zone.name)}
          meta={specimens(cutting.count)}
          {...opens(cutting.count, zoneListAddress(cutting.zone.id))}
        />
      )}
      {uncounted > 0 && (
        <GroupedRow
          title={t(uncounted === 1 ? "uncounted.one" : "uncounted.other", { count: uncounted })}
          {...opens(uncounted, zoneListAddress(UNCOUNTED_LIST))}
        />
      )}
    </ul>
  );
}
