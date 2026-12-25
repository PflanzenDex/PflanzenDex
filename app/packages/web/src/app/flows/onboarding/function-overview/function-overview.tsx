import { useCallback } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { LinkOpenRow } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part.row";
import { LayerPartGroup } from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part.group";
import { ROW_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { useOverviewPageSize } from "./overview-page-size/overview-page-size";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { accountKey, useFeature, useInvalidate, useWriteAction } from "../../../../shared/data";
import {
  accountPageOf,
  accountTopicLink,
} from "@/shared/patterns/navigation/navigation/account-address";
import {
  PATHS,
  accountAddress,
} from "../../../../shared/patterns/navigation/navigation/navigation";
import { setKeeperSwitch, unlockFunction, type UnlockEntry } from "../../unlock/model/unlock-api";
import { functionEmpty, functionName } from "../../unlock/model/unlock-texts";
import { UNLOCKS_KEY, useUnlocks } from "../../unlock/model/unlocks/unlocks";
import table from "./function-overview.de.json";
import { FunctionPage, overviewState, STATE_WORD } from "./function-page/function-page";
import { purposeOf } from "./function-purposes/function-purposes";
import { FunctionOverviewSkeleton } from "./function-overview.skeleton";
import { useKeptLines } from "./kept-data/kept-data";
import { withOperatorOff } from "./operator-off";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);
type Token = () => Promise<string | undefined>;

const LINK =
  "inline-flex min-h-[44px] items-center rounded-control px-1 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The entries the overview lists, in registry (navigation) order: everything the operator has not switched off and,
 * in calm mode, without the achievement functions (US-ONB-05). A function the keeper switched off is listed as
 * "Ausgeschaltet" with its switch, although it is never announced (US-ONB-09). The same for every style (US-ONB-06).
 * "Freunde" is added after this, where the operator switched it off (`withOperatorOff`).
 */
export const overviewEntries = (entries: readonly UnlockEntry[]): readonly UnlockEntry[] =>
  entries.filter((e) => e.state !== "switched_off" && (e.announced || e.state === "keeper_off"));

/** A failed load stays visible with a retry (P-10), in the shared failure, which the frame around sees (US-QS-32). */
function FailedOverview(props: { code: string | undefined; retry: () => void }) {
  return <RequestState status="error" errorText={errorText(props.code)} onRetry={props.retry} />;
}

/** The writes of the overview: "Jetzt freischalten" and the keeper's switches (US-ONB-09); each refreshes the lock states. */
function useOverviewWrites(api: string, token: Token) {
  const refresh = useInvalidate(UNLOCKS_KEY);
  const write = useWriteAction(token, refresh);
  const { run } = write;
  const unlock = useCallback(
    (id: string) =>
      run(
        (tk, opts) => unlockFunction(api, tk, id, opts),
        t("unlock.done", { name: functionName(id), empty: functionEmpty(id) }).trim(),
        accountKey(`unlock:${id}`),
      ),
    [run, api],
  );
  const keeper = useCallback(
    (feature: string, enabled: boolean, name: string) =>
      run(
        (tk, opts) => setKeeperSwitch(api, tk, { feature, enabled }, opts),
        enabled ? t("keeper.savedOn", { name }) : t("keeper.savedOff", { name }),
        accountKey(`keeper:${feature}:${enabled}`),
      ),
    [run, api],
  );
  return { write, unlock, keeper };
}

/**
 * The functions as one inset grouped list (SG-SHAPE-03): the scrolling list draws the group, its rows are flat rows of it.
 * A function the keeper switched off has the line about what stays under its row.
 */
function FunctionList(props: {
  entries: readonly UnlockEntry[];
  pageSize: number;
  kept: ReadonlyMap<string, string>;
}) {
  const { pathname } = useLocation();
  return (
    <LayerPartGroup bare>
      <ScrollEntries
        items={props.entries}
        pageSize={props.pageSize}
        label={t("list.label")}
        getKey={(e) => e.id}
        listClassName={ROW_GROUP}
        renderItem={(e) => (
          <>
            <LinkOpenRow
              {...accountTopicLink("functions", e.id, pathname)}
              title={functionName(e.id)}
              body={purposeOf(e.id)}
              value={STATE_WORD[overviewState(e)]}
            />
            {props.kept.has(e.id) && (
              <p className="m-0 px-4 pb-3 text-sm text-muted-foreground">{props.kept.get(e.id)}</p>
            )}
          </>
        )}
      />
    </LayerPartGroup>
  );
}

