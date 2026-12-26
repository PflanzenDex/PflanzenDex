import { Plus } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../social.de.json";

const tx = texts(table);

/**
 * The "+" of the bar of "Freunde" (SG-HEAD-05): its accessible name says what it creates, and it opens the layer
 * "Freund hinzufügen" (`?sheet=add`). The layer is its opener's: closing it returns the focus here (DS-40).
 */
export function AddFriendAction() {
  const add = useLayer("add");
  return (
    <Button
      type="button"
      size="icon"
      aria-label={tx("friendsPage.add")}
      aria-haspopup="dialog"
      aria-expanded={add.open}
      onClick={(event) => add.openLayer(event.currentTarget)}
    >
      <Plus aria-hidden="true" className="size-5" />
    </Button>
  );
}
