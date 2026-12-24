import type { Suggestion } from "@pflanzendex/core";
import type { QueryClient } from "@/shared/data";
import type { StackStore } from "./stack-store";

/**
 * The stacks live in the cache of the data layer, one per account and zone filter (US-ENT-12): they outlast the view, and
 * sign-out drops them with everything else in the cache (P-05).
 */
const STACKS = ["discover", "stack"] as const;

export const stackKey = (account: string | undefined, zone: number | undefined) =>
  [...STACKS, account ?? "", zone ?? "all"] as const;

/** The stack kept under `key`, or the new one of `create`. */
export function stackFor(
  client: QueryClient,
  key: ReturnType<typeof stackKey>,
  create: () => StackStore,
): StackStore {
  const kept = client.getQueryData<StackStore>(key);
  if (kept !== undefined) return kept;
  client.setQueryDefaults(STACKS, { gcTime: Number.POSITIVE_INFINITY });
  const store = create();
  client.setQueryData(key, store);
  return store;
}

const stacksIn = (client: QueryClient): StackStore[] =>
  client
    .getQueriesData<StackStore>({ queryKey: STACKS })
    .flatMap(([, store]) => (store === undefined ? [] : [store]));

/** A confirmed decision takes its card out of the other stacks of the account, the zone stacks among them. */
export function forgetElsewhere(
  client: QueryClient,
  own: StackStore | null,
  species: string,
): void {
  for (const store of stacksIn(client)) if (store !== own) store.forget(species);
}

/** The card of `species` as a stack holds it, in hand or on its way to the server. */
export function cardInStacks(client: QueryClient, species: string): Suggestion | undefined {
  for (const store of stacksIn(client)) {
    const { held, pending } = store.state();
    const found = [...held, ...pending.map((e) => e.card)].find((c) => c.species === species);
    if (found !== undefined) return found;
  }
  return undefined;
}
