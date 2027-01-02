import type { ReactNode, Ref } from "react";
import { zoneLabel, type SpecimenCard } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { plantNameText } from "@/shared/species-name/species-name";
import { FormerNames } from "@/shared/species-name/species-name.former";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import {
  isUnknown,
  type Fact,
} from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { Quiet } from "../../../../specimens/cards/parts/parts";
import { Photo } from "../../../../specimens/cards/photo/photo";
import {
  Measurement,
  provenanceText,
  STATUS_TEXT,
  Treatment,
} from "../../../../specimens/cards/specimen-card/specimen-card";
import { UNKNOWN } from "../../../../specimens/model/text";
import table from "../../plant-layers.de.json";
import { NotesRow } from "../plant-notes/plant-notes";

const t = texts(table);

/**
 * Light zone, location and the open treatment as text chips (P-08: unknown reads as such), the first block of "Überblick"
 * (SG-SHEET-08, issue 3069). A long chip wraps inside its pill, so it stays inside the window at 200 % text (NFR-13,
 * issue 1228).
 */
function Chips({ card }: { card: SpecimenCard }) {
  return (
    <ControlRow as="ul" label={t("chips.label")}>
      <li>
        <Badge variant="outline" className="whitespace-normal">
          {card.lightZone ? zoneLabel(card.lightZone) : t("chips.zoneUnknown")}
        </Badge>
      </li>
      <li>
        <Badge variant="outline" className="whitespace-normal">
          {card.location ?? t("chips.locationUnknown")}
        </Badge>
      </li>
      {card.treatment ? (
        <li>
          <Badge variant="warning" className="whitespace-normal">
            {t("chips.treatment")}
          </Badge>
        </li>
      ) : null}
    </ControlRow>
  );
}

/** A name for the comparison of the title and the species: no case, no runs of spaces. */
const plain = (text: string): string => text.replace(/\s+/gu, " ").trim().toLowerCase();

/**
 * The row "Art", left out where the title already names the species (issue 1967, F-0196, Q14, M4, SG-LIST-07): a plant under the
 * name of its species ("Bogenhanf") and a plant with a name of its own whose title is composed with the species ("Echte Aloe –
 * Zweite"). An unknown species still has its row, which reads "unbekannt" (P-08).
 */
function speciesRows(card: SpecimenCard): Fact[] {
  const named = card.speciesName === null || !plain(card.name).includes(plain(card.speciesName));
  const value = card.speciesName && plantNameText(card.speciesName, card.speciesLatinName);
  return named ? [{ label: t("facts.species"), value }] : [];
}

/**
 * The facts of the plant as one grouped list of label and value rows (issue 2200, SG-LIST-12): the open treatment, the recorded facts of
 * other areas (the repot facts), the species, the state and, for a received plant, from whom and when. The state of the plant
 * has no row of its own beside these: its quality is in the last measurement, its open treatment in the row "Behandlung", and
 * "Qualität: Behandeln" told the one as the other (issue 1889, F-0083, Q14). A row whose value was never recorded reads
 * "unbekannt" (P-08). The species and the status come before the recorded facts, so they stay above the fold of a phone
 * (US-QS-23).
 */
function Facts({ card, recorded }: { card: SpecimenCard; recorded: readonly Fact[] }) {
  const received = card.provenance
    ? [{ label: t("facts.received"), value: provenanceText(card.provenance) }]
    : [];
  const facts: Fact[] = [
    { label: t("facts.treatment"), value: <Treatment card={card} /> },
    ...speciesRows(card),
    { label: t("facts.status"), value: STATUS_TEXT[card.status] },
    ...recorded,
    ...received,
  ];
  return (
    <GroupedList>
      {facts.map((f) => (
        <GroupedRow key={f.label} title={f.label} value={isUnknown(f.value) ? UNKNOWN : f.value} />
      ))}
    </GroupedList>
  );
}

/**
 * "Überblick" (US-QS-23): fits the page without scroll on a phone. The chips and the calm note of the first plant, then the
 * latest photo as a thumbnail beside the last measurement, the growth since the first reading where there is one (`since`,
 * US-ACH-05) and the line "Zuletzt gegossen" under them (`lastHost`, issues 3110 and 3124), the growth trend of the own history (a slot of `care`, P-08), the
 * group of facts (`Facts`), "Behandlung planen" and the row "Notizen". The quick actions "Messen", "Gießen" and "Foto" stand
 * under the title of the page, above the tabs, not here (`QuickActions`, owner decision 2026-11-22, issue 2424).
 */
export function PlantOverview(props: {
  card: SpecimenCard;
  access: PhotoAccess;
  /** The calm note of the first plant (US-ONB-07), under the chips; it is absent most of the time and takes no place then. */
  note?: ReactNode;
  /** The growth trend; without it the overview says "unbekannt". */
  growth?: ReactNode;
  /** "N cm gewachsen seit <Datum>" directly under the last measurement (US-ACH-05); it is shown only with a measurement. */
  since?: ReactNode;
  /**
   * Recorded facts of other areas, read only (the repot facts): the slot hands their rows to `show`, which draws the one group
   * of facts with them in it. They stay while the area's keeper switch is off, because facts stay and advice goes (P-12,
   * US-ONB-09).
   */
  facts?: (show: (recorded: readonly Fact[]) => ReactNode) => ReactNode;
  /** Receives the place for "Zuletzt gegossen" (`SlotContext.lastHost`); empty, with watering switched off, it takes no height (SG-SHAPE-09). */
  lastHost?: Ref<HTMLDivElement>;
  /** Opens the planning of a treatment (tab "Pflege"). */
  onTreat: () => void;
}) {
  const { card } = props;
  const show = (recorded: readonly Fact[]) => <Facts card={card} recorded={recorded} />;
  return (
    // The column is exactly as wide as the layer (NFR-13): a `Stack` stretches its blocks and lets them shrink (`min-w-0`).
    <Stack>
      <Chips card={card} />
      {props.note}
      {/* The last measurement sits beside the photo; when its longest word no longer fits there, it moves below the photo. */}
      <ControlRow align="top">
        <Photo card={card} access={props.access} compact />
        <div className="min-w-min flex-1 text-sm">
          <TextPair>
            <Measurement card={card} />
            {card.lastMeasurement ? props.since : null}
            <div ref={props.lastHost} className="empty:hidden" />
          </TextPair>
        </div>
      </ControlRow>
      {/* Without a measurement "noch keine Messung" beside the photo says it all: no growth and no trend line repeats it (Q14). */}
      {card.lastMeasurement
        ? (props.growth ?? <Quiet>{t("overview.growth", { value: UNKNOWN })}</Quiet>)
        : null}
      {props.facts ? props.facts(show) : show([])}
      <FormerNames names={card.formerNames} />
      {/* "Behandlung planen" acts in place (it selects the tab Pflege): a tinted button, no row with a chevron that would promise a view
          (SG-TOUCH-02, SG-BTN-01, m8). */}
      <ControlRow>
        <Button type="button" variant="tinted" onClick={props.onTreat}>
          {t("overview.treat")}
        </Button>
      </ControlRow>
      {/* "Notizen" pushes the page of the notes (US-BES-18): a neutral row with the chevron, the one row that opens a view
          (SG-BTN-01, SG-COLOR-02, SG-TOUCH-02). */}
      <GroupedList>
        <NotesRow />
      </GroupedList>
    </Stack>
  );
}
