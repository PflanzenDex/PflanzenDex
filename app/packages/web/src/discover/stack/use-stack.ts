import { useEffect, useState, useSyncExternalStore } from "react";
import {
  SIGN_IN,
  entityKey,
  runRepeat,
  todayLocal,
  useQueryClient,
  type QueryClient,
  type Response,
} from "@/shared/data";
import { saveDeckCards } from "@/shared/platform/browser/deck-position";
import { readDeckCards } from "@/shared/platform/browser/deck-position.cards";
import { decideSuggestion, loadStack, undoSuggestionDecision } from "../discover-page/discover-api";
import { forgetElsewhere, stackFor, stackKey } from "./stack-cache";
import type { StackState } from "./stack-types";
import { createStackStore, type StackIo, type StackStore } from "./stack-store";

export interface StackSource {
  readonly api: string;
  readonly token: () => Promise<string | undefined>;
  /** The signed-in account: the stack is its own, and the unfiltered one is kept on the device (P-05). */
  readonly account?: string | undefined;
  /** Only species of this light zone 2 to 4 (US-ENT-07). */
  readonly zone?: number | undefined;
}

/** Runs a request with the token of the keeper; without a sign-in the answer says so (P-10). */
async function signedIn<T>(
  token: StackSource["token"],
  run: (t: string) => Promise<Response<T>>,
): Promise<Response<T>> {
  const t = await token();
  return t ? run(t) : { ok: false, error: SIGN_IN };
}

/** The account whose unfiltered stack is kept on the device; `null`: nothing is kept (no account, or a zone stack). */
const keeper = ({ account, zone }: StackSource) =>
  account !== undefined && zone === undefined ? account : null;

/** The requests of one stack, each write under the repeat-guard key of its own action (US-QS-03). */
function stackIo(source: StackSource, client: QueryClient, own: () => StackStore): StackIo {
  const { api, token, account, zone } = source;
  const kept = keeper(source);
  return {
    read: (query) => signedIn(token, (t) => loadStack(api, t, { ...query, zone })),
    write: (species, decision) =>
      runRepeat(entityKey("species", species, `decide:${decision}`), (key) =>
        signedIn(token, (t) => decideSuggestion(api, t, { species, decision }, { key })),
      ),
    takeBack: (species) =>
      runRepeat(entityKey("species", species, "undo"), (key) =>
        signedIn(token, (t) => undoSuggestionDecision(api, t, species, { key })),
      ),
    alive: () => client.getQueryData(stackKey(account, zone)) === own(),
    ...(kept === null ? {} : { keep: (cards) => saveDeckCards(kept, todayLocal(), cards) }),
    settled: (species) => forgetElsewhere(client, own(), species),
  };
}

/** The stack of this account and zone as it is kept, made from the cards on the device when there is none yet. */
function openStack(source: StackSource, client: QueryClient): StackStore {
  return stackFor(client, stackKey(source.account, source.zone), () => {
    const kept = keeper(source);
    const cards = kept === null ? null : readDeckCards(kept, todayLocal());
    const created: StackStore = createStackStore(
      cards ?? [],
      stackIo(source, client, () => created),
    );
    return created;
  });
}

/** The stack of suggestions for the view (US-ENT-12): its state, and the store that the keeper acts on. */
export function useStack(source: StackSource): { store: StackStore; state: StackState } {
  const client = useQueryClient();
  const [store] = useState(() => openStack(source, client));
  const { api, token, account, zone } = source;
  useEffect(() => {
    store.connect(stackIo({ api, token, account, zone }, client, () => store));
  }, [store, client, api, token, account, zone]);
  useEffect(() => store.refill(), [store]);
  const state = useSyncExternalStore(store.subscribe, store.state);
  return { store, state };
}
