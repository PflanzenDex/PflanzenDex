import { imageOf, titleOf } from "../../candidates";
import type { WishImage } from "../../candidates/types";
import type { WishStore } from "../../types";

export interface DiscardedDependencies {
  readonly wishes: Pick<WishStore, "discarded">;
}

export interface DiscardedWish {
  readonly id: string;
  readonly name: string;
  /** "German (name)"; just the name while no German name is known (P-08). */
  readonly title: string;
  /** The German name; `null` while none is known (P-08). A row reads its two lines from it and `name` (US-QS-32). */
  readonly german: string | null;
  /** The picture with its source, `null` while there is none (DM-WUN-01); the row shows the stored copy only. */
  readonly image: WishImage | null;
}

/** The discarded wishes (US-WUN-05) with what to do next (P-09). */
export interface DiscardedList {
  readonly discarded: readonly DiscardedWish[];
  readonly hint: { readonly text: string; readonly nextAction: string };
}

const NEXT = "Ein verworfener Wunsch bleibt zur Erinnerung gespeichert; er zählt nirgends mit.";

/** The discarded wishes of the account: they left the candidate list but are kept (P-10). Only the own ones flow in (P-04). */
export async function wishDiscarded(
  deps: DiscardedDependencies,
  userId: string,
): Promise<DiscardedList> {
  const rows = await deps.wishes.discarded(userId);
  const count = rows.length;
  return {
    discarded: rows.map((w) => ({
      id: w.id,
      name: w.name,
      title: titleOf(w),
      german: w.german,
      image: imageOf(w),
    })),
    hint: {
      text:
        count === 0
          ? "Kein Wunsch ist verworfen."
          : count === 1
            ? "1 Wunsch ist verworfen."
            : `${count} Wünsche sind verworfen.`,
      nextAction:
        count === 0
          ? "Willst du einen Wunsch nicht mehr, öffne ihn und tippe auf „Wunsch verwerfen“."
          : NEXT,
    },
  };
}
