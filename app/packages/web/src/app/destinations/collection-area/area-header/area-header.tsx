import type { ReactNode } from "react";
import { SammlungHeader } from "@/app/destinations/collection-area/sammlung-header/sammlung-header";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { SAMMLUNG_VIEWS, useOfferedView, type SammlungView } from "../../../sammlung-view";
import { useShortcuts } from "@/shared/platform/device/keyboard/shortcut-provider/shortcut-provider";
import type { ShortcutId } from "@/shared/platform/device/keyboard/register";
import { ViewMenu } from "../view-menu/view-menu";

/**
 * The trailing actions of the bar (SG-HEAD-05, at most two): for the modes that arrange their entries the menu "Ansicht",
 * and last what the mode reports ("+", for the wishlist "Mehr" and "+"), so "+" stands at the same place in every view
 * (US-QS-32). A mode that reports nothing (an empty list) shows the menu alone.
 */
function trailingOf(reported: PageActions | undefined, menu: ReactNode) {
  if (reported && menu && reported.length === 1) return { actions: [menu, reported[0]] as const };
  if (reported) return { actions: reported };
  if (menu) return { action: menu };
  return {};
}

/** The modes that have a shortcut of their own (US-QS-11): the species mode, the wishes the wishlist. */
const SHORTCUT_OF_VIEW: Partial<Record<SammlungView, ShortcutId>> = {
  species: "species",
  wishlist: "wishlist",
};

/**
 * The title area of the Sammlung: the switch and, beside the heading, the menu "Ansicht" that arranges the plants or the
 * species (SG-HEAD-05, issue 1096, US-QS-32: in the top bar below `lg`). Geräte has nothing to arrange, so it has no
 * menu: no invisible stand-in keeps an empty row (F-0112). Every mode hands in its "+", the wishlist also "Mehr" (`actions`,
 * SG-HEAD-05, US-WUN-03); "+" is the last item of the bar. The mode's `body` stands under the switch; with `bare` it stands
 * alone (`SammlungHeader`).
 */
export function AreaHeader(props: {
  view: SammlungView;
  onChoose: (v: SammlungView) => void;
  /** The trailing actions the shown mode reports. */
  actions?: PageActions | null;
  body: ReactNode;
  bare: boolean;
}) {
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
      body={props.body}
      bare={props.bare}
      {...trailingOf(
        props.actions ?? undefined,
        props.view === "plants" || props.view === "species" ? (
          <ViewMenu key="view" view={props.view} />
        ) : null,
      )}
    />
  );
}
