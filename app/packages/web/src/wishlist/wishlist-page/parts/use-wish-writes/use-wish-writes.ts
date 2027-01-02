import { useCallback, useState } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { namedSpecies, writtenName, type NamedSpecies } from "@/shared/species-name/species-name";
import { createKey, useWriteAction, type SaveTap } from "../../../../shared/data";
import { useCandidateWrite } from "../../../actions/actions";
import { useRepair } from "../../../hints/duplicate-wishes/duplicate-wishes";
import { createWish, type WishInput } from "../../../wishlist-api";
import table from "../../../wishlist.de.json";

type Last = "write" | "repair";

const ui = texts(table);

/**
 * The writes of the wishlist screen (US-QS-22): recording a wish, buying, discarding and repairing duplicates. The outcome
 * shown is the one of the write that ran last (P-10): an older one never lingers.
 */
export function useWishWrites(
  api: string,
  token: () => Promise<string | undefined>,
  onWritten: () => void,
) {
  const write = useWriteAction(token, onWritten);
  const [last, setLast] = useState<Last>("write");
  // The species the saved line names, so it can set the scientific name in italics (SG-TYPE-06).
  const [named, setNamed] = useState<NamedSpecies>();
  // The wish the last write was about: the page of a wish says the outcome of its own writes only (US-QS-34).
  const [about, setAbout] = useState<string | null>(null);
  const ran = (by: Last) => (id: string) => {
    setLast(by);
    setAbout(id);
  };
  const candidate = useCandidateWrite(api, token, onWritten, ran("write"));
  const repair = useRepair(api, token, onWritten, ran("repair"));
  // A step to a neighbour leaves that outcome to the list: shown again on its wish, it would take the focus from the step.
  const forget = useCallback(() => setAbout(null), []);
  const outcome =
    last === "repair"
      ? { done: repair.done && { hint: repair.done, toPlant: null }, error: repair.error }
      : candidate;
  const send = async (input: WishInput, tap: SaveTap): Promise<boolean> => {
    let saved = false;
    const species = namedSpecies(input.name, input.german);
    setNamed(species);
    await write.run(
      async (t, opts) => {
        const r = await createWish(api, t, input, opts);
        saved = r.ok;
        return r;
      },
      ui("wish.saved", { name: species ? writtenName(species) : input.name }),
      // A create: the operation only, the wish's fields are the body (US-QS-03).
      createKey("wish", "create"),
      tap.onBuffered,
    );
    if (saved) setLast("write");
    return saved;
  };
  return { write, named, candidate, repair, outcome, send, about, forget };
}
