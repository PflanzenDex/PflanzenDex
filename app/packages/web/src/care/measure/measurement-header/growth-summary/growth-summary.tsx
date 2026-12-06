import type { GrowthTrend } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { growthLines } from "./growth-text";
import table from "./growth-summary.de.json";

const t = texts(table);

/**
 * Wachstum and trend against the own history (US-WAC-03); never against a species average (P-08). An unknown growth says so
 * with its one reason line and shows no trend line (US-QS-32, Q-34).
 */
export function GrowthSummary({ growth }: { growth: GrowthTrend }) {
  const lines = growthLines(growth);
  return (
    <>
      <div>
        <dt className="font-semibold">{t("growth")}</dt>
        <dd className="m-0 mt-0.5 text-muted-foreground">{lines.rate}</dd>
        {lines.reason !== null && <dd className="m-0 text-muted-foreground">{lines.reason}</dd>}
      </div>
      {lines.trend !== null && (
        <div>
          <dt className="font-semibold">{t("trend")}</dt>
          <dd className="m-0 mt-0.5 text-muted-foreground">{lines.trend}</dd>
        </div>
      )}
    </>
  );
}
