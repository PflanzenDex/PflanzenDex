import { useLocation, useSearchParams } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import type { EquipmentData } from "../../../../equipment-api";
import table from "../../../../equipment.de.json";
import { useStockActions } from "../../../../overviews/substrate-view/use-stock-actions";
import { useWishActions } from "../../../../overviews/wishes-view/use-wish-actions";
import { useLampActions } from "../../../lamp-actions/lamp-actions";
import { LampOutcome } from "../../../lamp-actions/lamp-outcome/lamp-outcome";
import { NEW_LAYER } from "../../tiles/equipment-tiles/equipment-tiles";
import { useDelete } from "../../use-change/use-delete";
import { useUpdate } from "../../use-change/use-update";
import { useRecord } from "../../use-record/use-record";
import { useRefusalOf } from "../use-refusal";

const t = texts(table);
type Token = () => Promise<string | undefined>;

/**
 * Hooks of the equipment writes of the page: the recording, the change, the held deletion and the lamp and wish actions
 * (US-QS-22, US-QS-32). A refusal of a write belongs to the page or layer it happened in (F-0160).
 */
export function useEquipmentWrites(props: {
  data: EquipmentData;
  api: string;
  token: Token;
  onWritten: () => void;
}) {
  const record = useRecord(props.api, props.token, props.onWritten);
  const update = useUpdate(props.api, props.token, props.onWritten);
  const del = useDelete(props.api, props.token, props.onWritten, props.data.items);
  const sheet = useSearchParams()[0].get("sheet");
  const place = `${useLocation().pathname}?${sheet ?? ""}`;
  const lamps = useLampActions(props.api, props.token, props.onWritten, props.data.sharing);
  // "Gekauft" opens the form with the prefill of the wish row and writes nothing (US-EQU-08, issue 1977).
  const wishes = useWishActions(props.api, props.token, props.onWritten, {
    open: props.data.wishes.open,
    onPrefill: (prefill, wish) => record.fill(prefill, undefined, wish),
  });
  const stock = useStockActions(
    props.api,
    props.token,
    props.onWritten,
    props.data.substrate.stock,
  );
  const substrate = {
    actions: stock.actions,
    error: useRefusalOf(stock.error, stock.failures, place),
    editError: useRefusalOf(stock.editError, stock.editFailures, place),
  };
  const removeError = useRefusalOf(stock.removeError, stock.removeFailures, place);
  const lampError = useRefusalOf(lamps.error, lamps.failures, place);
  const wishError = useRefusalOf(wishes.error, wishes.failures, place);
  const discardError = useRefusalOf(wishes.discardError, wishes.discardFailures, place);
  const boughtError = useRefusalOf(record.bought.error, record.bought.failures, place, NEW_LAYER);
  const deleteError = useRefusalOf(del.error, del.failures, place);
  const outcome = (
    <>
      <LampOutcome error={lampError} />
      <LampOutcome error={wishError} />
      <LampOutcome error={discardError} />
      <LampOutcome error={boughtError} lead={t("wishes.boughtFailed")} />
      <LampOutcome error={deleteError} />
      <LampOutcome error={substrate.error} />
      <LampOutcome error={removeError} />
    </>
  );
  return { record, update, del, sheet, lamps, wishes, substrate, outcome };
}
