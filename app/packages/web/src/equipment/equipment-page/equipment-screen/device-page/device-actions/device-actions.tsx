import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import {
  BarTextAction,
  type PageActions,
} from "@/shared/patterns/navigation/page-header/page-header";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../equipment.de.json";

const t = texts(table);

/**
 * The two actions of a device in the bar of its page (US-QS-32, Q-102, Q-122): "Bearbeiten" is the one tinted action and opens
 * the layer of the form, filled in; the rarer one, "Gerät löschen", is the red entry of the menu "Mehr" and deletes at once.
 * There is no question: the row of the list says "Gelöscht · Rückgängig" for the undo window instead (SG-FEED-03).
 * "Bearbeiten" is a `BarTextAction` (US-QS-15, SG-HEAD-04): when the bar has no room for it beside the title, it moves into
 * the menu "Mehr", in front of "Gerät löschen", and the layer returns the focus to the menu's trigger.
 */
export function deviceActions(props: {
  onEdit: (from: HTMLElement | null) => void;
  onDelete: () => void;
}): PageActions {
  return [
    <BarTextAction
      key="edit"
      label={t("item.edit")}
      variant="tinted"
      opensDialog
      onSelect={props.onEdit}
    />,
    <Menu
      key="more"
      label={t("item.more")}
      items={[{ label: t("item.delete"), destructive: true, onSelect: props.onDelete }]}
    />,
  ];
}
