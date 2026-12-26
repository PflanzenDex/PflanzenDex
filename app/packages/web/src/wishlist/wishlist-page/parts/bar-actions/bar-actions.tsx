import { useLayoutEffect, useMemo } from "react";
import { useNavigate } from "react-router";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  AddAction,
  listStatusOf,
  useReportActions,
  type ReportActions,
} from "@/shared/patterns/navigation/page-header/add-action/add-action";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../wishlist.de.json";
import {
  wishSubPageAddress,
  type WishSubPage,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { NEW_WISH_LAYER, ZONE_PARAM } from "../../layers/wishlist-layers/wishlist-layers";

const t = texts(table);

/** The "+" of the bar (SG-HEAD-05): it names what it creates and opens the form as a layer (`?sheet=new-wish`). */
function NewWishAction({ ready, restockZone }: { ready: boolean; restockZone: string | null }) {
  const { openLayer } = useLayer(NEW_WISH_LAYER);
  return (
    <AddAction
      label={t("controls.create")}
      opensDialog
      onAdd={ready ? (from) => openLayer(from, { [ZONE_PARAM]: restockZone }) : undefined}
    />
  );
}

/**
 * What the bar takes from the loaded lists: how many wishes are bought and how many are discarded, which the menu "Mehr"
 * names (Q-109), how many rows the list of open wishes has (a wish that waits for its undo included), and the zone of the
 * restock row, with which the "+" starts the form (Q-110).
 */
export type HistoryCounts = {
  bought: number;
  discarded: number;
  open: number;
  restockZone: string | null;
};

/**
 * The menu "Mehr" of the bar (SG-HEAD-05, Q-109): "Gekauft (n)" and "Verworfen (n)", which lead to their own pages. Both entries
 * stay while their list is empty, and the page then says so (P-09, P-10). The page is pushed, so Back returns to the list.
 */
function MoreAction({ counts }: { counts: HistoryCounts | null }) {
  const navigate = useNavigate();
  const open = (kind: WishSubPage) => () =>
    void navigate(wishSubPageAddress(kind), { state: pushedState() });
  return (
    <Menu
      label={t("bar.more")}
      items={[
        {
          label: t("bar.bought", { count: String(counts?.bought ?? 0) }),
          disabled: counts === null,
          onSelect: open("bought"),
        },
        {
          label: t("bar.discarded", { count: String(counts?.discarded ?? 0) }),
          disabled: counts === null,
          onSelect: open("discarded"),
        },
      ]}
    />
  );
}

/**
 * The trailing actions of the wishlist's bar (SG-HEAD-05, US-WUN-03): "Mehr" with "Gekauft (n)" and "Verworfen (n)" and,
 * last as in every view of the Sammlung, "+" ("Wunsch erfassen"). They wait inactive while the list loads, because the
 * form and the counts are part of the loaded page (SG-BTN-05); the loading text beside them says why. Without an open wish
 * the empty state has the one action, so no "+" stands in the bar (US-QS-32).
 */
function wishlistBarActions(counts: HistoryCounts | null): PageActions {
  const more = <MoreAction key="more" counts={counts} />;
  if (counts?.open === 0) return [more];
  const restockZone = counts?.restockZone ?? null;
  return [more, <NewWishAction key="add" ready={counts !== null} restockZone={restockZone} />];
}

/** Tells the page the counts of the loaded lists (the menu names them) and takes them back when the page goes away. */
export function ReportCounts({
  counts,
  onChange,
}: {
  counts: HistoryCounts;
  onChange: (counts: HistoryCounts | null) => void;
}) {
  const { bought, discarded, open, restockZone } = counts;
  useLayoutEffect(() => {
    onChange({ bought, discarded, open, restockZone });
    return () => onChange(null);
  }, [onChange, bought, discarded, open, restockZone]);
  return null;
}

/**
 * The actions of the bar for the page: its own header shows them, or, below a destination's title, the host does (it
 * takes them through `onActions` and gets `null` back when the page goes away). Returns the actions the page's own header
 * must show, none while a host is there.
 */
export function useBarActions(
  host: { onActions?: ReportActions } | undefined,
  counts: HistoryCounts | null,
  failed: boolean,
): PageActions | undefined {
  // `counts` changes only with its numbers (`ReportCounts`), so the actions are built once per change.
  const actions = useMemo(() => wishlistBarActions(counts), [counts]);
  const status = listStatusOf(counts ? counts.open : null, failed);
  const own = useReportActions(host?.onActions, actions, status);
  return host ? undefined : own;
}
