import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import {
  BarTextAction,
  type PageActions,
} from "@/shared/patterns/navigation/page-header/page-header";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../treatment-page.de.json";

const ui = texts(table);

/**
 * The two actions of an open treatment in the bar of its page (US-QS-32, US-BEH-01), placed as on the page of a device:
 * "Verschieben" is the one tinted action and opens the sheet with the date; the rarer one, "Behandlung löschen", is the red
 * entry of the menu "Mehr" and deletes without a question: the row of the list keeps the undo (SG-FEED-03).
 */
export function treatmentActions(props: {
  onMove: (from: HTMLElement | null) => void;
  onDelete: () => void;
}): PageActions {
  return [
    <BarTextAction
      key="move"
      label={ui("move")}
      variant="tinted"
      opensDialog
      onSelect={props.onMove}
    />,
    <Menu
      key="more"
      label={ui("more")}
      items={[{ label: ui("delete"), destructive: true, onSelect: props.onDelete }]}
    />,
  ];
}
