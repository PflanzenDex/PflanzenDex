import { useEffect, useMemo, useRef } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../wishlist.de.json";
import {
  BOUGHT_LAYER,
  DISCARDED_LAYER,
  NEW_WISH_LAYER,
} from "../../layers/wishlist-layers/wishlist-layers";

const t = texts(table);

/** The "+" of the bar (SG-HEAD-05): it names what it creates and opens the form as a layer (`?sheet=new-wish`). */
function NewWishAction({ ready }: { ready: boolean }) {
  const { openLayer } = useLayer(NEW_WISH_LAYER);
  return (
    <Button
      type="button"
      size="icon"
      aria-label={t("controls.create")}
      aria-haspopup="dialog"
      disabled={!ready}
      onClick={(event) => openLayer(event.currentTarget)}
    >
      <Plus aria-hidden="true" className="size-5" />
    </Button>
  );
}

/**
 * The menu "Mehr" of the bar (SG-HEAD-05): the two lists of the history, "Gekauft" and "Verworfen". Both entries stay
 * while their list is empty, and the layer then says so (P-09, P-10). The layer opens from the trigger of the menu, so
 * closing it returns the focus there: the entry itself is gone when the menu closes (WCAG 2.4.3).
 */
function MoreAction({ ready }: { ready: boolean }) {
  const bought = useLayer(BOUGHT_LAYER);
  const discarded = useLayer(DISCARDED_LAYER);
  const wrap = useRef<HTMLSpanElement>(null);
  const trigger = () =>
    wrap.current?.querySelector<HTMLElement>('button[aria-haspopup="menu"]') ?? null;
  return (
    <span ref={wrap} className="contents">
      <Menu
        label={t("bar.more")}
        items={[
          { label: t("bar.bought"), disabled: !ready, onSelect: () => bought.openLayer(trigger()) },
          {
            label: t("bar.discarded"),
            disabled: !ready,
            onSelect: () => discarded.openLayer(trigger()),
          },
        ]}
      />
    </span>
  );
}

/**
 * The two trailing actions of the wishlist's bar (SG-HEAD-05, US-WUN-03): "+" ("Wunsch erfassen") and "Mehr" with
 * "Gekauft" and "Verworfen". They wait inactive while the list loads, because the layers they open are part of the loaded
 * page (SG-BTN-05); the loading text beside them says why.
 */
function wishlistBarActions(ready: boolean): PageActions {
  return [<NewWishAction key="new" ready={ready} />, <MoreAction key="more" ready={ready} />];
}

/** The page is loaded, so the layers the bar opens are there (SG-BTN-05); it is not any more when the page goes away. */
export function MarkLoaded({ onChange }: { onChange: (loaded: boolean) => void }) {
  useEffect(() => {
    onChange(true);
    return () => onChange(false);
  }, [onChange]);
  return null;
}

/**
 * The actions of the bar for the page: its own header shows them, or, below a destination's title, the host does (it
 * takes them through `onActions` and gets `null` back when the page goes away). Returns the actions the page's own header
 * must show, none while a host is there.
 */
export function useBarActions(
  host: { onActions?: (actions: PageActions | null) => void } | undefined,
  loaded: boolean,
): PageActions | undefined {
  const actions = useMemo(() => wishlistBarActions(loaded), [loaded]);
  const report = host?.onActions;
  useEffect(() => {
    if (!report) return;
    report(actions);
    return () => report(null);
  }, [report, actions]);
  return host ? undefined : actions;
}
