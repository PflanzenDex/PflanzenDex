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
    { label: "Deutscher Name", value: known(species.germanName) },
    { label: "Englischer Name", value: known(species.englishName) },
    { label: "Schwierigkeit", value: text(difficultyText(species.difficulty)) },
    { label: "Standard-Lichtzone", value: text(levelText(species.standardLevel)) },
    { label: "Lichtbedarf", value: text(lux(species.lightDemandLux)) },
    { label: "Ruhephase", value: text(dormancyPhase(species)) },
    { label: "Wachstumsmaß", value: text(growthText(species.growthMeasure)) },
    { label: "Standort-Hinweis", value: known(species.locationHint) },
  ];
}

function care(species: Species): Fact[] {
  return [
    { label: "Gießhinweis", value: known(species.wateringHint) },
    { label: "Substrat", value: known(species.substrate) },
    { label: "Rückschnitt", value: known(species.pruning) },
    { label: "Wuchs-Hacks", value: known(species.growthHacks) },
    { label: "Vergeilungsanzeichen", value: known(species.etiolationSigns) },
    { label: "Erfolgskriterien", value: known(species.successCriteria) },
  ];
}

function origin(species: Species): Fact[] {
  // One form for the family: the German name, the scientific one in brackets (US-QS-32).
  const family =
    species.familyGerman && species.familyLatin
      ? `${species.familyGerman} (${species.familyLatin})`
      : species.familyGerman || species.familyLatin || null;
  return [
    { label: "Familie", value: family },
    { label: "Synonyme", value: species.synonyms.length > 0 ? species.synonyms.join(", ") : null },
    { label: "Botanische Story", value: known(species.botanicalStory) },
    { label: "Quelle", value: known(species.source) },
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
          label: "Steckbrief",
          content: <FactGrid facts={basics(species)} />,
        },
        {
          value: "care",
          label: "Pflege",
          content: <FactGrid facts={care(species)} />,
        },
        {
          value: "origin",
          label: "Herkunft",
          content: <FactGrid facts={origin(species)} />,
        },
      ]}
    />
  );
}
