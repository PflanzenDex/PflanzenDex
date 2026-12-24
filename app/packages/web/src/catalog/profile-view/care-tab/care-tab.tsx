import type { ReactNode } from "react";
import type { Species } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  FactGrid,
  isUnknown,
  type Fact,
} from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { UNKNOWN, difficultyText, dormancyPhase, levelText } from "../../shared/text";
import type { SpeciesParts } from "../species-parts";
import table from "../profile-view.de.json";

const t = texts(table);

const known = (value: string | null | undefined): string | null => value ?? null;
const text = (value: string): string | null => (value === UNKNOWN ? null : value);

/** Light zone and dormancy as the catalog knows them; the keeper's care profile may override both (US-BES-09). */
function zoneAndDormancy(species: Species): Fact[] {
  return [
    { label: t("fact.zone"), value: text(levelText(species.standardLevel)) },
    { label: t("fact.dormancy"), value: text(dormancyPhase(species)) },
  ];
}

function careFacts(species: Species): Fact[] {
  return [
    { label: t("fact.difficulty"), value: text(difficultyText(species.difficulty)) },
    { label: t("fact.watering"), value: known(species.wateringHint) },
    { label: t("fact.substrate"), value: known(species.substrate) },
    { label: t("fact.pruning"), value: known(species.pruning) },
    { label: t("fact.hacks"), value: known(species.growthHacks) },
    { label: t("fact.etiolation"), value: known(species.etiolationSigns) },
    { label: t("fact.success"), value: known(species.successCriteria) },
  ];
}

/**
 * The care part of the species page (US-BES-09, issue 1985): the values that apply, then the one action. While nothing is
 * known, one line stands for the values (P-08). The app's part shows the keeper's own values where a care profile has them.
 */
export function CareTab(props: {
  species: Species;
  parts?: SpeciesParts | undefined;
  edit?: ReactNode;
}) {
  const { species, parts, edit } = props;
  const catalog = careFacts(species);
  const nothing = <p>{t("care.nothing")}</p>;
  if (parts?.care) return <>{parts.care(species, { catalog, edit, nothing })}</>;
  const facts = [...zoneAndDormancy(species), ...catalog];
  return (
    <Stack>
      {facts.every((f) => isUnknown(f.value)) ? nothing : <FactGrid facts={facts} unknownRows />}
      {edit}
    </Stack>
  );
}
