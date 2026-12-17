import type { ReactNode } from "react";
import { WISH_STATUS_BOUGHT } from "@pflanzendex/core";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Wishlist } from "../../wishlist-api";
import table from "../../wishlist.de.json";
import type { WishToPlant } from "../../actions/actions";
import { BoughtList } from "../bought-list/bought-list";
import { DiscardedList } from "../discarded-list/discarded-list";

const t = texts(table);

/**
 * A sub-page of the wishlist (Q-109, F-0167): "Gekauft" or "Verworfen", pushed from the menu "Mehr". It is a page of its own
 * with the chevron back to the wishes, and shows above its rows the outcome of the last write ("Wieder offen"), because the
 * list behind it is covered (P-10).
 */
export function HistoryPage(props: {
  kind: "bought" | "discarded";
  data: Wishlist;
  /** How the stored pictures of the rows are fetched privately (US-WUN-04, P-05). */
  access: PhotoAccess;
  back: PageBack;
  onReopen: (w: WishToPlant) => void;
  busy: boolean;
  outcome: ReactNode;
  onCreateSpecimen?: (w: WishToPlant) => void;
}) {
  const { data, outcome } = props;
  const bought = props.kind === WISH_STATUS_BOUGHT;
  const create = props.onCreateSpecimen ? { onCreateSpecimen: props.onCreateSpecimen } : {};
  return (
    <FullView title={t(bought ? "sub.bought" : "sub.discarded")} back={props.back}>
      {outcome}
      {bought ? (
        <BoughtList
          bought={data.bought}
          access={props.access}
          onReopen={props.onReopen}
          busy={props.busy}
          {...create}
        />
      ) : (
        <DiscardedList
          discarded={data.discarded}
          access={props.access}
          onReopen={props.onReopen}
          busy={props.busy}
        />
      )}
    </FullView>
  );
}
