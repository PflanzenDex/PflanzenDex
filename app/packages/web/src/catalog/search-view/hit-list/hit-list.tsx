import {
  DECISION_STATUS_REJECTED,
  PROPOSAL_STATUS_PROPOSAL,
  type SpeciesHit,
  type NameField,
} from "@pflanzendex/core";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { walkRowId } from "@/shared/patterns/navigation/walk/walk-order";
import { familyOf, speciesLines } from "@/shared/species-name/species-name.lines";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import type { EntriesPaging } from "@/shared/patterns/responsive/entry-list/paging/paging";
import { badge } from "../../shared/text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../search-view.de.json";

const ui = texts(table);

/** Hits asked for past the loaded ones in one step (the server part decides how many arrive, FR-BES-24). */
const HITS_PER_PAGE = 3;

const FOUND: Record<Exclude<NameField, "trade">, string> = {
  latin: ui("found.latin"),
  german: ui("found.german"),
  english: ui("found.english"),
  synonym: ui("found.synonym"),
};

/**
 * How a hit was found, when that deviates: searching by the own Latin or German name is self-evident. A trade name of a
 * cultivar is another name the plant is sold as, not a synonym (US-VAR-01).
 */
function foundBy(hit: SpeciesHit["hit"]): string | null {
  if (!hit || hit.field === "latin" || hit.field === "german") return null;
  if (hit.field === "trade") return ui("hit.soldAs", { display: hit.display });
  return ui("hit.foundVia", { field: FOUND[hit.field], display: hit.display });
}

/**
 * The parts of a row's meta line after the family: how it was found when that deviates, and the status of an own proposal or
 * a rejected one (P-10: nothing disappears silently). The difficulty is not on the row; it stays on the page of the species
 * (owner decision 2026-12-15, F-0243).
 */
function facts(t: SpeciesHit): string[] {
  const status =
    t.reviewStatus === PROPOSAL_STATUS_PROPOSAL || t.reviewStatus === DECISION_STATUS_REJECTED
      ? badge(t)
      : null;
  return [foundBy(t.hit), status].filter((part): part is string => part !== null);
}

/**
 * One hit as an object row (US-QS-32, SG-LIST-03, SG-TYPE-08): the drawn placeholder (species carry no photo yet, so none is
 * invented, P-08), the German name, then the scientific name in italics, the family and the deviating facts on one meta line that
 * wraps between its parts, and the chevron. The focus ring of the row lies inside it, so the list that clips its rows keeps it.
 */
function Hit({ t, onOpen }: { t: SpeciesHit; onOpen: (id: string) => void }) {
  const { title, meta } = speciesLines(
    t.latinName,
    t.germanName,
    familyOf(t.familyGerman, t.familyLatin),
    ...facts(t),
  );
  // The id of the row: a Back from a walk through the species gives the last shown one the focus (US-QS-34).
  return <ObjectRow id={walkRowId(t.id)} title={title} meta={meta} onClick={() => onOpen(t.id)} />;
}

/**
 * The parts of the hits that the server still holds (FR-BES-24): `available` says that a next part follows the loaded
 * hits, `loading` that it is on its way, `failure` (the German text of the refusal) that it failed, and the loaded hits
 * stay on screen then (P-10).
 */
export type MoreHits = {
  available: boolean;
  loading: boolean;
  failure?: string | undefined;
  onMore: () => void;
  onRetry: () => void;
};

/**
 * The paging of the list for `ScrollEntries`. The server counts no hits (no count over the whole catalog, NFR-12), so
 * the total is not invented (P-08): while a part follows, the list is told of one entry past the loaded ones, which asks for
 * the next part as the end comes near and shows no end marker; when no part follows, the loaded hits are the whole list
 * and the marker names their true count.
 */
function pagingOf(more: MoreHits, loaded: number): EntriesPaging {
  return {
    total: more.available ? loaded + 1 : loaded,
    loading: more.loading,
    ...(more.failure === undefined ? {} : { failure: more.failure }),
    onMore: more.onMore,
    onRetry: more.onRetry,
    loadingText: ui("hits.loading"),
    retryText: ui("hits.retry"),
  };
}

/**
 * The compact results (name, scientific name, family) in one scrolling list: the next part loads while the keeper scrolls
 * (US-QS-21, US-QS-15, FR-BES-24). Without `more` the list holds every hit it is given (the picker lists).
 */
export function HitList(props: {
  hit: readonly SpeciesHit[];
  onOpen: (id: string) => void;
  /** A changed search text or filter starts at the first hit. */
  resetKey: string;
  more?: MoreHits | undefined;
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
      {...(props.more ? { paging: pagingOf(props.more, props.hit.length) } : {})}
    />
  );
}
