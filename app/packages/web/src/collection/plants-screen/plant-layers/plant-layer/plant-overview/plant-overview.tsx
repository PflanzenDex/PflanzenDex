import type { ReactNode } from "react";
import { zoneLabel, type SpecimenCard } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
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

/** The facts of the chips that a tab can leave out because it states them itself (Q14: each fact once per view). */
const FACTS = ["zone", "location"] as const;
type Fact = (typeof FACTS)[number];

/**
 * Light zone, location and the open treatment as text chips (P-08: unknown reads as such). A long chip wraps inside its
 * pill, so the row keeps the "Mehr" button inside the window at 200 % text (NFR-13, issue 1228).
 */
export function Chips({ card, omit = [] }: { card: SpecimenCard; omit?: readonly Fact[] }) {
  const shown = (fact: Fact) => !omit.includes(fact);
  // Without a chip left (the tab names zone and location itself, and no treatment is open) no empty list stands there.
  if (omit.length >= FACTS.length && !card.treatment) return null;
  return (
    <ul aria-label={t("chips.label")} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {shown("zone") ? (
        <li>
          <Badge variant="outline" className="whitespace-normal">
            {card.lightZone ? zoneLabel(card.lightZone) : t("chips.zoneUnknown")}
          </Badge>
        </li>
      ) : null}
      {shown("location") ? (
        <li>
          <Badge variant="outline" className="whitespace-normal">
            {card.location ?? t("chips.locationUnknown")}
          </Badge>
        </li>
      ) : null}
      {card.treatment ? (
        <li>
          <Badge variant="warning" className="whitespace-normal">
            {t("chips.treatment")}
          </Badge>
        </li>
      ) : null}
    </ul>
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
 * "Überblick" (US-QS-23): fits the layer without scroll on a phone. The latest photo as a thumbnail beside the last
 * measurement, the growth trend of the own history (a slot of `care`, P-08), the state and the open treatment; "Behandeln" and
 * "Notizen" are neutral rows with the chevron. The quick actions "Messen", "Gießen" and "Foto" stand under the title of the layer, not here
 * (`QuickActions`, owner decision 2026-11-22, issue 2424), and so does the result of "Gießen", in a line under the row (issue 2536): the "Art · Status" line below is a plain line again.
 */
export function PlantOverview(props: {
  card: SpecimenCard;
  access: PhotoAccess;
  /** The growth trend; without it the overview says "unbekannt". */
  growth?: ReactNode;
  /** Recorded facts of other areas, read only (the repot facts); they stay while the area's keeper switch is off (US-ONB-09). */
  facts?: ReactNode;
  /** Opens the planning of a treatment (tab "Pflege"). */
  onTreat: () => void;
}) {
  const { card } = props;
  return (
    // The column is exactly as wide as the layer (NFR-13): an `auto` track would grow to the widest row at 200 % text.
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      {/* The last measurement sits beside the photo; when its longest word no longer fits there, it moves below the photo. */}
      <div className="flex flex-wrap gap-3">
        <Photo card={card} access={props.access} compact />
        <div className="grid min-w-min flex-1 content-start gap-1 text-sm">
          <Measurement card={card} />
        </div>
      </div>
      {/* Without a measurement "noch keine Messung" beside the photo says it all: no growth and no trend line repeats it (Q14). */}
      {card.lastMeasurement
        ? (props.growth ?? <Quiet>{t("overview.growth", { value: UNKNOWN })}</Quiet>)
        : null}
      <div className="grid gap-1.5 text-sm">
        <Treatment card={card} />
      </div>
      {/* Recorded facts of other areas (the repot facts) stay here whether their keeper switch is on or off: facts stay, advice goes (P-12, US-ONB-09). */}
      {props.facts}
      {/* "Behandeln" acts in place (it selects the tab Pflege): a tinted button, no row with a chevron that would promise a view
          (SG-TOUCH-02, SG-BTN-01, m8). */}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="tinted" onClick={props.onTreat}>
          {t("overview.treat")}
        </Button>
      </div>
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
    </div>
  );
}
