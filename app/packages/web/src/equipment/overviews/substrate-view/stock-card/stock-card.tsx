import { useLayoutEffect, useRef } from "react";
import { SUPPLY_LEVEL_EMPTY, type SubstrateComponent } from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import {
  FactGrid,
  type Fact,
} from "@/shared/patterns/responsive/responsive-table/fact-grid/fact-grid";
import { Button } from "@/shared/ui/button";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { keepNumbers } from "../../../equipment-page/equipment-screen/item-card/keep-numbers";
import { SupplyControl } from "../../../equipment-page/parts/supply/supply-control/supply-control";
import equipmentTable from "../../../equipment.de.json";
import { ComponentFacts } from "../component-facts/component-facts";
import { stockLayerId } from "../edit-layer/edit-layer";
import type { StockEntry } from "../substrate-api";
import table from "../substrate-view.de.json";
import type { StockActions } from "../use-stock-actions";

const t = texts(table);
const equipment = texts(equipmentTable);

/** What the keeper noted about the component, with the labels of a piece of equipment (DM-EQU-01). */
const keptFacts = (entry: StockEntry): Fact[] => [
  {
    label: equipment("fact.maker"),
    value: keepNumbers([entry.manufacturer, entry.model].filter(Boolean).join(" ")),
  },
  { label: equipment("fact.productId"), value: entry.productId },
  {
    label: equipment("fact.price"),
    // The euro sign is the unit of the price: no break before it (US-QS-32, SG-TYPE-07).
    value: entry.priceEur === null ? null : `${entry.priceEur.toFixed(2).replace(".", ",")}\u00a0€`,
  },
  {
    label: equipment("fact.boughtAt"),
    value: entry.boughtAt === null ? null : dateText(entry.boughtAt),
  },
];

/**
 * The offer for a component that is "leer" (US-SUB-01): one tap writes the wish, the supply stays as it is. Once the wish
 * is there, a line says so and takes the focus that the button held, so it is not lost to the body (US-QS-32).
 */
function WishOffer(props: { entry: StockEntry; listed: boolean; actions: StockActions }) {
  const { entry, listed, actions } = props;
  const tapped = useRef(false);
  const line = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (listed && tapped.current && (active === null || active === document.body))
      line.current?.focus();
  }, [listed]);
  if (listed)
    return (
      <p ref={line} tabIndex={-1} className="text-sm">
        {t("wish.listed")}
      </p>
    );
  return (
    <Button
      size="touch"
      variant="tinted"
      blocked={actions.busy}
      aria-label={t("wish.actionFor", { name: entry.name })}
      onClick={() => {
        tapped.current = true;
        actions.onWish(entry);
      }}
    >
      {t("wish.action")}
    </Button>
  );
}

interface CardProps {
  entry: StockEntry;
  /** The component of the entry; without it every property is unknown. */
  component: SubstrateComponent | undefined;
  /** An open wish stands for this component. */
  listed: boolean;
  actions: StockActions;
}

/**
 * The properties with their sources, the details the keeper noted, and "Bearbeiten" (US-SUB-01). The card holds one tinted
 * button (SG-BTN-02): while the component is "leer" that is the offer of the wish, and "Bearbeiten" is plain.
 */
function Details({ entry, component }: CardProps) {
  const layerId = stockLayerId(entry.id);
  const { openLayer, open } = useLayer(layerId);
  return (
    <details>
      <DisclosureSummary>{t("card.details")}</DisclosureSummary>
      <Stack>
        <ComponentFacts component={component} />
        <FactGrid facts={keptFacts(entry)} />
        {entry.note ? <p className="break-words text-sm">{entry.note}</p> : null}
        <ControlRow stack>
          <Button
            id={layerOpenerId(layerId)}
            size="touch"
            variant={entry.supply === SUPPLY_LEVEL_EMPTY ? "plain" : "tinted"}
            aria-label={t("edit.actionFor", { name: entry.name })}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={(event) => openLayer(event.currentTarget)}
          >
            {t("edit.action")}
          </Button>
        </ControlRow>
      </Stack>
    </details>
  );
}

/** One component of the stock (US-SUB-01): its name, how much is left, and what is known about it. */
export function StockCard(props: CardProps) {
  const { entry, actions } = props;
  return (
    // The card is the box that its parts measure, as the card of a piece of equipment does.
    <li className="@container min-w-0 rounded-lg border border-border p-3">
      <Stack>
        <TextPair>
          <h3 className="break-words text-base font-semibold">{entry.name}</h3>
          {entry.name === entry.componentName ? null : (
            <p className="break-words text-sm text-muted-foreground">
              {t("card.component", { name: entry.componentName })}
            </p>
          )}
        </TextPair>
        <div className="flex flex-col text-sm">
          <SupplyControl
            id={entry.id}
            name={entry.name}
            supply={entry.supply}
            busy={actions.busy}
            onSupply={(level) => actions.onSupply(entry, level)}
            menu
          />
        </div>
        {entry.supply === SUPPLY_LEVEL_EMPTY ? (
          <WishOffer entry={entry} listed={props.listed} actions={actions} />
        ) : null}
        <Details {...props} />
      </Stack>
    </li>
  );
}
