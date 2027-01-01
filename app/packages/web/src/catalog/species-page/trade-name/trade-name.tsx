import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import type { TradeNameSlot } from "../../profile-view/cultivar-info/cultivar-info";
import { REASON_LABEL } from "../../shared/rejection-reason/rejection-reason";
import type { SpeciesView } from "../../species-api";
import { TRADE_NAME_LAYER, TradeNameLayer } from "./trade-name.layer";
import { useOwnTradeNames } from "./use-trade-names";
import table from "./trade-name.de.json";

const t = texts(table);

type Mine = ReturnType<typeof useOwnTradeNames>;

/** The row that opens the form of a proposal. */
function ProposeRow() {
  const { openLayer, open } = useLayer(TRADE_NAME_LAYER);
  return (
    <GroupedRow
      id={layerOpenerId(TRADE_NAME_LAYER)}
      haspopup="dialog"
      expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
      title={t("action")}
    />
  );
}

/** The keeper's proposals that wait or were rejected, the latter with the reviewer's reason (US-VAR-01, P-10). */
function Proposals({ mine, level }: { mine: Mine; level: 2 | 3 }) {
  return (
    <Stack>
      {mine.error && (
        <Banner variant="error" action={{ label: t("retry"), onClick: mine.retry }}>
          <p>{t("failed")}</p>
          <p>{refusalText(mine.error)}</p>
        </Banner>
      )}
      {mine.proposals.length > 0 && (
        <GroupedList label={t("list")} level={level}>
          {mine.proposals.map((p) => (
            <GroupedRow
              key={p.id}
              title={p.proposedValue}
              meta={p.status === "open" ? t("open") : t("rejected")}
              {...(p.decisionReason
                ? {
                    body: (
                      <span className="whitespace-pre-line">{`${REASON_LABEL}: ${p.decisionReason}`}</span>
                    ),
                  }
                : {})}
            />
          ))}
        </GroupedList>
      )}
    </Stack>
  );
}

/**
 * What the species page of an approved cultivar entry offers for trade names (US-VAR-01): the row that opens the form, the
 * keeper's own proposals and the layer with the form. Nothing for any other entry. `species` and `waiting` hold the page
 * until the proposals are there; `pane` is the side pane, where the name of the species is an h2.
 */
export function useTradeNamePage(
  api: { api: string; token: () => Promise<string | undefined> },
  shown: { species: SpeciesView | undefined; waiting: boolean },
  pane: boolean,
) {
  const mine = useOwnTradeNames(api.api, api.token, shown.species);
  const list = mine.error !== undefined || mine.proposals.length > 0;
  const slot: TradeNameSlot | undefined =
    mine.id === null
      ? undefined
      : {
          action: <ProposeRow />,
          ...(list ? { list: <Proposals mine={mine} level={pane ? 3 : 2} /> } : {}),
        };
  return {
    species: mine.waiting ? undefined : shown.species,
    waiting: shown.waiting || mine.waiting,
    slot,
    layer: mine.id !== null && (
      <TradeNameLayer api={api.api} token={api.token} speciesId={mine.id} />
    ),
  };
}
