import { LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { CollectorCards } from "../collector-cards/collector-cards";

/**
 * The layer of the collector cards (US-POK-01, US-QS-15): the sheet "Sammlerkarten" with the card row. "Mehr" on a card does
 * not open a second sheet (SG-SHEET-03) and does not change the sheet: it pushes the page of the card's details above the
 * layer's entry (US-QS-32), so Back from that page reopens the cards. The sheet opens at half height at least.
 */
export function CollectorCardsLayer(props: {
  id: string;
  title: string;
  api: string;
  token: () => Promise<string | undefined>;
}) {
  return (
    <LayerSheet id={props.id} title={props.title} halfHeight>
      <CollectorCards api={props.api} token={props.token} />
    </LayerSheet>
  );
}
