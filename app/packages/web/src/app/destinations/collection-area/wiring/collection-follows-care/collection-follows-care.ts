import { useEffect } from "react";
import { useQueryClient } from "@/shared/data";

// The first key part of each module's queries (as in `today-follows-writes`): the keys of a module start with it.
const CARE = "care"; // treatments, care phases, measurements
const COLLECTION = ["collection"] as const; // specimens, their cards and hints

/**
 * The tiles of the plants follow the writes of the care data (US-QS-32, P-10): a measurement shows as the last measurement and
 * as the state of its tile ("Vergeilt/dünn"). "Messen" and the plant's layer are sheets above the list now, so the list stays
 * mounted and no longer loads again when the keeper comes back to it. When a query of the care module is invalidated, the
 * queries of the collection load again; several writes of one tick load them once. Only an invalidation counts, and the
 * collection never invalidates the care queries, so there is no loop.
 */
export function useCollectionFollowsCare(): void {
  const client = useQueryClient();
  useEffect(() => {
    let due = false;
    return client.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "invalidate") return;
      if (event.query.queryKey[0] !== CARE || due) return;
      due = true;
      queueMicrotask(() => {
        due = false;
        void client.invalidateQueries({ queryKey: COLLECTION });
      });
    });
  }, [client]);
}
