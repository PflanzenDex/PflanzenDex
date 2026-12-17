import {
  DECISION_STATUS_REJECTED,
  PROPOSAL_STATUS_PROPOSAL,
  type SpeciesHit,
  type NameField,
} from "@pflanzendex/core";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { germanNameOf } from "@/shared/species-name/species-name";
import { familyOf, speciesLines, speciesText } from "@/shared/species-name/species-name.lines";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { badge } from "../../shared/text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../search-view.de.json";

const ui = texts(table);

/** Hits per page without a layout: three compact rows fit a 360 x 640 px screen with the search above (starting value, assumption; US-QS-21). With a layout the page takes the free height (issue 1029). */
export const HITS_PER_PAGE = 3;

const FOUND: Record<NameField, string> = {
  latin: ui("found.latin"),
  german: ui("found.german"),
  english: ui("found.english"),
  synonym: ui("found.synonym"),
};

/**
 * The parts of a row's meta line after the family: how it was found when that deviates (searching by the own Latin or German
 * name is self-evident), and the status of an own proposal or a rejected one (P-10: nothing disappears silently). The difficulty
 * is not on the row; it stays on the page of the species (owner decision 2026-12-15, F-0243).
 */
function facts(t: SpeciesHit): string[] {
  const found =
    t.hit && t.hit.field !== "latin" && t.hit.field !== "german"
      ? ui("hit.foundVia", { field: FOUND[t.hit.field], display: t.hit.display })
      : null;
  const status =
    t.reviewStatus === PROPOSAL_STATUS_PROPOSAL || t.reviewStatus === DECISION_STATUS_REJECTED
      ? badge(t)
      : null;
  return [found, status].filter((part): part is string => part !== null);
}

/**
 * One hit as an object row (US-QS-32, SG-LIST-03, SG-TYPE-08): the drawn placeholder (species carry no photo yet, so none is
 * invented, P-08), the German name, then the scientific name in italics, the family and the deviating facts on one meta line that
 * wraps between its parts, and the chevron. The focus ring of the row lies inside it, so the list that clips its rows keeps it.
 */
function Hit({ t, onOpen }: { t: SpeciesHit; onOpen: (id: string) => void }) {
  const extras = [familyOf(t.familyGerman, t.familyLatin), ...facts(t)];
  const { title, meta } = speciesLines(t.latinName, t.germanName, ...extras);
  // With a German name the visible text starts with it. The name of the row starts with the scientific name, the one name every
  // species has, and then holds the visible text whole, in its order (WCAG 2.5.3); the e2e steps find a species row by it. Without
  // a German name the scientific name is the title, and the content names the row.
  const label =
    germanNameOf(t.latinName, t.germanName) === null
      ? undefined
      : ui("hit.label", {
          scientific: t.latinName,
          named: speciesText(t.latinName, t.germanName, ...extras),
        });
  return <ObjectRow title={title} meta={meta} label={label} onClick={() => onOpen(t.id)} />;
}

/** A page of compact results (name, scientific name, family); the page is in the address (US-QS-21, US-QS-15). */
export function HitList(props: {
  hit: readonly SpeciesHit[];
  onOpen: (id: string) => void;
  /** A changed search text or filter starts at page 1. */
  resetKey: string;
}) {
  return (
    <ScrollEntries
      items={props.hit}
      pageSize={HITS_PER_PAGE}
      label={ui("hits.label")}
      resetKey={props.resetKey}
      getKey={(t) => t.id}
      listClassName={OBJECT_GROUP}
      renderItem={(t) => <Hit t={t} onOpen={props.onOpen} />}
    />
  );
}
