import { Button } from "@/shared/ui/button";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../equipment.de.json";

const t = texts(table);

/** The id of the layer that changes the record `id` (`?sheet=edit-<id>`). */
export const EDIT_PREFIX = "edit-";

/**
 * The actions of a record in the bar of its layer (US-QS-32, Q-102, Q-122): "Bearbeiten" is the one tinted action and opens
 * the form, prefilled; the rarer one, "Gerät löschen", is the red entry of the menu "Mehr" and deletes at once. There is no
 * question: the row says "Gelöscht · Rückgängig" for the undo window instead (SG-FEED-03).
 */
export function ItemActions(props: { id: string; onDelete: () => void }) {
  const edit = useLayer(EDIT_PREFIX + props.id);
  return (
    <>
      <Button
        type="button"
        variant="tinted"
        aria-haspopup="dialog"
        onClick={(event) => edit.openLayer(event.currentTarget)}
      >
        {t("item.edit")}
      </Button>
      <Menu
        label={t("item.more")}
        items={[{ label: t("item.delete"), destructive: true, onSelect: props.onDelete }]}
      />
    </>
  );
}
