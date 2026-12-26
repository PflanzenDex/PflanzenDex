import { useCallback, type ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { useRequest } from "../../../../../shared/data";
import { loadOpenSwaps, type OpenSwapSpecies } from "../../../../api/friend-swaps-api";
import { namedSpecies, nameInText } from "@/shared/species-name/species-name";
import table from "../../../../social.de.json";

const tx = texts(table);

/** How many species the line names; the rest is counted, so the alert stays short at 360 px. */
const NAMED = 3;

/**
 * The line of the alert that ends a friendship (US-SOZ-03, US-QS-32, F-0261, F-0363): what follows for the open swaps with
 * this friend `name`, counted and named by their species (issue 2960), German name first, a scientific name in italics
 * (SG-TYPE-06). Without an open swap, or when they are not known, it is the short line.
 */
export function endLine(species: readonly OpenSwapSpecies[], name: string): ReactNode {
  if (species.length === 0) return tx("friendEnd.line");
  const shown = species.slice(0, NAMED);
  const named = shown
    .map((s) =>
      tx("friendEnd.swapTitle", {
        title: s.german ?? s.scientific ?? tx("friendEnd.speciesUnknown"),
      }),
    )
    .join(", ");
  const rest = species.length - NAMED;
  const list = rest > 0 ? tx("friendEnd.swapsMore", { titles: named, count: rest }) : named;
  const key = species.length === 1 ? "friendEnd.swaps.one" : "friendEnd.swaps.other";
  return nameInText(
    tx(key, { count: species.length, name, titles: list }),
    shown.flatMap((s) => namedSpecies(s.scientific, s.german) ?? []),
  );
}

/**
 * The line for the alert of one friend. The swaps load when the alert opens, not with the page: ending a friendship is rare. A
 * load that fails or is still running leaves the short line, and the keeper can end the friendship all the same (P-10).
 */
export function useEndLine(props: {
  api: string;
  token: () => Promise<string | undefined>;
  friendId: string;
  name: string;
  open: boolean;
}): ReactNode {
  const { api, friendId } = props;
  const load = useCallback((t: string) => loadOpenSwaps(api, t, friendId), [api, friendId]);
  const swaps = useRequest({
    queryKey: ["social", "friend-open-swaps", friendId],
    token: props.token,
    load,
    enabled: props.open,
  });
  return endLine(swaps.value ?? [], props.name);
}
