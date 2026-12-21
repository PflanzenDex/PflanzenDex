import type { ReactNode } from "react";
import type { Candidate, CandidateList } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { WISHLIST_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { WishToPlant } from "../../../actions/actions";
import { DuplicateNote } from "../../../hints/duplicate-wishes/duplicate-wishes";
import { HistoryPage } from "../../../history/history-page/history-page";
import type { Wishlist } from "../../../wishlist-api";
import { WishPage } from "../../../wish-page/wish-page";
import table from "../../../wishlist.de.json";
import type { Pushed } from "../pushed/pushed";
import type { useWishWrites } from "../use-wish-writes/use-wish-writes";

const t = texts(table);
type Writes = ReturnType<typeof useWishWrites>;

/**
 * The place of a wish among the wishes that count for the question "wohin mit der Pflanze" (F-0163): those with a target zone
 * from 2 to 4, in the order of the server. A wish without such a zone has no rank and says so instead of guessing (P-08).
 */
function rankOf(list: CandidateList, c: Candidate): { rank: number | null; total: number } {
  const counted = list.candidates.filter(
    (w) =>
      w.zone !== null && w.priority.kind !== "zone_unknown" && w.priority.kind !== "zone_outside",
  );
  const at = counted.findIndex((w) => w.id === c.id);
  return { rank: at < 0 ? null : at + 1, total: counted.length };
}

/**
 * The page of a wish that is not open any more (bought, discarded or deleted, or an address that names none): a way back (P-09).
 * It shows the outcome of the last write, so a deleted duplicate does not vanish without a word (P-10).
 */
function GoneWish({ back, outcome }: { back: PageBack; outcome: ReactNode }) {
  return (
    <FullView title={t("wish.title")} back={back}>
      {outcome}
      <EmptyState
        title={t("wish.gone.title")}
        description={t("wish.gone.description")}
        action={{ label: t("wish.gone.action"), to: WISHLIST_MODE_ADDRESS, replace: true }}
        level={2}
      />
    </FullView>
  );
}

type PagesProps = {
  pushed: Pushed;
  data: Wishlist;
  access: { api: string; token: () => Promise<string | undefined> };
  writes: Pick<Writes, "candidate" | "repair">;
  outcome: ReactNode;
  onCreateSpecimen?: (w: WishToPlant) => void;
};

/**
 * The pages above the list (F-0163, Q-109): the page of a wish with its actions, or the bought or the discarded wishes. A
 * discard leaves the page for the list, where the undo row waits (the `back` of the page).
 */
export function Pages({ pushed, data, access, writes, outcome, onCreateSpecimen }: PagesProps) {
  const { candidate, repair } = writes;
  const parent = useParentBack("collection", "wish");
  const back = { label: parent.label, onBack: parent.onBack };
  const create = onCreateSpecimen ? { onCreateSpecimen } : {};
  if (pushed.wish === null)
    return (
      <HistoryPage
        kind={pushed.sub}
        data={data}
        access={access}
        back={back}
        onReopen={(w) => void candidate.reopen(w)}
        busy={candidate.running}
        outcome={outcome}
        {...create}
      />
    );
  const c = data.list.candidates.find((w) => w.id === pushed.wish);
  if (!c) return <GoneWish back={back} outcome={outcome} />;
  const { rank, total } = rankOf(data.list, c);
  return (
    <WishPage
      c={c}
      rank={rank}
      total={total}
      access={access}
      back={back}
      busy={candidate.running}
      onBuy={candidate.buy}
      onDiscard={(w) =>
        candidate.discard(
          w,
          data.list.candidates.findIndex((x) => x.id === w.id),
        )
      }
      onStoreImage={candidate.storeImage}
      zone={{ zones: data.list.zones, onPick: candidate.setZone }}
      outcome={outcome}
      duplicate={<DuplicateNote wishId={c.id} list={data.list} repair={repair} />}
    />
  );
}
