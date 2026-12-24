import { useCallback, useMemo, type ReactNode } from "react";
import { LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { useRequest, type Request } from "../../shared/data";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { loadToday, TODAY_LIST_KEY } from "../today-api";
import { isTreatment } from "./today-row/today-row";
import type { TodayItem, TodayList } from "@pflanzendex/core";
import type { TodayDestination } from "../today-destinations";
import { NowSkeleton, TodaySkeleton } from "./today-skeleton/today-skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../today.de.json";
import { FurtherTasks, Below, ListState } from "./today-list/today-list";

const t = texts(table);

const KEY = TODAY_LIST_KEY;
const TASKS = "tasks";
/**
 * The central "Today" list (TE-07): what needs action today, most urgent first: treatments overdue or due, plants
 * standing away from their target location, incomplete specimens. Every entry says what to do next and leads to the
 * place where it is done (P-09); an empty list says so, with what is still ahead (P-10). It is the first section,
 * "Jetzt dran", of the destination "Heute"; the app adds the treatments and the missing details below (US-QS-14).
 */
export function TodayPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  onOpen: (d: TodayDestination) => void;
  /**
   * The summary of the open items per category, below the title (US-QS-18); the area knows the other modules. It gets
   * whether the most urgent item is a treatment: then the treatments are named by the entry on its row instead.
   */
  summary?: (treatmentFirst: boolean) => ReactNode;
  /** The tiles of the categories, below "Jetzt dran"; without the treatments tile when the entry stands on the row. */
  tiles?: (treatmentFirst: boolean) => ReactNode;
  /** The one "Behandlungen" entry, shown as the action of a most urgent treatment (US-QS-18). */
  treatmentsEntry?: ReactNode;
  /**
   * The counts of the overview are on their way (US-QS-18): the page waits for them with its list and shows its one
   * skeleton until both are there, then its content once (US-QS-14, issue 1697).
   */
  countsPending?: boolean;
  /**
   * A notice that stands at the top of the further tasks and scrolls with them, wired by the app (issue 2702): the banner
   * "Neu in PflanzenDéx". The page keeps its one scroll region; the notice takes its room from it.
   */
  lead?: ReactNode;
  /**
   * Tasks that point into a function the page calls locked are left out (US-QS-32, F-0099): the app knows the lock states, this
   * module does not. Without it every task shows.
   */
  withheld?: (item: TodayItem) => boolean;
}) {
  const { api } = props;
  const load = useCallback((t: string) => loadToday(api, t), [api]);
  const loading = t("page.loading");
  // The one request of the page's lists (the same key, one copy). Until it is there the page shows its skeleton (issue 1697).
  const request = useRequest({ queryKey: KEY, token: props.token, load });
  const today = useWithheld(request, props.withheld);
  if (props.countsPending || today.status === "pending") return <TodaySkeleton />;
  const first = today.value?.items[0];
  const treatmentFirst = first !== undefined && isTreatment(first) && !!props.treatmentsEntry;
  return (
    // No min-h-0 here either (issue 1662): the page never shrinks below its content. With min-h-0 the page took the free
    // height and the content past it lay under whatever followed it (the anniversary card then, a tile now).
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <PageHeader large headingId="today-title" title={t("page.title")} />
      {props.summary?.(treatmentFirst)}
      {/* 24 px above the first section, as between the sections: the 8 px of the page and 16 px here (SG-SHAPE-07, F-0028).
          The title and its line are one block, 8 px apart, and a day without a line keeps the 24 px below the title. */}
      <div className="mt-4 min-w-0">
        <PageSections>
          <NowSection
            today={today}
            loading={loading}
            onOpen={props.onOpen}
            {...(props.treatmentsEntry ? { treatmentsEntry: props.treatmentsEntry } : {})}
          />
          {props.tiles?.(treatmentFirst)}
          {today.value && (
            <Below list={today.value} {...(props.lead !== undefined ? { lead: props.lead } : {})} />
          )}
        </PageSections>
      </div>
      {/* The former address of the further tasks stays valid: the layer lists the same rows. */}
      <LayerSheet id={TASKS} title={t("tasks.title")}>
        {/* The same request as the page (no second observer, see above). The rows page by the free height of the layer,
            so the list stays inside the pane (issue 1182). */}
        <RequestState
          status={today.status}
          {...(today.error ? { errorText: today.error.text } : {})}
          onRetry={today.retry}
          skeleton={<NowSkeleton label={loading} />}
        >
          {today.value ? <FurtherTasks list={today.value} /> : null}
        </RequestState>
      </LayerSheet>
    </div>
  );
}

/** "Jetzt dran", the first section of Heute: its heading for screen readers, then the list or the list's own state. */
function NowSection(props: Parameters<typeof ListState>[0]) {
  return (
    <section aria-labelledby="now-title">
      <Stack dense>
        <h2 id="now-title" className="sr-only">
          {t("page.now")}
        </h2>
        <ListState {...props} />
      </Stack>
    </section>
  );
}

/**
 * The request with its list without the withheld tasks (F-0099). The list of the layer `?sheet=tasks` and the page read the same
 * copy, so a task that is left out stands in neither. A change of the lock states gives a new list at once.
 */
function useWithheld(
  request: Request<TodayList>,
  withheld: ((item: TodayItem) => boolean) | undefined,
): Request<TodayList> {
  const { value } = request;
  const shown = useMemo(
    () =>
      value && withheld ? { ...value, items: value.items.filter((i) => !withheld(i)) } : value,
    [value, withheld],
  );
  return useMemo(() => ({ ...request, value: shown }), [request, shown]);
}
