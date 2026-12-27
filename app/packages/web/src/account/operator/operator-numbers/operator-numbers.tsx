import type { OperatorCostFigure, OperatorOverview } from "@pflanzendex/core";
import { useCallback, useRef } from "react";
import { keepTogether } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId, useLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { useCloseAfterSave } from "@/shared/patterns/responsive/layer-sheet/use-layer.close-after-save";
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
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const t = texts(table);

/** One figure: its term over its value, beside it from 24 rem (`Columns kind="facts"`). */
function Figure(props: { term: string; value: number | string }) {
  return (
    <TextPair>
      <dt className="text-sm text-muted-foreground sm:text-base">{props.term}</dt>
      <dd className="m-0 font-semibold [overflow-wrap:anywhere]">{props.value}</dd>
    </TextPair>
  );
}

/**
 * The figures of the operator (US-ACC-05, P-05): the accounts, the active ones and the costs, each once. No content of any
 * account. The monthly cost and the cost per active account are two facts: the second says its source, the first its month.
 */
function Figures(props: { overview: OperatorOverview }) {
  const o = props.overview;
  return (
    <Stack>
      <Columns kind="facts" as="dl">
        <Figure term={t("accounts")} value={o.accounts} />
        <Figure
          term={keepTogether(t("active", { days: o.activeWindowDays }))}
          value={o.activeAccounts}
        />
        <Figure term={t("cost")} value={costText(o.cost)} />
        <Figure term={t("perUser")} value={costPerUserText(o.costPerUser)} />
      </Columns>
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
        needsNetwork
      />
    );
  if (!overview.cost) return null;
  return (
    <Button
      ref={remove}
      type="button"
      variant="destructive-plain"
      className="self-start"
      needsNetwork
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
  const close = useCloseAfterSave("kosten");
  // A saved figure shows in the facts of the page, so the sheet closes (US-QS-32, SG-SHEET-01); a refusal keeps it open.
  const save = async (figure: OperatorCostFigure) => {
    const saved = await actions.setCost(figure);
    if (saved) close();
    return saved;
  };
  return (
    <LayerSheet id="kosten" title={t("sheet.title")}>
      <Stack>
        <LayerNotice notice={actions.notice} scope="cost" />
        <MoreHelp more={t("sheet.more")}>{t("sheet.help")}</MoreHelp>
        <CostForm cost={overview.cost} running={actions.running} onSave={save} />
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
        <>
          <PageSections fill>
            <Figures overview={overview} />
            <CostButton entered={overview.cost !== null} />
          </PageSections>
          <CostSheet overview={overview} actions={actions} undo={undo} />
        </>
      )}
    </LoadFrame>
  );
}
