import type { OperatorOverview } from "@pflanzendex/core";
import { useCallback, useRef } from "react";
import { keepTogether } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { LayerHost, LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId, useLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { Button } from "@/shared/ui/button";
import { MoreHelp } from "@/shared/ui/more-help";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { loadOverview } from "../../api/access-api";
import { CostForm, costPerUserText, costText } from "../operator-cost/operator-cost";
import { LayerNotice } from "../operator-page/layer-notice/layer-notice";
import { OPERATOR_KEY, type Actions, type Token } from "../operator-page/operator-actions";
import type { OperatorUndo } from "../operator-page/use-operator-undo";
import table from "./operator-numbers.de.json";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/**
 * The figures of the operator (US-ACC-05, P-05): the accounts, the active ones and the costs, each once. No content of any
 * account. The monthly cost and the cost per active account are two facts: the second says its source, the first its month.
 */
function Figures(props: { overview: OperatorOverview }) {
  const o = props.overview;
  return (
    <Stack>
      <div className="@container">
        <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-1 @lg:grid-cols-[auto_1fr]">
          <dt className="text-sm text-muted-foreground sm:text-base">{t("accounts")}</dt>
          <dd className="m-0 mb-2 font-semibold @lg:mb-0">{o.accounts}</dd>
          <dt className="text-sm text-muted-foreground sm:text-base">
            {keepTogether(t("active", { days: o.activeWindowDays }))}
          </dt>
          <dd className="m-0 mb-2 font-semibold @lg:mb-0">{o.activeAccounts}</dd>
          <dt className="text-sm text-muted-foreground sm:text-base">{t("cost")}</dt>
          <dd className="m-0 mb-2 font-semibold [overflow-wrap:anywhere] @lg:mb-0">
            {costText(o.cost)}
          </dd>
          <dt className="text-sm text-muted-foreground sm:text-base">{t("perUser")}</dt>
          <dd className="m-0 font-semibold [overflow-wrap:anywhere]">
            {costPerUserText(o.costPerUser)}
          </dd>
        </dl>
      </div>
      <p className="text-sm text-muted-foreground">{t("note")}</p>
    </Stack>
  );
}

/** The one action of the page: it enters the monthly cost, or changes it when one is there (P-09). It opens the sheet of the cost. */
function CostButton(props: { entered: boolean }) {
  const { openLayer } = useLayer("kosten");
  return (
    <Button
      id={layerOpenerId("kosten")}
      type="button"
      variant="secondary"
      aria-haspopup="dialog"
      className="self-start"
      onClick={(event) => openLayer(event.currentTarget)}
    >
      {t(props.entered ? "cost.change" : "cost.enter")}
    </Button>
  );
}

/**
 * The end of the cost sheet: "Betrag entfernen" while an amount is entered; after it the row stays in its place as
 * "Entfernt · Rückgängig" for 8 seconds (SG-FEED-03, issue 2066), so the keeper takes it back at the place of the press.
 */
function RemoveAmount(props: { overview: OperatorOverview; actions: Actions; undo: OperatorUndo }) {
  const { overview, actions, undo } = props;
  const remove = useRef<HTMLButtonElement>(null);
  const held = undo.cost.held[0];
  if (held)
    return (
      <UndoRow
        result={held.result}
        subject={t("remove")}
        from={remove}
        onUndo={() => void undo.restoreCost(held.item)}
        busy={actions.running}
      />
    );
  if (!overview.cost) return null;
  return (
    <Button
      ref={remove}
      type="button"
      variant="destructive-plain"
      className="self-start"
      aria-disabled={actions.running || undefined}
      onClick={() => {
        if (!actions.running) void undo.removeCost();
      }}
    >
      {t("remove")}
    </Button>
  );
}

function CostSheet(props: { overview: OperatorOverview; actions: Actions; undo: OperatorUndo }) {
  const { overview, actions } = props;
  return (
    <LayerSheet id="kosten" title={t("sheet.title")}>
      <Stack>
        <LayerNotice notice={actions.notice} scope="cost" />
        <MoreHelp more={t("sheet.more")}>{t("sheet.help")}</MoreHelp>
        <CostForm cost={overview.cost} running={actions.running} onSave={actions.setCost} />
        <RemoveAmount {...props} />
      </Stack>
    </LayerSheet>
  );
}

/** The skeleton of the figures: four lines and the button, the shape of the page (DS-52). */
function NumbersSkeleton() {
  return (
    <SkeletonGroup label={t("loading")} className="min-w-0">
      <PageSections>
        <Stack>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </Stack>
        <Skeleton className="h-11 w-40" />
      </PageSections>
    </SkeletonGroup>
  );
}

/**
 * The page "Zahlen" (US-ACC-05): the figures of the operator and one action, "Kosten eintragen" or "Kosten ändern", which
 * opens the cost as a sheet, because it asks for input (HIG). The amount can be removed there and taken back (issue 2066).
 */
export function OperatorNumbers(props: {
  api: string;
  token: Token;
  actions: Actions;
  undo: OperatorUndo;
}) {
  const { api, token, actions, undo } = props;
  const load = useCallback((tok: string) => loadOverview(api, tok), [api]);
  return (
    <LoadFrame
      queryKey={[...OPERATOR_KEY, "overview"]}
      token={token}
      load={load}
      loadingText={t("loading")}
      loadingFallback={<NumbersSkeleton />}
    >
      {(overview: OperatorOverview) => (
        <LayerHost>
          <PageSections fill>
            <Figures overview={overview} />
            <CostButton entered={overview.cost !== null} />
          </PageSections>
          <CostSheet overview={overview} actions={actions} undo={undo} />
        </LayerHost>
      )}
    </LoadFrame>
  );
}