/**
 * The fixed overview "Was die App kann" (US-ONB-06, section "Funktionen" of "Konto"): every function with its state, one
 * sentence about its use and a link; the same list for style `few` and `many` and in the order of the navigation. Each row
 * names the function, says in that sentence what it does (US-ONB-05) and its state, and opens its page; the list is in pages (US-QS-15). What the operator switched off is
 * not listed, but "Freunde", whose tab stays in the bar (`withOperatorOff`). The keeper's switches sit on the pages (US-ONB-09): switching on or off is a write, and the lock
 * states are refreshed at once, so navigation and "Heute" follow. A failure stays visible with a retry (P-10); without
 * locked functions it says "Alles ist offen." and names the next step (P-09).
 */
function Overview(props: { api: string; token: Token }) {
  const size = useOverviewPageSize();
  const unlocks = useUnlocks();
  const social = useFeature("social");
  const entriesForLines = unlocks.status === "ready" ? unlocks.entries : [];
  const kept = useKeptLines(props.api, props.token, entriesForLines);
  if (unlocks.status === "pending") return <FunctionOverviewSkeleton label={t("loading")} />;
  if (unlocks.status === "error")
    return <FailedOverview code={unlocks.errorCode} retry={unlocks.retry} />;
  const entries = withOperatorOff(overviewEntries(unlocks.entries), social);
  const allOpen = entries.every((e) => overviewState(e) === "aktiv");
  return (
    // No `min-h-0` here (US-QS-15, issue 2691): the box is as high as its sentence and the list's minimum, because the list is
    // size-contained below. At 200 % text it does not shrink under the version line, the frame scrolls. The grid around the
    // column gives it the height of the box without `min-h-0`.
    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
      <Stack>
        {allOpen && (
          <p className="m-0">
            {t("allOpen")}{" "}
            <Link to={PATHS.today} className={LINK}>
              {t("allOpen.next")}
            </Link>
          </p>
        )}
        <div className="grid min-h-0 min-w-0 flex-1 grid-rows-[minmax(0,1fr)]">
          <div className="flex min-h-0 min-w-0 flex-col">
            <FunctionList entries={entries} pageSize={size} kept={kept} />
          </div>
        </div>
      </Stack>
    </div>
  );
}

/** The page of one function (`/account/functions/<id>`, US-QS-17). An id the list does not hold leads to the list. */
function FunctionView(props: { api: string; token: Token; id: string }) {
  const unlocks = useUnlocks();
  const social = useFeature("social");
  const { write, unlock, keeper } = useOverviewWrites(props.api, props.token);
  if (unlocks.status === "pending") return <FunctionOverviewSkeleton label={t("loading")} />;
  if (unlocks.status === "error")
    return <FailedOverview code={unlocks.errorCode} retry={unlocks.retry} />;
  const entries = withOperatorOff(overviewEntries(unlocks.entries), social);
  const entry = entries.find((e) => e.id === props.id);
  if (!entry) return <Navigate to={accountAddress("functions")} replace />;
  return (
    <FunctionPage
      entry={entry}
      write={write}
      onUnlock={(id) => void unlock(id)}
      onKeeper={(feature, enabled, name) => void keeper(feature, enabled, name)}
    />
  );
}

const appVersion = () =>
  (import.meta.env as Record<string, string | undefined>)["VITE_APP_VERSION"];

/** The overview and below it the version of the app, which no page footer shows any more (US-QS-17, P-08). */
export default function FunctionOverview(props: { api: string; token: Token }) {
  const page = accountPageOf(useLocation().pathname);
  if (page?.section === "functions") return <FunctionView {...props} id={page.topic} />;
  return (
    <div className="grid flex-1 grid-cols-[minmax(0,1fr)]">
      <PageSections>
        <Overview {...props} />
        <p className="m-0 text-sm text-muted-foreground">
          {t("version", { version: appVersion() || t("unknown") })}
        </p>
      </PageSections>
    </div>
  );
}
