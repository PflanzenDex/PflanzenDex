import { Suspense } from "react";
import type { Species, Specimen } from "@pflanzendex/core";
import { CreatePlant, type CreateFields } from "@/collection";
import { WishNote } from "@/wishlist";

/** What "Mehr Angaben" carries from the quick flow to the long form: the input of step 2, for the species it was entered for. */
export type Carried = { speciesId: string; start: CreateFields };

/**
 * The content of the create sheet for a species that was handed over (US-BES-02, US-QS-32, SG-SHEET-09): the long form, with
 * the bought wish on its way named above it (US-WUN-05, P-10) and the input of the quick flow that "Mehr Angaben" carried over.
 */
export function LongForm(props: {
  species: Species;
  api: string;
  token: () => Promise<string | undefined>;
  carried: Carried | null;
  wish: { title: string; onDrop: () => void } | undefined;
  onCreated: (specimen: Specimen) => void;
}) {
  const start = props.carried?.speciesId === props.species.id ? props.carried.start : undefined;
  return (
    <Suspense fallback={null}>
      {props.wish && <WishNote wish={props.wish} onDrop={props.wish.onDrop} className="mb-3" />}
      <CreatePlant
        species={props.species}
        api={props.api}
        token={props.token}
        onCreated={props.onCreated}
        start={start}
      />
    </Suspense>
  );
}
