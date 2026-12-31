// What the warnings of US-VAR-08 say, with the source of every claim (P-08, FR-VAR-02). German texts users see; they live
// here once, so "Heute", the plant page and the AI daily status cannot disagree (P-02). Claim no more than the source.

/** A source of a warning text, shown with the day it was read. */
export interface WarningSource {
  /** Which claim it backs, in the words shown under the link. */
  readonly about: string;
  readonly name: string;
  readonly url: string;
  /** Calendar date `YYYY-MM-DD` of the retrieval. */
  readonly retrievedAt: string;
}

export interface SourcedText {
  readonly text: string;
  readonly source: WarningSource;
}

/** What is known about one risk: the risk and, only where a source names one, the next step. */
export interface RiskAdvice {
  readonly risk: SourcedText;
  readonly step: SourcedText | null;
}

export interface WarningAdvice {
  readonly greenLeaves: RiskAdvice;
  readonly whiteLeaf: RiskAdvice;
}

/** Said instead of a step when no source names one: nothing is made up (P-08). */
export const NO_KNOWN_STEP = "Ein belegter nächster Schritt ist nicht bekannt.";

const RETRIEVED = "2026-12-31";
const source = (about: string, name: string, url: string): WarningSource => ({
  about,
  name,
  url,
  retrievedAt: RETRIEVED,
});

/** The page speaks about trees and shrubs, so the step says it is general advice and names the shoot, not one leaf. */
const RHS = source(
  "Zu grünen Trieben",
  "Royal Horticultural Society (englisch)",
  "https://www.rhs.org.uk/problems/reversion",
);
const UF_IFAS = source(
  "Zum Risiko weißer Blätter",
  "University of Florida, UF/IFAS (englisch)",
  "https://blogs.ifas.ufl.edu/charlotteco/2023/05/03/variegation-sensation-variegated-plants/",
);
/** A collector's site, named as one (owner decision 2026-12-31). */
const COLLECTOR = source(
  "Zum Rat bei weißen Blättern",
  "Sammlerseite variegated.co (englisch)",
  "https://variegated.co/reversion/",
);

export const WARNING_ADVICE: WarningAdvice = {
  greenLeaves: {
    risk: {
      text: "Grün gewordene Triebe wachsen stärker und können mit der Zeit die Pflanze übernehmen.",
      source: RHS,
    },
    step: {
      text: "Schneide den grün gewordenen Trieb ganz heraus oder bis in Holz mit panaschierten Blättern zurück. Dieser Rat gilt allgemein für panaschierte Sträucher und Bäume, nicht speziell für diese Art.",
      source: RHS,
    },
  },
  whiteLeaf: {
    risk: {
      text: "Weiße Bereiche bilden kein Chlorophyll und brauchen die grünen Teile zum Überleben.",
      source: UF_IFAS,
    },
    step: {
      text: "Ein gesundes weißes Blatt kann bleiben. Bringt ein Trieb nur noch weiße Blätter, schneide ihn bis zu einem Knoten zurück, an dem er grün und weiß ist.",
      source: COLLECTOR,
    },
  },
};
