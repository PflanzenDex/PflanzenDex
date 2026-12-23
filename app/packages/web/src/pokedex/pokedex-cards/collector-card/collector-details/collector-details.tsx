import type { CollectorCard as Card } from "@pflanzendex/core";
import { CardSection } from "@/shared/patterns/display/card/card-more/card-more";
import { Difficulty } from "@/shared/patterns/display/card/card-facts/card-facts";
import { FoldNext } from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Badge } from "@/shared/ui/badge";
import { SCIENTIFIC, germanNameOf } from "@/shared/species-name/species-name";
import { NBSP, UNKNOWN, numberText } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import table from "../collector-card.de.json";
import { CollectorPicture } from "../collector-picture/collector-picture";
import {
  appRarityFact,
  rarityFacts,
  ThreatenedNote,
  type CardFact,
} from "../rarity-note/rarity-note";
import { SourcesRow } from "../sources-row/sources-row";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);
const plural = plurals(table);

/** "28 Arten", "1 Art": the species of the genus according to the catalog. */
const speciesText = (count: number): string =>
  `${numberText(count)}${NBSP}${plural.word("genus.species", count)}`;

/** The facts of the card as label and value rows, each once; an unknown value is `null` (P-08). */
function facts(c: Card): CardFact[] {
  const genus = c.genusSpeciesCount;
  const { difficulty, lightZone } = c;
  return [
    { key: "genus", label: t("genus.label"), value: genus === null ? null : speciesText(genus) },
    {
      key: "difficulty",
      label: t("difficulty.label"),
      value: difficulty === null ? null : <Difficulty level={difficulty} named />,
    },
    { key: "lightZone", label: t("lightZone.label"), value: lightZone },
    ...rarityFacts(c.natureRarity),
    appRarityFact(c.appRarity),
    ...(c.specimenCount > 1
      ? [{ key: "plants", label: t("specimens.label"), value: numberText(c.specimenCount) }]
      : []),
  ];
}

/**
 * The facts as one group of rows (US-QS-32, SG-LIST-04, SG-SHAPE-06: no group inside a group). An unknown value says
 * "unbekannt" (P-08), and then the next step stands under the group (US-QS-24, P-09).
 */
function Facts({ card }: { card: Card }) {
  const all = facts(card);
  const unknown = all.some((f) => f.value === null);
  return (
    <GroupedList {...(unknown ? { footer: <FoldNext /> } : {})}>
      {all.map((f) => (
        <GroupedRow key={f.key} title={f.label} value={f.value ?? UNKNOWN} />
      ))}
    </GroupedList>
  );
}

/**
 * What "Mehr" opens on a collector card (US-POK-01, US-QS-15): the scientific name where the German name titles the page,
 * the photo of an uncaught species with its credit (its front shows the silhouette), the short text, the facts with the
 * rarity in nature and in PflanzenDéx, the note on a threatened species, the badge of a species-poor genus, and the section
 * "Quellen" (the sources of the text and the rarity; the credit of the picture stays under the picture, SG-PHOTO-03).
 */
export function CollectorDetails({ card: c }: { card: Card }) {
  const german = germanNameOf(c.species, c.germanName);
  return (
    <PageSections>
      {german !== null && <p className={cn("m-0 text-sm italic", SCIENTIFIC)}>{c.species}</p>}
      {c.state === "missing" && c.imageUrl !== null && (
        <CollectorPicture card={c} src={c.imageUrl} />
      )}
      <CardSection title={t("section.description")}>
        <p className="m-0 text-sm">{c.summary ?? t("noSummary")}</p>
      </CardSection>
      <CardSection title={t("section.attributes")}>
        <Stack>
          <Facts card={c} />
          <ThreatenedNote rarity={c.natureRarity} />
          {c.speciesPoor && (
            <Badge variant="outline" className="w-fit max-w-full whitespace-normal">
              {t("poor")}
            </Badge>
          )}
        </Stack>
      </CardSection>
      <SourcesRow card={c} />
    </PageSections>
  );
}
