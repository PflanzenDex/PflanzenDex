import { texts } from "@/shared/lib/text-rules/texts";
import { familyLines } from "@/shared/species-name/species-name.lines";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import {
  FactGrid,
  type Fact,
} from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import type { SpeciesView } from "../../species-api";
import type { SpeciesParts } from "../species-parts";
import { sourceLines, storyOf, type SourceLine, type Story } from "./sources";
import table from "../profile-view.de.json";

const t = texts(table);

type SourceLink = SpeciesParts["sourceLink"];

/** "Quelle: <name>", linked where the source has an address and the app gives the link (F-0045). */
function SourceText({ line, link }: { line: SourceLine; link: SourceLink }) {
  return (
    <p>
      {t("source.label")} {line.href && link ? link(line.href, line.name) : line.name}
    </p>
  );
}

/** The story with its credit directly under it (US-POK-09). */
function storyValue(story: Story, link: SourceLink) {
  if (story.text === null || story.credit === null) return story.text;
  return (
    <Stack dense>
      <p>{story.text}</p>
      <SourceText line={story.credit} link={link} />
    </Stack>
  );
}

/** The family in the one form (issue 1985): the German name, the scientific one in italics on the line below. */
function familyValue(species: SpeciesView) {
  const { name, scientific } = familyLines(species.familyGerman, species.familyLatin);
  if (scientific === undefined) return name;
  return (
    <TextPair>
      <p className="m-0">{name}</p>
      <p className="m-0 text-muted-foreground">{scientific}</p>
    </TextPair>
  );
}

/**
 * Herkunft of the species page (US-POK-09, issue 1985): genus, family, synonyms and story, then one line per source. With no
 * source at all the source is a row with "unbekannt" (P-08).
 */
export function OriginTab({
  species,
  parts,
}: {
  species: SpeciesView;
  parts?: SpeciesParts | undefined;
}) {
  const story = storyOf(species);
  const lines = sourceLines(species, story.credit);
  const facts: Fact[] = [
    { label: t("fact.genus"), value: species.genus },
    { label: t("fact.family"), value: familyValue(species) },
    {
      label: t("fact.synonyms"),
      value: species.synonyms.length > 0 ? species.synonyms.join(", ") : null,
    },
    ...(story.shown
      ? [{ label: t("fact.story"), value: storyValue(story, parts?.sourceLink) }]
      : []),
    ...(lines.length === 0 && !story.credit ? [{ label: t("fact.source"), value: null }] : []),
  ];
  return (
    <Stack>
      <FactGrid facts={facts} unknownRows />
      {lines.length > 0 && (
        <Stack dense>
          {lines.map((line) => (
            <SourceText key={line.href ?? line.name} line={line} link={parts?.sourceLink} />
          ))}
        </Stack>
      )}
    </Stack>
  );
}
