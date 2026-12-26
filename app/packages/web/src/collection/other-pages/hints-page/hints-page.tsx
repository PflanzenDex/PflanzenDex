import { useState, type ReactNode } from "react";
import type { LightLocation, SpecimenHint } from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useInvalidate, useWriteAction } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { HintsPageSkeleton } from "./hints-page.skeleton";
import { PageFrame, Plain, Status, ErrorNotice } from "../../specimens/cards/parts/parts";
import { refusalText } from "@/shared/lib/error-text";
import { locateKey, setSpecimenLocation } from "../../specimens/model/specimens-api";
import {
  HintCount,
  useHintsLoad,
  type useHintCount,
} from "../../insights/api/hint-count/hint-count";
import { HintCard, type HintTarget } from "./hint-card/hint-card";
import { NoPlantReturn } from "./no-plant-return/no-plant-return";
import { MoreHelp } from "@/shared/ui/more-help";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import table from "./hints-page.de.json";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";

const ui = texts(table);
export type { HintTarget };
interface Data {
  readonly hints: readonly SpecimenHint[];
  readonly locations: readonly LightLocation[];
}

/**
 * Hints about incomplete specimens (US-BES-08): every one says what is missing and offers the action that fixes it
 * (P-09). An incomplete specimen drops out of evaluations; here it is named instead of vanishing (P-10). A specimen
 * without a location gets one right here, chosen from the own locations (US-PHA-03).
 */
const KEY = ["collection", "hints"] as const;

type Token = () => Promise<string | undefined>;
/**
 * With `count` the page renders nothing of its own and hands the number of hints to `count` (US-QS-18): the overview
 * of "Heute" shows it on a tile and in its summary. It shares the request and the cached copy with the list.
 */
export function HintsPage(
  props: HintsListProps & { count?: (hints: ReturnType<typeof useHintCount>) => ReactNode },
) {
  const { count, ...list } = props;
  if (count)
    return (
      <HintCount api={props.api} token={props.token}>
        {count}
      </HintCount>
    );
  return <HintsList {...list} />;
}

type HintsListProps = {
  api: string;
  token: Token;
  onOpen: (target: HintTarget) => void;
  /** Shown as a section of "Heute" (US-QS-14): no card frame and no title of its own, the area names the section. */
  host?: boolean;
};

function HintsList(props: HintsListProps) {
  const { api, onOpen, token } = props;
  const host = props.host === true;
  const Frame = host ? Plain : PageFrame;
  // In its layer the list pages by the free height, so every region down to it passes the height on (issue 1156).
  const frameClass = host ? FILL : undefined;
  const again = useInvalidate(KEY);
  const place = useWriteAction(token, again);
  // A keeper who placed a plant here has one: no count, and the page keeps its status when the last hint goes (issue 3080).
  const [placed, setPlaced] = useState(false);
  const load = useHintsLoad(api);
  return (
    <Frame {...(frameClass ? { className: frameClass } : {})}>
      <LoadFrame
        queryKey={KEY}
        token={token}
        load={load}
        loadingText={ui("loading")}
        {...(host ? {} : { heading: ui("heading") })}
        loadingFallback={<HintsPageSkeleton label={ui("loading")} host={host} />}
      >
        {(data: Data) => (
          <Stack fill={host}>
            {place.message && <Status>{place.message}</Status>}
            {place.error && (
              <ErrorNotice onDismiss={place.error.dismiss}>
                <p>{refusalText(place.error)}</p>
              </ErrorNotice>
            )}
            <NoPlantReturn
              api={api}
              token={token}
              ask={!placed && data.hints.length === 0}
              loading={<HintsPageSkeleton label={ui("loading")} host={host} />}
            >
              <HintList
                data={data}
                busy={place.running}
                host={host}
                onOpen={onOpen}
                onLocate={(specimenId, locationId, success) => {
                  setPlaced(true);
                  void place.run(
                    (t, opts) => setSpecimenLocation(api, t, { id: specimenId, locationId }, opts),
                    success,
                    locateKey(specimenId, locationId),
                  );
                }}
              />
            </NoPlantReturn>
          </Stack>
        )}
      </LoadFrame>
    </Frame>
  );
}

/** Hints per page of the layer until the layout measures its free height (starting value, assumption; US-QS-18, issue 1156). */
const PAGE_SIZE = 3;
/** A region between the layer and its paged list: it takes the free height and passes it on (issue 1029). */
const FILL = "flex min-h-0 flex-1 flex-col";

function HintList(props: {
  host: boolean;
  data: Data;
  busy: boolean;
  onOpen: (t: HintTarget) => void;
  onLocate: (specimenId: string, locationId: string, success: string) => void;
}) {
  const card = (h: SpecimenHint) => (
    <HintCard
      hint={h}
      host={props.host}
      locations={props.data.locations}
      busy={props.busy}
      onOpen={props.onOpen}
      onLocate={props.onLocate}
    />
  );
  return (
    <section
      aria-labelledby={props.host ? undefined : "hints-title"}
      {...(props.host ? { className: FILL } : {})}
    >
      {!props.host && <PageHeader headingId="hints-title" title={ui("heading")} />}
      {props.data.hints.length === 0 ? (
        <EmptyState
          title={ui("emptyTitle")}
          level={2}
          description={ui("emptyDescription")}
          action={{ label: ui("toCollection"), onClick: () => props.onOpen("collection") }}
        />
      ) : (
        <Stack fill={props.host}>
          <MoreHelp more={ui("quietMore")}>
            {plurals(table).word("quiet", new Set(props.data.hints.map((h) => h.specimenId)).size)}
          </MoreHelp>
          {props.host ? (
            <HintPages hints={props.data.hints} card={card} />
          ) : (
            <Columns kind="cards" as="ul">
              {props.data.hints.map((h) => (
                <li key={`${h.specimenId}-${h.kind}`}>{card(h)}</li>
              ))}
            </Columns>
          )}
        </Stack>
      )}
    </section>
  );
}

/** The hints in the layer of "Heute", as pages that fill its free height (US-QS-18, issue 1156). */
function HintPages(props: {
  hints: readonly SpecimenHint[];
  card: (h: SpecimenHint) => ReactNode;
}) {
  return (
    <ScrollEntries
      items={props.hints}
      pageSize={PAGE_SIZE}
      label={ui("pager")}
      getKey={(h) => `${h.specimenId}-${h.kind}`}
      renderItem={(h) => props.card(h)}
    />
  );
}
