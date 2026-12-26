import { type Ownership } from "@pflanzendex/core";
import { useCallback } from "react";
import {
  ReportCount,
  useCountedAdd,
  type ReportActions,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import { texts } from "@/shared/lib/text-rules/texts";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { Browse } from "../pokedex-browse/pokedex-browse";
import { loadOwnership, OWNERSHIP_KEY } from "../caught/ownership-api";
import { PokedexPageSkeleton } from "@/shared/patterns/skeletons/collection-mode-skeletons/collection-mode-skeletons";
import { ProgressLine } from "../collector-rank/collector-rank";
import { NewlyCaught } from "../caught/newly-caught/newly-caught";
import table from "./pokedex-page.de.json";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

/** Set when a destination shows this page below its own title (US-QS-14): its bar takes the "+" (SG-HEAD-05). */
type Host = { onActions?: ReportActions };

/**
 * The species the account has caught (US-POK-06) on one screen (US-QS-22): derived from the active specimens, never
 * stored (P-01). The screen holds the two rows of the rank and of the collector cards, the search with "Filter" and a page of
 * compact entries; the filters are a layer; a species, the progress (with the milestones and the specimens that do not count
 * yet) and the collector cards have pages of their own (SG-NAV-04). Species caught since the last visit are announced above
 * the rows until the keeper confirms (US-POK-12).
 */
export function PokedexPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  /** The destination "Sammlung" shows the page below its title: the heading is then a section name (US-QS-14). */
  host?: Host;
  /** Adds a plant, which catches its species: the "+" of the bar (SG-HEAD-05). */
  onAdd?: () => void;
}) {
  const { api, token, host } = props;
  const load = useCallback((t: string) => loadOwnership(api, t), [api]);
  const add = useCountedAdd({ report: host?.onActions, label: ui("add"), onAdd: props.onAdd });
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <LoadFrame
        queryKey={OWNERSHIP_KEY}
        token={token}
        load={load}
        loadingText={ui("loading")}
        {...(host ? {} : { heading: ui("heading") })}
        loadingFallback={<PokedexPageSkeleton label={ui("loading")} />}
        onFailed={add.setFailed}
      >
        {(ownership: Ownership) => (
          <section aria-labelledby="pokedex-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
            <Stack dense fill>
              <ReportCount count={ownership.caught.length} onChange={add.setCount} />
              {host ? (
                <h2 id="pokedex-title" className="sr-only">
                  {ui("sectionHeading")}
                </h2>
              ) : (
                <PageHeader
                  headingId="pokedex-title"
                  title={ui("heading")}
                  {...(add.actions ? { actions: add.actions } : {})}
                />
              )}
              <NewlyCaught api={api} token={token} caught={ownership.caught} />
              <ProgressLine
                api={api}
                token={token}
                caught={ownership.caught}
                uncounted={ownership.unidentified.length}
              />
              <Browse caught={ownership.caught} level={host ? 3 : 2} />
            </Stack>
          </section>
        )}
      </LoadFrame>
    </div>
  );
}
