import { useCallback } from "react";
import { Link, useSearchParams } from "react-router";
import type { DifficultyOverview, DifficultyRow } from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { pushedPageLink } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import {
  LayerSheet,
  useExitValue,
  useLayer,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { FactGrid } from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { familyOf, speciesLines } from "@/shared/species-name/species-name.lines";
import { LightNeedAction } from "@/light";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadDifficulty } from "../../insights/api/difficulty-api";
import { DifficultyPageSkeleton } from "./difficulty-page.skeleton";
import { PageFrame, Plain, Quiet } from "../../specimens/cards/parts/parts";
import { entryText, factsOf, missingValuesText } from "./difficulty-page.values";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import {
  ReportCount,
  useCountedAdd,
  type ReportActions,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import table from "./difficulty-page.de.json";

const t = texts(table);
const plural = plurals(table);

/** The layer of one species of the comparison: `?sheet=compare-<id>` (US-QS-22). */
const layerId = (r: DifficultyRow): string => `compare-${r.speciesId}`;

/** Set when a destination shows this page below its own title (US-QS-14): its bar takes the "+" (SG-HEAD-05). */
type Host = { onActions?: ReportActions };

/**
 * Species with an active specimen side by side, easiest first (US-BES-05); a missing value folds into a count with its next step (P-08, US-QS-24).
 * The destination "Sammlung" shows it below its title as an arrangement of the species (US-QS-14): `host` drops the
 * card frame and the main heading, the section name stays for screen readers.
 */
export function DifficultyPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  host?: Host;
  /** Adds a plant, which adds its species to the comparison: the "+" of the bar (SG-HEAD-05). */
  onAdd?: () => void;
}) {
  const { api, token, host } = props;
  const load = useCallback((t: string) => loadDifficulty(api, t), [api]);
  const add = useCountedAdd({ report: host?.onActions, label: t("add"), onAdd: props.onAdd });
  const Frame = host ? Plain : PageFrame;
  return (
    <Frame className="flex min-h-0 flex-1 flex-col">
      <LoadFrame
        queryKey={["collection", "difficulty"]}
        token={token}
        load={load}
        loadingText={t("loading")}
        {...(host ? {} : { heading: t("title") })}
        loadingFallback={<DifficultyPageSkeleton label={t("loading")} />}
        onFailed={add.setFailed}
      >
        {({ rows, unreadable }: DifficultyOverview) => (
          <>
            <ReportCount count={rows.length} onChange={add.setCount} />
            <DifficultyTable
              rows={rows}
              unreadable={unreadable}
              host={host !== undefined}
              actions={add.actions}
            />
          </>
        )}
      </LoadFrame>
    </Frame>
  );
}

/** Species the account can no longer read have no row; the page says how many are missing (P-10). */
function UnreadableNote({ count }: { count: number }) {
  if (count === 0) return null;
  return <Quiet>{count === 1 ? t("unreadable.one") : t("unreadable.other", { count })}</Quiet>;
}

function Entry({ row }: { row: DifficultyRow }) {
  const { openLayer, open } = useLayer(layerId(row));
  // `speciesName` is the German name, or the botanical name where there is none: speciesLines takes that as none (US-QS-32, F-0121).
  const { title, meta } = speciesLines(
    row.botanicalName,
    row.speciesName,
    familyOf(row.familyGerman, row.familyLatin),
  );
  // The label holds the row's visible text in its order: the title, then the meta line (WCAG 2.5.3, US-QS-32).
  return (
    <ObjectRow
      title={title}
      meta={meta}
      label={t("entry.label", { named: entryText(row) })}
      haspopup="dialog"
      expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
    />
  );
}

/**
 * All values of one species; the unknown ones fold into one line with the next step (US-QS-24). An unknown light need
 * names "Lichtbedarf eintragen" instead of the profile (US-LIC-01, P-09).
 */
function Values({ row }: { row: DifficultyRow }) {
  const { speciesId, speciesName } = row;
  return (
    <FactGrid
      facts={factsOf(row)}
      countText={missingValuesText}
      next={
        row.lightNeedUnknown ? (
          <LightNeedAction speciesId={speciesId} speciesName={speciesName} tab="collection" />
        ) : (
          <Button asChild variant="tinted" size="sm">
            <Link {...pushedPageLink("collection", "species", speciesId)}>{t("open")}</Link>
          </Button>
        )
      }
    />
  );
}

function DifficultyTable(props: {
  rows: readonly DifficultyRow[];
  unreadable: number;
  host: boolean;
  /** The actions of the page's own title row, without a host. */
  actions: PageActions | undefined;
}) {
  const { rows, host } = props;
  const size = useRowPageSize();
  const [params] = useSearchParams();
  const chosen = rows.find((r) => layerId(r) === params.get("sheet"));
  // The comparison layer keeps its species while it slides out: the address has lost it at once (US-QS-15, F12).
  const shown = useExitValue(chosen);
  return (
    <section aria-labelledby="difficulty-title" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <Stack dense fill>
        {host ? (
          <h2 id="difficulty-title" className="sr-only">
            {t("title")}
          </h2>
        ) : (
          <PageHeader
            headingId="difficulty-title"
            title={t("title")}
            {...(props.actions ? { actions: props.actions } : {})}
          />
        )}
        <UnreadableNote count={props.unreadable} />
        {rows.length === 0 ? (
          <EmptyState
            title={t("empty.title")}
            description={t("empty.description")}
            action={{ label: t("empty.action"), href: "/collection" }}
          />
        ) : (
          // The heading of the list counts the species, so nothing under the title does (US-QS-32, issue 3070).
          <GroupedList
            free
            sticky="page"
            level={host ? 3 : 2}
            label={plural.counted("all", rows.length)}
          >
            <ScrollEntries
              items={rows}
              pageSize={size}
              label={t("title")}
              getKey={(r) => r.speciesId}
              listClassName={`${OBJECT_GROUP} [&>li]:shrink-0`}
              renderItem={(r) => <Entry row={r} />}
            />
          </GroupedList>
        )}
        {shown ? (
          <LayerSheet id={layerId(shown)} title={shown.speciesName}>
            <Values row={shown} />
          </LayerSheet>
        ) : null}
      </Stack>
    </section>
  );
}
