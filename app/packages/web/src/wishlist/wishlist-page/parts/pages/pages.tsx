import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import type { Candidate, CandidateList } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import {
  wishAddress,
  WISHLIST_MODE_ADDRESS,
} from "@/shared/patterns/navigation/navigation/navigation";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useShownInWalk, useWalk, type Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { WalkArea } from "@/shared/patterns/navigation/walk/walk-area/walk-area";
import type { WishToPlant } from "../../../actions/actions";
import { DuplicateNote } from "../../../hints/duplicate-wishes/duplicate-wishes";
import { HistoryPage } from "../../../history/history-page/history-page";
import type { Wishlist } from "../../../wishlist-api";
import { WishPage, wishSteps } from "../../../wish-page/wish-page";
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
function GoneWish({ back, outcome, walk }: { back: PageBack; outcome: ReactNode; walk: Walk }) {
  const actions = wishSteps(walk);
  useShownInWalk(walk, t("wish.gone.title"));
  return (
    <FullView title={t("wish.title")} back={back} {...(actions ? { actions } : {})}>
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

/**
 * The wish on the page, for a write that answers late: only the page it was sent from leaves for the list. A step from one
 * wish to another also leaves the outcome of the last write behind.
 */
function useShownWish(wish: string | null, forget: () => void) {
  const shown = useRef(wish);
  useLayoutEffect(() => {
    if (shown.current !== null && wish !== null && shown.current !== wish) forget();
    shown.current = wish;
  }, [wish, forget]);
  useLayoutEffect(
    () => () => {
      shown.current = null;
    },
    [],
  );
  return shown;
}

type PagesProps = {
  pushed: Pushed;
  data: Wishlist;
  access: { api: string; token: () => Promise<string | undefined> };
  writes: Pick<Writes, "candidate" | "repair" | "about" | "forget">;
  outcome: ReactNode;
  onCreateSpecimen?: (w: WishToPlant) => void;
};

type OneWishProps = Pick<PagesProps, "data" | "access" | "writes" | "outcome"> & {
  c: Candidate;
  back: { label: string; onBack: () => void };
  walk: Walk;
  shown: RefObject<string | null>;
};

/** The page of one open wish with its writes. Each wish has its own: what was typed or opened on one stays there. */
function OneWish({ c, data, access, writes, outcome, back, walk, shown }: OneWishProps) {
  const { candidate, repair } = writes;
  const { rank, total } = rankOf(data.list, c);
  const at = data.list.candidates.findIndex((x) => x.id === c.id);
  const here = async (write: Promise<boolean>) => (await write) && shown.current === c.id;
  return (
    <WishPage
      c={c}
      rank={rank}
      total={total}
      access={access}
      back={back}
      busy={candidate.running}
      onBuy={(w) => here(candidate.buy(w))}
      onDiscard={(w) => here(candidate.discard(w, at))}
      onStoreImage={candidate.storeImage}
      zone={{ zones: data.list.zones, onPick: candidate.setZone }}
      outcome={outcome}
      duplicate={<DuplicateNote wishId={c.id} list={data.list} repair={repair} />}
      walk={walk}
    />
  );
}

/**
 * The pages above the list (F-0163, Q-109): the page of a wish with its actions, or the bought or the discarded wishes. A
 * discard leaves the page for the list, where the undo row waits (the `back` of the page). The page of a wish steps to its
 * neighbours (US-QS-34); the bought and discarded wishes have none.
 */
export function Pages({ pushed, data, access, writes, outcome, onCreateSpecimen }: PagesProps) {
  const { candidate } = writes;
  const parent = useParentBack("collection", "wish");
  const back = { label: parent.label, onBack: parent.onBack };
  const create = onCreateSpecimen ? { onCreateSpecimen } : {};
  const walk = useWalk({
    id: pushed.wish ?? "",
    address: wishAddress,
    off: pushed.wish === null,
    below: parent.parent,
  });
  const shown = useShownWish(pushed.wish, writes.forget);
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
  // Only the outcome of a write on this wish: the one of another would read as its own.
  const own = writes.about === pushed.wish ? outcome : null;
  return (
    <WalkArea walk={walk}>
      {c ? (
        <OneWish
          key={c.id}
          c={c}
          data={data}
          access={access}
          writes={writes}
          outcome={own}
          back={back}
          walk={walk}
          shown={shown}
        />
      ) : (
        <GoneWish back={back} outcome={own} walk={walk} />
      )}
    </WalkArea>
  );
}
