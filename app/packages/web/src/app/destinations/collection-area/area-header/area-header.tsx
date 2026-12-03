import type { ReactNode } from "react";
import { SammlungHeader } from "@/app/destinations/collection-area/sammlung-header/sammlung-header";
import { VIEW_LAYER } from "@/collection";
import { LayerOpener } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { texts } from "@/shared/lib/text-rules/texts";
import { SAMMLUNG_VIEWS, useOfferedView, type SammlungView } from "../../../sammlung-view";
import { useShortcuts } from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";
import type { ShortcutId } from "@/shared/platform/device/keyboard/register";
import table from "./area-header.de.json";

const ui = texts(table);

/** The modes whose bar carries trailing actions that the mode itself reports (the plants: "+"; the wishlist: "+" and "Mehr", SG-HEAD-05). */
const REPORTS_ACTIONS: Partial<Record<SammlungView, true>> = { plants: true, wishlist: true };

/**
 * The trailing actions of the bar (SG-HEAD-05, at most two): what the mode reports and, for the modes that arrange their
 * entries, the opener "Ansicht" after it. A mode that reports nothing yet (it is still loading) shows the opener alone.
 */
function trailingOf(reported: PageActions | undefined, opener: ReactNode) {
  if (reported && opener && reported.length === 1)
    return { actions: [reported[0], opener] as const };
  if (reported) return { actions: reported };
  if (opener) return { action: opener };
  return {};
}

/** The modes that have a shortcut of their own (US-QS-11): the species mode, the wishes the wishlist. */
const SHORTCUT_OF_VIEW: Partial<Record<SammlungView, ShortcutId>> = {
  species: "species",
  wishlist: "wishlist",
};

/**
 * The title area of the Sammlung: the switch and, beside the heading, the opener "Ansicht" of the layer that arranges
 * the plants or the species (issue 1096, US-QS-32: in the top bar below `md`). Geräte has nothing to arrange, so it has no
 * action: no invisible stand-in keeps an empty row (F-0112). The plants hand in their "+" and the wishlist its two trailing
 * actions, "+" and "Mehr" (`actions`, SG-HEAD-05, US-WUN-03), once their list is there; the plants' "+" stands before "Ansicht".
 */
export function AreaHeader(props: {
  view: SammlungView;
  caption: string | null;
  onChoose: (v: SammlungView) => void;
  /** The trailing actions the shown mode reports; only the plants and the wishlist have them. */
  actions?: PageActions | null;
}) {
  const arranged = props.view === "plants" || props.view === "species";
  const { hint } = useShortcuts();
  const offered = useOfferedView();
  // The switch shows the key of the mode it can reach by one (US-QS-11); the other modes show none. A mode the keeper
  // switched off is not offered (US-ONB-09).
  const options = SAMMLUNG_VIEWS.filter((o) => offered(o.value)).map((o) => {
    const id = SHORTCUT_OF_VIEW[o.value];
    const keyHint = id ? hint(id) : undefined;
    return keyHint ? { ...o, keyHint } : o;
  });
  return (
    <SammlungHeader
      view={props.view}
      options={options}
      onChoose={props.onChoose}
      caption={props.caption}
      reserveCaption
      {...trailingOf(
        props.actions && REPORTS_ACTIONS[props.view] ? props.actions : undefined,
        arranged ? (
          <LayerOpener key="view" id={VIEW_LAYER}>
            {ui("view")}
          </LayerOpener>
        ) : null,
      )}
    />
  );
}
