import type { ReactNode, Ref } from "react";
import { zoneLabel, type SpecimenCard } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Quiet } from "../../../../specimens/cards/parts/parts";
import { Photo } from "../../../../specimens/cards/photo/photo";
import {
  Measurement,
  Provenance,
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
 * "Art: … · Status: …", with "Art" left out where the title already names the species (issue 1967, F-0196, Q14, M4, SG-LIST-07):
 * a plant under the name of its species ("Bogenhanf") and a plant with a name of its own whose title is composed with the species
 * ("Echte Aloe – Zweite"). An unknown species still reads "Art: unbekannt" (P-08).
 */
function factsLine(card: SpecimenCard): string {
  const status = t("overview.status", { status: STATUS_TEXT[card.status] });
  const named = card.speciesName === null || !plain(card.name).includes(plain(card.speciesName));
  if (!named) return status;
  return `${t("overview.species", { species: card.speciesName ?? UNKNOWN })} · ${status}`;
}

/**
 * "Überblick" (US-QS-23): fits the page without scroll on a phone. The chips and the calm note of the first plant, then the
 * latest photo as a thumbnail beside the last measurement and the line "Zuletzt gegossen" under it (`lastHost`, issues 3110
 * and 3124), the growth trend of the own history (a slot of `care`, P-08), the
 * open treatment, "Behandlung planen", the species and status line and the row "Notizen". The quick actions "Messen", "Gießen" and
 * "Foto" stand under the title of the page, above the tabs, not here (`QuickActions`, owner decision 2026-11-22, issue 2424).
 */
export function PlantOverview(props: {
  card: SpecimenCard;
  access: PhotoAccess;
  /** The calm note of the first plant (US-ONB-07), under the chips; it is absent most of the time and takes no place then. */
  note?: ReactNode;
  /** The growth trend; without it the overview says "unbekannt". */
  growth?: ReactNode;
  /** Recorded facts of other areas, read only (the repot facts); they stay while the area's keeper switch is off (US-ONB-09). */
  facts?: ReactNode;
  /** Receives the place for "Zuletzt gegossen" (`SlotContext.lastHost`); empty, with watering switched off, it takes no height (SG-SHAPE-09). */
  lastHost?: Ref<HTMLDivElement>;
  /** Opens the planning of a treatment (tab "Pflege"). */
  onTreat: () => void;
}) {
  const { card } = props;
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
            <div ref={props.lastHost} className="empty:hidden" />
          </TextPair>
        </div>
      </ControlRow>
      {/* Without a measurement "noch keine Messung" beside the photo says it all: no growth and no trend line repeats it (Q14). */}
      {card.lastMeasurement
        ? (props.growth ?? <Quiet>{t("overview.growth", { value: UNKNOWN })}</Quiet>)
        : null}
      <div className="text-sm">
        <Treatment card={card} />
      </div>
      {/* Recorded facts of other areas (the repot facts) stay here whether their keeper switch is on or off: facts stay, advice goes (P-12, US-ONB-09). */}
      {props.facts}
      {/* "Behandlung planen" acts in place (it selects the tab Pflege): a tinted button, no row with a chevron that would promise a view
          (SG-TOUCH-02, SG-BTN-01, m8). */}
      <ControlRow>
        <Button type="button" variant="tinted" onClick={props.onTreat}>
          {t("overview.treat")}
        </Button>
      </ControlRow>
      {/* The species and the status break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). The species
          stands only where the plant has a name of its own: under its species' name it would tell the title again (Q14). The
          state of the plant has no line of its own here: its quality is in the last measurement, its open treatment in the
          treatment line, and "Qualität: Behandeln" told the one as the other (issue 1889, F-0083, Q14). */}
      <Quiet>{metaParts(factsLine(card))}</Quiet>
      <Provenance value={card.provenance} />
      {/* "Notizen" pushes the page of the notes (US-BES-18): a neutral row with the chevron, the one row that opens a view
          (SG-BTN-01, SG-COLOR-02, SG-TOUCH-02). */}
      <GroupedList>
        <NotesRow />
      </GroupedList>
    </Stack>
  );
}
