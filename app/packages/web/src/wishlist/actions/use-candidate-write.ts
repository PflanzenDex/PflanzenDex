import type { Candidate } from "@pflanzendex/core";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { useSay } from "@/shared/platform/announcer/use-say";
import { germanNameOf } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey } from "../../shared/data";
import { buyWish, discardWish, reopenWish, storeWishImage } from "../wishlist-api";
import { setWishZone } from "./set-wish-zone";
import table from "../wishlist.de.json";
import { imageStored, useWishRun, type Token, type WishToPlant } from "./use-wish-run";

export type { Outcome, Token, WishToPlant } from "./use-wish-run";

const t = texts(table);

/** The name a short line uses: the German name, else the scientific one (SG-TYPE-08). */
const shortName = (c: Candidate): string => germanNameOf(c.name, c.german) ?? c.name;

/**
 * "Gekauft" (US-WUN-03) and "Wunsch verwerfen" (US-WUN-05) on a candidate, "Wieder offen" (US-WUN-03) on a bought or
 * discarded wish: the answer of the server says what happened and what comes next (P-09, P-10). A discard is not asked
 * about: it works at once, and its row stays in its place as "Wunsch „Name“ verworfen · Rückgängig" for the undo window
 * (`held`, SG-FEED-01, SG-FEED-03, US-QS-32); "Rückgängig" runs "Wieder offen". Each of `buy` and `discard` resolves with
 * whether the write worked, so the page of the wish can leave once it did. `setZone` (US-WUN-01) changes the target zone of
 * an open wish (`null` clears it) and resolves the same way; the page stays, and the reload shows the new zone and rank.
 */
export function useCandidateWrite(
  api: string,
  token: Token,
  onWritten: () => void,
  onRun: () => void,
) {
  const { write, done, setDone, run } = useWishRun(token, onWritten, onRun);
  const undo = useUndo<Candidate>();
  const say = useSay();
  const { hold, release } = undo;
  return {
    buy: (c: Candidate) => run(c, (tok, o) => buyWish(api, tok, c.id, o), "buy"),
    /** `index` is the place of the wish in the list the keeper left: its row, with the undo, takes it. */
    discard: (c: Candidate, index: number) =>
      run(
        c,
        (tok, o) => discardWish(api, tok, c.id, o),
        "discard",
        () => {
          setDone(null);
          hold(
            [{ key: c.id, group: c.id, item: c, index, undoable: true }],
            t("discard.done", { name: shortName(c) }),
          );
        },
      ),
    /** The key carries the zone, so a repeat of the same pick keeps its key and another zone is another write (US-QS-03). */
    setZone: (c: Candidate, zoneId: string | null) =>
      run(
        c,
        (tok, o) => setWishZone(api, tok, { wishId: c.id, targetZoneId: zoneId }, o),
        `zone:${zoneId ?? "unknown"}`,
      ),
    reopen: (w: WishToPlant) => run(w, (tok, o) => reopenWish(api, tok, w.id, o), "reopen"),
    /** The undo of a held row: the wish is open again and its row comes back (P-03: through "Wieder offen"). */
    undoDiscard: (c: Candidate) =>
      run(
        c,
        (tok, o) => reopenWish(api, tok, c.id, o),
        "reopen",
        () => {
          setDone(null);
          release(c.id);
          say(t("discard.undone", { name: shortName(c) }));
        },
      ),
    storeImage: (c: Candidate) => {
      onRun();
      const send: Parameters<typeof write.run>[0] = async (tok, o) => {
        const r = await storeWishImage(api, tok, c.id, o);
        setDone(r.ok ? imageStored(c) : null);
        return r;
      };
      void write.run(send, "", entityKey("wish", c.id, "image"));
    },
    held: undo.held,
    done,
    running: write.running,
    error: write.error,
  };
}
