import type { ReactNode } from "react";
import type { GrowthTrend } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { growthLines } from "../../../measure/measurement-header/growth-text/growth-text";
import table from "../plant-growth.de.json";

const t = texts(table);

/**
 * Wachstum and trend against the own history only, never a species average (P-08, US-WAC-03); etiolated growth is no success.
 * The reason of an unknown growth takes a line of its own (Q-34). A known growth has "Trend: …" on a line of its own (no " · "
 * joins two facts, issue 2200); an unknown one has no trend line, only the etiolation text, which then stands alone.
 */
export function GrowthLines({ growth }: { growth: GrowthTrend }) {
  const lines = growthLines(growth);
  const known = lines.reason === null;
  return (
    // The rate, then the trend or the reason of an unknown growth, each on a line of its own (US-QS-23).
    <p className="text-sm text-muted-foreground">
      <MetaLine as="span">
        <span>{t("rate", { rate: lines.rate })}</span>
        {lines.reason !== null && <span className="basis-full">{lines.reason}</span>}
        {lines.trend !== null && (
          <span className="basis-full">
            {known ? t("trend", { trend: lines.trend }) : lines.trend}
          </span>
        )}
      </MetaLine>
    </p>
  );
}

/**
 * The place of the growth line, one text line high before there is something to read (DS-54) and as high as its content after:
 * no room is held for a longer reading, so a short one leaves no empty lines (SG-SHAPE-09, issue 3069). Where a host gives it
 * more room than its content needs (`GrowthLink`), the content stands in the middle.
 */
export function GrowthFrame({ children }: { children?: ReactNode }) {
  return <div className="flex min-h-5 min-w-0 flex-col justify-center">{children}</div>;
}
