import { useLayoutEffect, useRef } from "react";
import type { SubstrateComponent } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Button } from "@/shared/ui/button";
import type { ApiError } from "../../../../shared/data";
import { LampOutcome } from "../../../equipment-page/lamp-actions/lamp-outcome/lamp-outcome";
import type { SubstrateStockView } from "../substrate-api";
import table from "../substrate-view.de.json";
import type { StockActions } from "../use-stock-actions";

const t = texts(table);

/** The sheet that offers the components to add (`?sheet=substrate-add`, US-SUB-01). */
export const SUBSTRATE_ADD_LAYER = "substrate-add";

/** The components that are not in the stock yet; one tap puts it there and closes the sheet. */
function Choices(props: { view: SubstrateStockView; actions: StockActions }) {
  const { closeLayer } = useLayer(SUBSTRATE_ADD_LAYER);
  // An add made offline is answered later (US-QS-10): a sheet that was closed by then stays closed.
  const shown = useRef(true);
  useLayoutEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const stocked = new Set(props.view.stock.map((entry) => entry.componentId));
  const rest = props.view.components.filter((component) => !stocked.has(component.id));
  const add = async (component: SubstrateComponent) => {
    if ((await props.actions.onAdd(component)) && shown.current) closeLayer();
  };
  if (rest.length === 0) return <p className="text-sm">{t("add.none")}</p>;
  return (
    <GroupedList>
      {rest.map((component) => (
        // The row acts in place, so it carries its button and no chevron (SG-TOUCH-02).
        <GroupedRow
          key={component.id}
          variant="object"
          // The other names (English) stay in the data: they only match old records (SG-COPY-07, US-SUB-01).
          title={component.name}
          trailing={
            <Button
              type="button"
              size="sm"
              variant="tinted"
              blocked={props.actions.busy}
              aria-label={t("add.actionFor", { name: component.name })}
              onClick={() => void add(component)}
            >
              {t("add.word")}
            </Button>
          }
        />
      ))}
    </GroupedList>
  );
}

/** The sheet of "Komponente hinzufügen": a refusal stays in the sheet where the tap happened (P-10). */
export function AddLayer(props: {
  view: SubstrateStockView;
  actions: StockActions;
  error: ApiError | null;
}) {
  return (
    <LayerSheet id={SUBSTRATE_ADD_LAYER} title={t("add.title")}>
      <Stack>
        <LampOutcome error={props.error} />
        <Choices view={props.view} actions={props.actions} />
      </Stack>
    </LayerSheet>
  );
}
