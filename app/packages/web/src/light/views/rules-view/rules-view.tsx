import type { ReactNode } from "react";
import { classificationRules, zoneLabel } from "@pflanzendex/core";
import { withUnit } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import type { LightZone } from "../../shared/light-api/light-api";
import { MoreHelp } from "@/shared/ui/more-help";
import { useIsMd } from "@/shared/platform/browser/use-breakpoint";
import table from "./rules-view.de.json";

const t = texts(table);

/** The entries cut into pages of `size` (a page is one part of the rules). */
const pagesOf = <T,>(entries: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(entries.length / size) }, (_, i) =>
    entries.slice(i * size, (i + 1) * size),
  );

const H2 = "text-base font-semibold";
const H3 = "text-base font-semibold";

/** A list of the rules: its entries 8px apart, set in under its heading; the list itself has no markers. */
function Indented({ children }: { children: ReactNode }) {
  return (
    <div className="pl-5">
      <Stack as="ul" dense>
        {children}
      </Stack>
    </div>
  );
}

/**
 * The reach of a zone as its meta line: "bis 1.500 Lux · PPFD 36 µmol/m²/s" (US-QS-32, SG-FMT-02). The thousands are
 * grouped and the unit is kept with its number; an unknown PPFD reads "PPFD unbekannt" (P-08).
 */
function zoneMeta(z: LightZone): string {
  const lux = t("zone.lux", { value: withUnit(z.luxCeiling, t("unit.lux")) });
  const ppfd =
    z.ppfd === null
      ? t("zone.ppfdUnknown")
      : t("zone.ppfd", { value: withUnit(z.ppfd, t("unit.ppfd")) });
  return `${lux} · ${ppfd}`;
}

// US-LIC-04: reference on levels, indicators and warning signs. The collection table is the overview above (US-LIC-03).
// Three parts, one per page (US-QS-19): the zone table, the indicators and the warning signs.
/** The parts of the rules, one per page: the zone table, the help with the indicators, the warning signs (US-QS-19). */
function rulePartsFor(zones: readonly LightZone[], size: number): ReactNode[] {
  const rules = classificationRules();
  const sorted = [...zones].sort((a, b) => a.sortOrder - b.sortOrder);
  const { promoteFromPercent, stayBelowGapPercent } = rules.thresholds;
  const zonePages: ReactNode[] =
    sorted.length === 0
      ? [
          <p key="empty" className="text-sm text-muted-foreground">
            {t("zones.empty")}
          </p>,
        ]
      : pagesOf(sorted, size).map((page, i) => (
          // One zone is one row: its name once, its reach in the meta line (US-QS-32).
          <GroupedList key={`zones-${i}`} label={t("zones.label")} level={3}>
            {page.map((z) => (
              <GroupedRow key={z.id} title={zoneLabel(z.name)} meta={zoneMeta(z)} />
            ))}
          </GroupedList>
        ));
  const warningPages = pagesOf(rules.warnings, size);
  return [
    ...zonePages,
    <Stack key="indicators">
      <MoreHelp
        more={t("indicators.more", { promote: promoteFromPercent, gap: stayBelowGapPercent })}
      >
        {t("indicators.lowest")}
      </MoreHelp>
      <h3 className={H3}>{t("indicators.heading")}</h3>
      <Indented>
        {rules.indicators.map((i) => (
          <li key={i.key}>{i.text}</li>
        ))}
      </Indented>
    </Stack>,
    ...warningPages.map((page, i) => (
      <Stack key={`warnings-${i}`}>
        <h3 className={H3}>{t("warnings.heading")}</h3>
        <Indented>
          {page.map((w) => (
            <li key={w.key}>
              {w.sign}. {w.action}
            </li>
          ))}
        </Indented>
      </Stack>
    )),
  ];
}

export function RulesView({ zones }: { zones: readonly LightZone[] }) {
  const md = useIsMd();
  // Phones: two zones and two warning signs a page, so each page fits a layer at 360 x 640 (US-QS-19).
  const parts = rulePartsFor(zones, md ? 6 : 2);
  return (
    <section aria-labelledby="rules" className="min-w-0">
      <Stack>
        <h2 id="rules" className={H2}>
          {t("heading")}
        </h2>
        <ScrollEntries
          items={parts}
          pageSize={1}
          label={t("parts.label")}
          getKey={(_, i) => i}
          renderItem={(part) => part}
        />
      </Stack>
    </section>
  );
}
