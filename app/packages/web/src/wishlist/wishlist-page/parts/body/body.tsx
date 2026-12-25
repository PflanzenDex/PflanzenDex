import type { Candidate } from "@pflanzendex/core";
import { WriteOutcome, type WishToPlant } from "../../../actions/actions";
import type { Wishlist } from "../../../wishlist-api";
import { WishlistLayers } from "../../layers/wishlist-layers/wishlist-layers";
import { Candidates } from "../candidates/candidates";
import { restockZoneOf } from "../nachschub/nachschub";
import { Pages } from "../pages/pages";
import type { Pushed } from "../pushed/pushed";
import { useWishWrites } from "../use-wish-writes/use-wish-writes";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { placeHeld, type Held } from "@/shared/feedback/undo-row/use-undo";
import { ReportCounts, type HistoryCounts } from "../bar-actions/bar-actions";
import { nameInText } from "@/shared/species-name/species-name";

/** What the bar names: a discarded wish still fills its row until the undo window ends (SG-FEED-03). */
const countsOf = (data: Wishlist, held: readonly Held<Candidate>[]): HistoryCounts => ({
  bought: data.bought.bought.length,
  discarded: data.discarded.discarded.length,
  open: placeHeld(data.list.candidates, held, (c) => c.id).length,
  restockZone: restockZoneOf(data.list.replenishment.zones),
});

type BodyProps = {
  data: Wishlist;
  api: string;
  token: () => Promise<string | undefined>;
  pushed: Pushed | null;
  onWritten: () => void;
  onCounts: (counts: HistoryCounts | null) => void;
  onCreateSpecimen?: (w: WishToPlant) => void;
};

/**
 * The wishlist (F-0161): the outcome of the last write, the Nachschub row and the wishes as rows in groups; a row opens the
 * page of its wish (a pushed page, F-0163), "Gekauft" and "Verworfen" are pages pushed from the menu "Mehr" (Q-109). The form
 * of a new wish is a sheet; "Wunsch erfassen" and "Mehr" are in the bar (SG-HEAD-05). One `Body` stays mounted over list and
 * pages, so the undo row of a discarded wish survives the way back.
 */
export function Body(props: BodyProps) {
  const { data, api, token, pushed, onCreateSpecimen } = props;
  const writes = useWishWrites(api, token, props.onWritten);
  const { write, named, candidate, outcome, send } = writes;
  const access = { api, token };
  const outcomeNode = (
    <WriteOutcome
      done={outcome.done}
      error={outcome.error}
      {...(onCreateSpecimen ? { onCreateSpecimen } : {})}
    />
  );
  const counts = <ReportCounts counts={countsOf(data, candidate.held)} onChange={props.onCounts} />;
  if (pushed)
    return (
      <>
        {counts}
        <Pages
          pushed={pushed}
          data={data}
          access={access}
          writes={writes}
          outcome={outcomeNode}
          {...(onCreateSpecimen ? { onCreateSpecimen } : {})}
        />
      </>
    );
  return (
    <Stack fill>
      {counts}
      {write.message ? (
        <p role="status" className="rounded-lg border border-border p-3">
          {nameInText(write.message, named)}
        </p>
      ) : null}
      {outcomeNode}
      <Candidates
        list={data.list}
        held={candidate.held}
        onUndo={(c) => void candidate.undoDiscard(c)}
        busy={candidate.running}
        access={access}
      />
      <WishlistLayers
        zones={data.list.zones}
        access={access}
        running={write.running}
        error={write.error}
        onSend={send}
      />
    </Stack>
  );
}
