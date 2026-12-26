import { useRef, type ReactNode } from "react";
import type { SpeciesHit } from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { RecentSearches, useRememberSearch } from "@/shared/lists/recent-searches/recent-searches";
import { LayerOpener } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { SearchResultsSkeleton } from "./search-view.skeleton";
import { HitList, type MoreHits } from "./hit-list/hit-list";
import { FILTERS_LAYER, FiltersLayer, useCatalogFilters } from "./search-filters/search-filters";
import { FilterRows } from "./filter-rows/filter-rows";
import { SearchField } from "./search-field/search-field";
import table from "./search-view.de.json";

const t = texts(table);

function Empty(props: { searchText: string; onPropose: () => void }) {
  const text = props.searchText.trim();
  return (
    <EmptyState
      title={text ? t("empty.noHit", { text }) : t("empty.noCatalog")}
      description={text ? t("empty.noHitDescription") : t("empty.noCatalogDescription")}
      action={{ label: t("propose"), onClick: props.onPropose }}
    />
  );
}

function NoMatch(props: { onClear: () => void }) {
  return (
    <EmptyState
      title={t("noMatch.title")}
      description={t("noMatch.description")}
      action={{ label: t("noMatch.action"), onClick: props.onClear }}
    />
  );
}

/**
 * The heading of the search and the proposal opener beside it; the opener goes below the heading when there is no room
 * (issue 1019). The heading line is 44 px high with and without the opener, so the field keeps its place when the hits
 * arrive (issue 2252).
 */
function SearchTitle(props: { Heading: "h1" | "h2"; hasHits: boolean }) {
  const { Heading } = props;
  return (
    <ControlRow justify="split">
      <Heading
        id="search-title"
        className={cn(
          "flex min-h-11 items-center font-semibold",
          Heading === "h1" ? "text-xl" : "text-base",
        )}
      >
        {t("title")}
      </Heading>
      {props.hasHits && (
        <LayerOpener id="propose" className="max-w-full shrink-0">
          {t("propose")}
        </LayerOpener>
      )}
    </ControlRow>
  );
}

type SpeciesSearchProps = {
  searchText: string;
  /** The hits loaded so far: the answer of the server to the text and the filters, in order, as many parts as were asked for. */
  hit: readonly SpeciesHit[];
  /** The next part of the hits (FR-BES-24): asked for while the keeper scrolls; a failed part keeps the loaded hits. */
  more?: MoreHits | undefined;
  loading?: boolean;
  /** The search failed: the page shows the error with a retry instead of "no hits". */
  failed?: boolean;
  onSearch: (text: string) => void;
  onOpen: (id: string) => void;
  onPropose: () => void;
  /** Below a destination title the search is a section: its name is then an h2 (US-QS-14). */
  embedded?: boolean | undefined;
  /** "Entdecken" only: the chips "Leicht" and "Noch nicht gefangen" under the search field (US-QS-21, issue 2587). */
  quickFilters?: boolean | undefined;
  children?: ReactNode;
};

type ResultsProps = Pick<
  SpeciesSearchProps,
  "searchText" | "hit" | "more" | "loading" | "failed" | "onOpen" | "onPropose"
> & { resetKey: string; filtered: boolean; onClear: () => void };

/** The answer under the field: the placeholder, the running status, the hits, or what to do without a hit (P-09). */
function Results(props: ResultsProps) {
  const hasHits = props.hit.length > 0;
  // The search runs beside the hits it already has: its status holds once shown (D5). The hits stay on screen, so they
  // are not held: the status is an annotation, not what the hits replace.
  const running = useHeldLoader(props.loading === true && hasHits);
  return (
    <>
      {props.loading && !hasHits && <SearchResultsSkeleton />}
      {running && (
        <DelayedSkeleton>
          <p role="status" className="text-sm text-muted-foreground">
            {t("running")}
          </p>
        </DelayedSkeleton>
      )}
      {hasHits ? (
        <HitList
          hit={props.hit}
          more={props.more}
          onOpen={props.onOpen}
          resetKey={props.resetKey}
        />
      ) : (
        // Nothing is said before the answer is complete: no hit and no filter is a catalog without a match; no hit with
        // filters is "no species fits the filters" (FR-BES-24).
        !props.loading &&
        !props.failed &&
        (props.filtered ? (
          <NoMatch onClear={props.onClear} />
        ) : (
          <Empty searchText={props.searchText} onPropose={props.onPropose} />
        ))
      )}
    </>
  );
}

/**
 * Catalog search by Latin or German name and synonyms (US-QS-21): the field, the recent searches under it while it is
 * empty (US-ENT-13), a page of compact results, the filters in a layer with the chosen ones as chips. Without hits
 * "Propose species" follows (P-09). `children` are further layers of the page (the proposal), rendered beside the list,
 * in the frame of the page.
 */
export function SpeciesSearch(props: SpeciesSearchProps) {
  const Heading = props.embedded ? "h2" : "h1";
  const quick = props.quickFilters === true;
  const { filters, change, clear, key, active } = useCatalogFilters(quick);
  const hasHits = props.hit.length > 0;
  const field = useRef<HTMLInputElement>(null);
  const remember = useRememberSearch();
  // Opening a hit of a typed query saves the query; an empty field saves nothing (US-ENT-13).
  const open = (id: string) => {
    remember(props.searchText);
    props.onOpen(id);
  };
  return (
    <PageSections side fill>
      <section aria-labelledby="search-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Stack fill>
          <SearchTitle Heading={Heading} hasHits={hasHits} />
          <ControlRow align="top">
            <SearchField searchText={props.searchText} onSearch={props.onSearch} inputRef={field} />
            {(hasHits || active > 0) && (
              <LayerOpener id={FILTERS_LAYER} className="shrink-0">
                {active > 0 ? t("filter.active", { count: active }) : t("filter")}
              </LayerOpener>
            )}
          </ControlRow>
          <FilterRows filters={filters} quick={quick} onChange={change} />
          <RecentSearches
            shown={props.searchText.trim() === ""}
            level={props.embedded ? 3 : 2}
            onPick={props.onSearch}
            field={field}
          />
          <Results
            {...props}
            onOpen={open}
            resetKey={`${props.searchText.trim()}|${key}`}
            filtered={active > 0}
            onClear={clear}
          />
        </Stack>
      </section>
      <FiltersLayer filters={filters} quick={quick} onChange={change} />
      {props.children}
    </PageSections>
  );
}
