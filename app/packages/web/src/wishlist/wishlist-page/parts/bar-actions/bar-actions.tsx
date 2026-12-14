import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router";
import { Plus } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../wishlist.de.json";
import {
  wishSubPageAddress,
  type WishSubPage,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { NEW_WISH_LAYER } from "../../layers/wishlist-layers/wishlist-layers";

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

/** The counts the menu "Mehr" names (Q-109): how many wishes are bought and how many are discarded. */
export type HistoryCounts = { bought: number; discarded: number };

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
 * The two trailing actions of the wishlist's bar (SG-HEAD-05, US-WUN-03): "+" ("Wunsch erfassen") and "Mehr" with
 * "Gekauft (n)" and "Verworfen (n)". They wait inactive while the list loads, because the form and the counts are part of
 * the loaded page (SG-BTN-05); the loading text beside them says why.
 */
function wishlistBarActions(counts: HistoryCounts | null): PageActions {
  return [
    <NewWishAction key="new" ready={counts !== null} />,
    <MoreAction key="more" counts={counts} />,
  ];
}

/** Tells the page the counts of the loaded lists (the menu names them) and takes them back when the page goes away. */
export function ReportCounts({
  counts,
  onChange,
}: {
  counts: HistoryCounts;
  onChange: (counts: HistoryCounts | null) => void;
}) {
  const { bought, discarded } = counts;
  useEffect(() => {
    onChange({ bought, discarded });
    return () => onChange(null);
  }, [onChange, bought, discarded]);
  return null;
}

/**
 * The actions of the bar for the page: its own header shows them, or, below a destination's title, the host does (it
 * takes them through `onActions` and gets `null` back when the page goes away). Returns the actions the page's own header
 * must show, none while a host is there.
 */
export function useBarActions(
  host: { onActions?: (actions: PageActions | null) => void } | undefined,
  counts: HistoryCounts | null,
): PageActions | undefined {
  // `counts` changes only with its numbers (`ReportCounts`), so the actions are built once per change.
  const actions = useMemo(() => wishlistBarActions(counts), [counts]);
  const report = host?.onActions;
  useEffect(() => {
    if (!report) return;
    report(actions);
    return () => report(null);
  }, [report, actions]);
  return host ? undefined : actions;
}
