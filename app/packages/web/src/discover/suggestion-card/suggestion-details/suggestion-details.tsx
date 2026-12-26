import type { Suggestion } from "@pflanzendex/core";
import { WikipediaSource } from "@/pokedex";
import { CardSection } from "@/shared/patterns/display/card/card-more/card-more";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { TextList } from "@/shared/patterns/layout/text-list/text-list";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { texts } from "@/shared/lib/text-rules/texts";
import { ScientificLine } from "@/shared/species-name/species-name";
import { AttributeSources, attributeRows } from "../attribute-view/attribute-view";
import table from "../../discover.de.json";

const t = texts(table);

/**
 * The Wikipedia text keeps the language it was stored in. Where that is known, `lang` tells a screen reader to switch the
 * voice (WCAG 3.1.2) and a visible hint names a foreign language; where it is unknown no language is claimed (P-08). The
 * credit of the text stands beside it (the credit of the picture stands under the picture, SG-PHOTO-03).
 */
function Description({ s }: { s: Suggestion }) {
  if (s.summary === null) return <p className="m-0 text-base">{t("card.noSummary")}</p>;
  return (
    <>
      {s.summaryLanguage === "en" && (
        <p className="m-0 text-sm text-muted-foreground">{t("card.foreignLanguage")}</p>
      )}
      <p
        {...(s.summaryLanguage === null ? {} : { lang: s.summaryLanguage })}
        className="m-0 text-base"
      >
        {s.summary}
      </p>
      <WikipediaSource
        label={t("card.textCredit")}
        sourceUrl={s.sourceUrl}
        shown
        className="inline-flex min-h-11 items-center text-muted-foreground"
      />
    </>
  );
}

/** The attributes of DM-ENT-01; a value the catalog does not know reads "unbekannt" (P-08, FR-ENT-04). */
function Attributes({ s }: { s: Suggestion }) {
  return (
    <div className="text-sm">
      <Columns kind="facts" as="dl">
        {attributeRows(s.attributes).map(([name, value]) => (
          <TextPair key={name}>
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="m-0 text-base">{value}</dd>
          </TextPair>
        ))}
      </Columns>
    </div>
  );
}

/**
 * What "Mehr" opens on a suggestion card (US-QS-15, US-ENT-01): the description with the credit of its
 * text, the attributes of DM-ENT-01, the reasons the card appears and, where a known attribute has a source, its sources
 * (US-ENT-09). The sheet scrolls; the front of the card keeps only the facts that decide the swipe.
 */
export function SuggestionDetails({ s }: { s: Suggestion }) {
  const sources = s.attributeSources ?? [];
  return (
    <PageSections>
      <ScientificLine scientific={s.species} german={s.germanName} />
      <CardSection title={t("card.section.description")}>
        <Description s={s} />
      </CardSection>
      <CardSection title={t("card.section.attributes")}>
        <Attributes s={s} />
      </CardSection>
      <CardSection title={t("card.section.reasons")}>
        <div className="text-sm">
          <TextList kind="bulleted">
            {s.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </TextList>
        </div>
      </CardSection>
      {sources.length > 0 && (
        <CardSection title={t("card.section.sources")}>
          <AttributeSources sources={sources} />
        </CardSection>
      )}
    </PageSections>
  );
}
