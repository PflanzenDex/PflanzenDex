import { useLayoutEffect, useRef } from "react";
import { UndoButton } from "@/shared/feedback/undo-row/undo-row";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { Menu, type MenuItem } from "@/shared/patterns/display/panels/menu/menu";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { ErrorNotice } from "../../specimens/cards/parts/parts";
import type { MarkUndo } from "../../markers/marker/use-mark-undo";
import plantLayers from "../plant-layers/plant-layers.de.json";
import table from "./plant-page.de.json";

const t = texts(table);
const layers = texts(plantLayers);

/**
 * "Rückgängig" in the title row (US-BES-03, SG-FEED-03): beside "Mehr", so nothing below moves (SG-FEED-05). When the
 * window ends or the undo is done while the button holds the focus, the focus goes to "Mehr", not to the body.
 */
function MarkUndoButton(props: { subject: string; busy: boolean; onUndo: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const own = button.current;
    return () => {
      if (!own || document.activeElement !== own) return;
      const header = own.closest("[data-page-header]");
      header?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus();
    };
  }, []);
  // The title row has no room for a line: the reason is read with the button, and the frame's offline note shows it (US-QS-30).
  return (
    <NetworkSlot visible={false}>
      <UndoButton
        ref={button}
        subject={props.subject}
        onUndo={props.onUndo}
        busy={props.busy}
        needsNetwork
        className="px-2 font-semibold"
      />
    </NetworkSlot>
  );
}

/** The actions of the title row: "Rückgängig" while a marker save of this plant can be taken back, then "Mehr". */
export function plantActions(
  card: { id: string; name: string },
  markUndo: MarkUndo | undefined,
  items: readonly MenuItem[],
): PageActions | undefined {
  const more =
    items.length > 0 ? <Menu key="more" label={layers("menu.label")} items={items} /> : null;
  if (!markUndo?.offered(card.id)) return more ? [more] : undefined;
  const undo = (
    <MarkUndoButton
      key="undo"
      subject={card.name}
      busy={markUndo.busy}
      onUndo={() => markUndo.takeBack(card.id)}
    />
  );
  return more ? [undo, more] : [undo];
}

/** A refused undo says why on the page (P-10). */
export function MarkUndoRefusal({ error }: { error: ApiError | null | undefined }) {
  if (!error) return null;
  return (
    <ErrorNotice>
      <p>{t("markUndoFailed")}</p>
      <p>{refusalText(error)}</p>
    </ErrorNotice>
  );
}
