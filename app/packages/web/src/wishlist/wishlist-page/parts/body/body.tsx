import { WriteOutcome, type WishToPlant } from "../../../actions/actions";
import type { Wishlist } from "../../../wishlist-api";
import { WishlistLayers } from "../../layers/wishlist-layers/wishlist-layers";
import { Candidates } from "../candidates/candidates";
import { Pages } from "../pages/pages";
import type { Pushed } from "../pushed/pushed";
import { useWishWrites } from "../use-wish-writes/use-wish-writes";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * The wishlist (F-0161): the outcome of the last write, the Nachschub row and the wishes as rows in groups; a row opens the
 * page of its wish (a pushed page, F-0163), "Gekauft" and "Verworfen" are pages pushed from the menu "Mehr" (Q-109). The form
 * of a new wish is a sheet; "Wunsch erfassen" and "Mehr" are in the bar (SG-HEAD-05). One `Body` stays mounted over list and
 * pages, so the undo row of a discarded wish survives the way back.
 */
export function Body(props: {
  data: Wishlist;
  api: string;
  token: () => Promise<string | undefined>;
  pushed: Pushed | null;
  onWritten: () => void;
  onCreateSpecimen?: (w: WishToPlant) => void;
}) {
  const { data, api, token, pushed, onCreateSpecimen } = props;
  const writes = useWishWrites(api, token, props.onWritten);
  const { write, candidate, outcome, send } = writes;
  const access = { api, token };
  const outcomeNode = (
    <WriteOutcome
      done={outcome.done}
      error={outcome.error}
      {...(onCreateSpecimen ? { onCreateSpecimen } : {})}
    />
  );
  if (pushed)
    return (
      <Pages
        pushed={pushed}
        data={data}
        access={access}
        writes={writes}
        outcome={outcomeNode}
        {...(onCreateSpecimen ? { onCreateSpecimen } : {})}
      />
    );
  return (
    <Stack fill>
      {write.message ? (
        <p role="status" className="rounded-lg border border-border p-2">
          {write.message}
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
