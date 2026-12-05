import type { ReactNode } from "react";
import { zoneLabel, type SpecimenCard } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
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
import { tileState } from "../../../rows/plant-tile/plant-tile";
import table from "../../plant-layers.de.json";
import { NotesRow } from "../plant-notes/plant-notes";

const t = texts(table);

/**
 * Light zone, location and the open treatment as text chips (P-08: unknown reads as such). A long chip wraps inside its
 * pill, so the row keeps the "Mehr" button inside the window at 200 % text (NFR-13, issue 1228).
 */
export function Chips({ card }: { card: SpecimenCard }) {
  return (
    <ul aria-label={t("chips.label")} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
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
    </ul>
  );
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
  /** Opens the planning of a treatment (tab "Pflege"). */
  onTreat: () => void;
}) {
  const { card } = props;
  const state = tileState(card);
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
      {props.growth ?? <Quiet>{t("overview.trend", { value: UNKNOWN })}</Quiet>}
      <div className="grid gap-1.5 text-sm">
        <Treatment card={card} />
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
        <p>
          {t("overview.state")} <strong data-attention={state.attention}>{state.text}</strong>
        </p>
        {/* The species and the status break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
        <Quiet>
          {metaParts(
            `${t("overview.species", { species: card.speciesName ?? UNKNOWN })} · ${t("overview.status", { status: STATUS_TEXT[card.status] })}`,
          )}
        </Quiet>
      </div>
      <Provenance value={card.provenance} />
      {/* The two ways on are neutral rows with the chevron: "Behandeln" selects the tab "Pflege", "Notizen" pushes the page of the
          notes (US-BES-18). A row that opens something is not a button (SG-BTN-01, SG-COLOR-02, SG-TOUCH-02). */}
      <GroupedList>
        <GroupedRow onClick={props.onTreat} title={t("overview.treat")} />
        <NotesRow />
      </GroupedList>
    </div>
  );
}
