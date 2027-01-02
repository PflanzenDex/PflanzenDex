import type { PhRange, Sourced, SubstrateComponent } from "@pflanzendex/core";
import { numberText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  SourceLinks,
  type LinkedSource,
} from "@/shared/patterns/elements/source-links/source-links";
import { FactGrid } from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import table from "../substrate-view.de.json";

const t = texts(table);

const phText = ({ min, max }: PhRange): string =>
  min === max ? numberText(min) : t("ph.range", { min: numberText(min), max: numberText(max) });

/** The four properties of a component (DM-SUB-01), each with its value as text; `null` is unknown (P-08). */
function propertiesOf(component: SubstrateComponent | undefined) {
  const { drainage, waterHolding, ph, breakdown } = component ?? {};
  return [
    {
      label: t("property.drainage"),
      source: drainage,
      value: drainage ? t(`level.${drainage.value}`) : null,
    },
    {
      label: t("property.water"),
      source: waterHolding,
      value: waterHolding ? t(`level.${waterHolding.value}`) : null,
    },
    { label: t("property.ph"), source: ph, value: ph ? phText(ph.value) : null },
    {
      label: t("property.breakdown"),
      source: breakdown,
      value: breakdown ? t(`breakdown.${breakdown.value}`) : null,
    },
  ];
}

/** Who states it is named by the host of the address, which the catalog stores (`http` or `https`). */
const hostOf = (url: string): string =>
  url.replace(/^https?:\/\/(?:www\.)?/, "").split("/")[0] ?? url;

const sourceOf = (about: string, source: Sourced<unknown>): LinkedSource => ({
  about,
  name: hostOf(source.sourceUrl),
  url: source.sourceUrl,
  retrievedAt: source.sourceDate,
});

/**
 * The properties of a component and where each of them is stated, with the day it was read (US-SUB-01, FR-SUB-02). A
 * property without a source says "unbekannt" (P-08); the keeper's own component has none.
 */
export function ComponentFacts(props: { component: SubstrateComponent | undefined }) {
  const properties = propertiesOf(props.component);
  return (
    <>
      <FactGrid unknownRows facts={properties.map(({ label, value }) => ({ label, value }))} />
      <SourceLinks
        sources={properties.flatMap(({ label, source }) =>
          source ? [sourceOf(label, source)] : [],
        )}
      />
    </>
  );
}
