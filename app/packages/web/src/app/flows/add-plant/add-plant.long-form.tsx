import { Suspense } from "react";
import type { Species, Specimen } from "@pflanzendex/core";
import { CreatePlant } from "@/collection";
import { WishNote } from "@/wishlist";

/**
 * The content of the create sheet for a species that was handed over (US-BES-02, US-QS-32, SG-SHEET-09): the long form, with
 * the bought wish on its way named above it (US-WUN-05, P-10).
 */
export function LongForm(props: {
  species: Species;
  api: string;
  token: () => Promise<string | undefined>;
  wish: { title: string; onDrop: () => void } | undefined;
  onCreated: (specimen: Specimen) => void;
}) {
  return (
    <Suspense fallback={null}>
      {props.wish && <WishNote wish={props.wish} onDrop={props.wish.onDrop} className="mb-3" />}
      <CreatePlant
        species={props.species}
        api={props.api}
        token={props.token}
        onCreated={props.onCreated}
      />
    </Suspense>
  );
}
