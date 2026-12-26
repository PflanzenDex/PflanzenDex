import { localToday, type LampLight, type ZoneCheck } from "@pflanzendex/core";
import { DataForm } from "./data-form/data-form";
import { MeasureForm } from "./measure-form/measure-form";
import { lux } from "./parse";
import type { MeasurementInput } from "../equipment-api";
import { currentTimeZone } from "@/shared/data";
import { dateText, keepTogether, onDate } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import table from "../equipment.de.json";
import { Columns } from "@/shared/patterns/layout/columns/columns";

const t = texts(table);

export interface LampLightActions {
  busy: boolean;
  onMeasure: (lamp: LampLight, input: MeasurementInput) => Promise<boolean>;
  onData: (lamp: LampLight, data: { powerW: number | null; luxStatement: number | null }) => void;
  onLimit: (percent: number | null) => void;
}

/**
 * Each fact of a lamp once (Q14, Q-105, issue 1939): the statement of the manufacturer, the measurement ("unbekannt" while
 * there is none) and the ceiling of the zone named as what it is. The power stands in the meta line of the row, and "Es gilt"
 * is gone: the measurement and the zone value say what applies (FR-LIC-06, P-08). The values stand first in the opened lamp,
 * above its two fields (owner decision 2026-12-22, issue 3119). They also stand while the light view does not know the lamp:
 * they read "unbekannt", so each row has its place from the first paint (SG-FEED-05); `zoned` keeps the one of the ceiling.
 * The measurement is a summary line: its date is relative up to 7 days, else "am TT.MM.JJJJ" (SG-FMT-01).
 */
export function LampValues({ lamp, zoned }: { lamp: LampLight | undefined; zoned: boolean }) {
  const last = lamp?.last;
  const maker = lamp?.manufacturerLux ?? null;
  const zone = lamp?.zone;
  const detail = last
    ? [
        last.distanceCm !== null
          ? keepTogether(t("light.distance", { cm: last.distanceCm }))
          : null,
        last.method,
      ].filter(Boolean)
    : [];
  const today = localToday(new Date(), currentTimeZone());
  const measured = last
    ? `${t("light.measuredOn", { lux: lux(last.lux), date: onDate(last.measuredOn, today) })}${detail.length ? ` (${detail.join(", ")})` : ""}`
    : t("light.unknown");
  return (
    <div className="text-sm tabular-nums">
      <Columns kind="terms" as="dl">
        <dt>{t("light.maker")}</dt>
        <dd className="m-0">{maker === null ? t("light.unknown") : lux(maker)}</dd>
        <dt>{t("light.measured")}</dt>
        <dd className="m-0">{measured}</dd>
        {zone || (!lamp && zoned) ? (
          <>
            <dt>{t("light.ceiling")}</dt>
            <dd className="m-0">{zone ? lux(zone.luxCeiling) : t("light.unknown")}</dd>
          </>
        ) : null}
      </Columns>
    </div>
  );
}

function History({ lamp }: { lamp: LampLight }) {
  if (lamp.measurements.length < 2) return null;
  return (
    <details className="text-sm">
      <DisclosureSummary>
        {t("light.history", { count: lamp.measurements.length })}
      </DisclosureSummary>
      <ul className="m-0 list-none p-0">
        {lamp.measurements.map((m) => (
          <li key={m.id}>
            {t("light.historyEntry", { date: dateText(m.measuredOn), lux: lux(m.lux) })}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** "Zone prüfen." (US-EQU-03): only against the limit the keeper set; it stands first in the opened lamp, above its values. */
export function CheckAlert({ check }: { check: ZoneCheck | null }) {
  if (check === null) return null;
  return (
    <p
      role="alert"
      className="rounded-lg border border-warning-border bg-warning p-3 text-warning-foreground"
    >
      <strong>{t("light.checkLead")}</strong> {check.text} <strong>{check.nextAction}</strong>
    </p>
  );
}

/**
 * What an opened lamp holds below its state and zone (US-EQU-03, FR-LIC-06): the history, the form to measure, and the
 * manufacturer's data to change. Nothing here is estimated (P-08).
 */
export function LampLightBody({ lamp, actions }: { lamp: LampLight; actions: LampLightActions }) {
  return (
    <>
      <History lamp={lamp} />
      <MeasureForm
        lampName={lamp.name}
        busy={actions.busy}
        onSend={(input) => actions.onMeasure(lamp, input)}
      />
      <details>
        <DisclosureSummary className="text-sm">{t("light.dataChange")}</DisclosureSummary>
        <DataForm
          lampName={lamp.name}
          powerW={lamp.powerW}
          luxStatement={lamp.manufacturerLux}
          busy={actions.busy}
          onSend={(data) => actions.onData(lamp, data)}
        />
      </details>
    </>
  );
}
