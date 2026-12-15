import { PROFILE_LAYER } from "@/account";
import { Button } from "@/shared/ui/button";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../account-area.de.json";

const t = texts(table);

/**
 * "Bearbeiten" of the page "Profil" (US-ACC-02, issue 2014): the one tinted action in the bar, which opens the form in its
 * layer (`?sheet=profile`) and gives the focus back to itself when the layer closes (US-QS-15).
 */
export function ProfileEdit() {
  const { open, openLayer } = useLayer(PROFILE_LAYER);
  return (
    <Button
      type="button"
      variant="tinted"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(event) => openLayer(event.currentTarget)}
    >
      {t("edit")}
    </Button>
  );
}
