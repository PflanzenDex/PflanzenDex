import { Leaf } from "lucide-react";
import type { Species } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  FactGrid,
  type Fact,
} from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { Tabs } from "@/shared/patterns/display/panels/tabs/tabs";
import { UNKNOWN, growthText, lux, dormancyPhase, difficultyText, levelText } from "../shared/text";
import table from "./profile-view.de.json";

const t = texts(table);

const known = (value: string | null | undefined): string | null => value ?? null;
const text = (value: string): string | null => (value === UNKNOWN ? null : value);

/** The short facts of the Steckbrief tab; `null` is unknown and folds into one line (P-08, P-10). */
function basics(species: Species): Fact[] {
  return [
    { label: t("fact.germanName"), value: known(species.germanName) },
    { label: t("fact.englishName"), value: known(species.englishName) },
    { label: t("fact.difficulty"), value: text(difficultyText(species.difficulty)) },
    { label: t("fact.zone"), value: text(levelText(species.standardLevel)) },
    { label: t("fact.lux"), value: text(lux(species.lightDemandLux)) },
    { label: t("fact.dormancy"), value: text(dormancyPhase(species)) },
    { label: t("fact.growth"), value: text(growthText(species.growthMeasure)) },
    { label: t("fact.location"), value: known(species.locationHint) },
  ];
}

function care(species: Species): Fact[] {
  return [
    { label: t("fact.watering"), value: known(species.wateringHint) },
    { label: t("fact.substrate"), value: known(species.substrate) },
    { label: t("fact.pruning"), value: known(species.pruning) },
    { label: t("fact.hacks"), value: known(species.growthHacks) },
    { label: t("fact.etiolation"), value: known(species.etiolationSigns) },
    { label: t("fact.success"), value: known(species.successCriteria) },
  ];
}

function origin(species: Species): Fact[] {
  // One form for the family: the German name, the scientific one in brackets (US-QS-32).
  const family =
    species.familyGerman && species.familyLatin
      ? `${species.familyGerman} (${species.familyLatin})`
      : species.familyGerman || species.familyLatin || null;
  return [
    { label: t("fact.family"), value: family },
    {
      label: t("fact.synonyms"),
      value: species.synonyms.length > 0 ? species.synonyms.join(", ") : null,
    },
    { label: t("fact.story"), value: known(species.botanicalStory) },
    { label: t("fact.source"), value: known(species.source) },
  ];
}

/** Photo slot of fixed size; species carry no photo yet (DM-BES-01), so it shows a neutral mark, never an invented image. */
export function PhotoSlot() {
  return (
    <span
      aria-hidden="true"
      className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground"
    >
      <Leaf className="size-6" />
    </span>
  );
}

/** The facts in three tabs: Steckbrief (grid), Pflege and Herkunft (one column, the texts are long). */
export function ProfileTabs({ species }: { species: Species }) {
  return (
    <Tabs
      className="flex min-w-0 flex-col"
      panelClassName="mt-1"
      wrap
      label={t("tabs.label")}
      tabs={[
        {
          value: "basics",
          label: t("tab.basics"),
          content: <FactGrid facts={basics(species)} />,
        },
        {
          value: "care",
          label: t("tab.care"),
          content: <FactGrid facts={care(species)} />,
        },
        {
          value: "origin",
          label: t("tab.origin"),
          content: <FactGrid facts={origin(species)} />,
        },
      ]}
    />
  );
}
