import { Leaf } from "lucide-react";
import type { ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { germanNameOf } from "@/shared/species-name/species-name";
import {
  FactGrid,
  type Fact,
} from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { Tabs } from "@/shared/patterns/display/panels/tabs/tabs";
import { UNKNOWN, growthText, lux } from "../shared/text";
import type { SpeciesView } from "../species-api";
import { CareTab } from "./care-tab/care-tab";
import { OriginTab } from "./origin-tab/origin-tab";
import type { SpeciesParts } from "./species-parts";
import table from "./profile-view.de.json";

const t = texts(table);

const known = (value: string | null | undefined): string | null => value ?? null;
const text = (value: string): string | null => (value === UNKNOWN ? null : value);

/** The short facts of the Steckbrief tab; an unknown one is a row with "unbekannt" (P-08, issue 1985). */
function basics(species: SpeciesView): Fact[] {
  return [
    { label: t("fact.germanName"), value: germanNameOf(species.latinName, species.germanName) },
    { label: t("fact.englishName"), value: known(species.englishName) },
    { label: t("fact.lux"), value: text(lux(species.lightDemandLux)) },
    { label: t("fact.growth"), value: text(growthText(species.growthMeasure)) },
    { label: t("fact.location"), value: known(species.locationHint) },
  ];
}

/** Photo slot of fixed size; species carry no photo yet (DM-BES-01), so it shows a neutral mark, never an invented image. */
export function PhotoSlot() {
  return (
    <span
      aria-hidden="true"
      data-photo-slot=""
      className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground"
    >
      <Leaf className="size-6" />
    </span>
  );
}

/** The facts in three tabs: Steckbrief, Pflege and Herkunft (one column, the texts are long). */
export function ProfileTabs(props: {
  species: SpeciesView;
  parts?: SpeciesParts | undefined;
  edit?: ReactNode;
  /** The tab that shows and how another is chosen, where the page keeps it in the address; else the tabs keep it. */
  shownTab?: { value: string; choose: (value: string) => void } | undefined;
}) {
  const { species, parts, edit, shownTab } = props;
  return (
    <Tabs
      {...(shownTab ? { value: shownTab.value, onValueChange: shownTab.choose } : {})}
      className="flex min-w-0 flex-col"
      wrap
      label={t("tabs.label")}
      tabs={[
        {
          value: "basics",
          label: t("tab.basics"),
          content: <FactGrid facts={basics(species)} unknownRows />,
        },
        {
          value: "care",
          label: t("tab.care"),
          content: <CareTab species={species} parts={parts} edit={edit} />,
        },
        {
          value: "origin",
          label: t("tab.origin"),
          content: <OriginTab species={species} parts={parts} />,
        },
      ]}
    />
  );
}
