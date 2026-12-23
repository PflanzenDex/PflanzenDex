import { Suspense } from "react";
import type { Species, Specimen } from "@pflanzendex/core";
import { CreatePlant } from "@/collection";
import { WishNote } from "@/wishlist";
import { Stack } from "@/shared/patterns/layout/stack/stack";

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
      {/* The column stays when the wish is dropped, so the form below keeps what was typed. */}
      <Stack>
        {props.wish && <WishNote wish={props.wish} onDrop={props.wish.onDrop} />}
        <CreatePlant
          species={props.species}
          api={props.api}
          token={props.token}
          onCreated={props.onCreated}
        />
      </Stack>
    </Suspense>
  );
}
