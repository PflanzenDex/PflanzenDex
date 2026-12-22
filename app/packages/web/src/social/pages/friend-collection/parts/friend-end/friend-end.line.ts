import { useCallback } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { useRequest } from "../../../../../shared/data";
import { loadOpenSwapTitles } from "../../../../api/friend-swaps-api";
import table from "../../../../social.de.json";

const tx = texts(table);

/** How many species the line names; the rest is counted, so the alert stays short at 360 px. */
const NAMED = 3;

/**
 * The line of the alert that ends a friendship (US-SOZ-03, US-QS-32, F-0261, F-0363): what follows for the open swaps with
 * this friend `name`, counted and named by their species (issue 2960). Without an open swap, or when they are not known, it
 * is the short line.
 */
export function endLine(titles: readonly (string | null)[], name: string): string {
  if (titles.length === 0) return tx("friendEnd.line");
  const named = titles
    .slice(0, NAMED)
    .map((title) => tx("friendEnd.swapTitle", { title: title ?? tx("friendEnd.speciesUnknown") }))
    .join(", ");
  const rest = titles.length - NAMED;
  const list = rest > 0 ? tx("friendEnd.swapsMore", { titles: named, count: rest }) : named;
  const key = titles.length === 1 ? "friendEnd.swaps.one" : "friendEnd.swaps.other";
  return tx(key, { count: titles.length, name, titles: list });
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
}): string {
  const { api, friendId } = props;
  const load = useCallback((t: string) => loadOpenSwapTitles(api, t, friendId), [api, friendId]);
  const swaps = useRequest({
    queryKey: ["social", "friend-open-swaps", friendId],
    token: props.token,
    load,
    enabled: props.open,
  });
  return endLine(swaps.value ?? [], props.name);
}
