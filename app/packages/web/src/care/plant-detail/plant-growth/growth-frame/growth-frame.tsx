import type { ReactNode } from "react";
import type { GrowthTrend } from "@pflanzendex/core";
import { NBSP, texts } from "@/shared/lib/text-rules/texts";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { growthLines } from "../../../measure/measurement-header/growth-text/growth-text";
import table from "../plant-growth.de.json";

const t = texts(table);

/**
 * Wachstum and trend against the own history only, never a species average (P-08, US-WAC-03); etiolated growth is no success.
 * The reason of an unknown growth takes a line of its own (Q-34). A known growth carries "Trend: …" after a dot; an unknown one
 * has no trend line, only the etiolation text, which then stands alone.
 */
export function GrowthLines({ growth }: { growth: GrowthTrend }) {
  const lines = growthLines(growth);
  const known = lines.reason === null;
  return (
    // One line (US-QS-23); it wraps only when the trend sentence needs more room, and the reason of an unknown growth takes its own line.
    <p className="text-sm text-muted-foreground">
      <MetaLine as="span">
        <span>{t("rate", { rate: lines.rate })}</span>
        {lines.reason !== null && <span className="basis-full">{lines.reason}</span>}
        {/* The dot sticks to the trend (US-QS-32): a line never ends with " ·" and the trend starts the next line. */}
        {lines.trend !== null && (
          <span>
            {known && <span aria-hidden="true">·{NBSP}</span>}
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
