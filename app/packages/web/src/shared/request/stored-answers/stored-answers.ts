import type {
  Query,
  QueryClient,
  QueryFunction,
  QueryFunctionContext,
  QueryKey,
} from "@tanstack/react-query";
import { accountRefusal } from "@/shared/data/write-action/tab-account/tab-account";
import { keptSub } from "@/shared/platform/browser/kept-sign-in";
import { expectStoredPhotos } from "@/shared/platform/browser/use-stored-photo.copies";
import { NETWORK_DOWN, RequestFailure } from "../query-client";
import { ACCOUNT_SHAPE, shapeOf } from "./families";
import {
  ACCOUNT_HASH,
  clearAnswers,
  readAnswer,
  removeAnswer,
  removeFamily,
  removeOtherAccounts,
  writeAnswer,
} from "./store";

// The last loaded data without a network (US-QS-30): every answer that arrives is kept on the device, and when a request
// cannot reach the server, the query takes the kept answer and then fails as it would have. The views already know what
// that looks like: data on screen and the failure "network.not_reachable".

/** Counts the deletions: what was asked for before one is neither stored nor shown after it. */
let deletions = 0;
/** After a deletion nothing is stored until an account is signed in again: the page may still be reading while it leaves. */
let closed = false;
/** The copies shown since the page was opened, the latest last, so that a page that cannot show one can drop it. */
let restored: { sub: string; hash: string }[] = [];
const installed = new WeakSet<QueryClient>();

/** The account a read belongs to, and the check that it still is that account when the answer is there (P-04). */
export function reader(): { sub: string; holds: () => boolean } | undefined {
  const sub = keptSub();
  const at = deletions;
  if (closed || sub === undefined || accountRefusal()) return undefined;
  return { sub, holds: () => deletions === at && keptSub() === sub && !accountRefusal() };
}

const unreachable = (error: unknown) =>
  error instanceof RequestFailure && error.error.code === NETWORK_DOWN;

const failed = (part: unknown) =>
  typeof part === "object" && part !== null && "error" in part && "ok" in part && part.ok === false;

/** A view may show one failed part next to the rest. Such an answer is no copy to keep: the last complete one stays. */
const partial = (data: unknown) =>
  typeof data === "object" && data !== null && Object.values(data).some(failed);

async function restore(query: Query, sub: string, holds: () => boolean): Promise<void> {
  const hash = query.queryHash;
  const copy = await readAnswer(sub, hash);
  if (!copy || !holds() || query.state.data !== undefined) return;
  // Written by an app whose answers had another shape: it cannot be shown, so it goes.
  if (copy.shape !== shapeOf(query.queryKey)) return void removeAnswer(sub, hash);
  restored.push({ sub, hash });
  query.setData(copy.data, { updatedAt: copy.at, manual: true });
}

async function persist<T>(
  queryFn: QueryFunction<T, QueryKey>,
  context: QueryFunctionContext<QueryKey>,
  query: Query,
): Promise<T> {
  const shape = shapeOf(query.queryKey);
  const me = shape === undefined ? undefined : reader();
  if (shape === undefined || !me) return queryFn(context);
  try {
    const data = await queryFn(context);
    const answer = { sub: me.sub, hash: query.queryHash, data, at: Date.now(), shape };
    if (!partial(data)) void writeAnswer(answer, me.holds);
    return data;
  } catch (error) {
    if (unreachable(error) && query.state.data === undefined)
      await restore(query, me.sub, me.holds);
    throw error;
  }
}

/**
 * Makes every query of `client` store its answer and fall back to it. The client has `networkMode: "always"`, which leaves
 * a query as it is when the network returns, so the queries that could not reach the server are read again here.
 */
export function installStoredAnswers(client: QueryClient): void {
  if (installed.has(client)) return;
  installed.add(client);
  const defaults = client.getDefaultOptions();
  client.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, persister: persist } });
  // The small pictures fill the photo hook when this module loads; a request before that waits for them (US-QS-30).
  expectStoredPhotos(import("./photos"));
  window.addEventListener("online", () => {
    void client.refetchQueries({
      type: "active",
      predicate: (query) => unreachable(query.state.error),
    });
  });
}

/** Keeps the signed-in account, so that the app can open without a network; what another account left goes (P-05). */
export function rememberAccount(account: unknown): void {
  closed = false;
  const me = reader();
  if (!me) return;
  void removeOtherAccounts(me.sub, me.holds);
  void import("./photos").then(
    (m) => m.forgetOtherAccounts(me.sub, me.holds),
    () => undefined,
  );
  const answer = { sub: me.sub, hash: ACCOUNT_HASH, data: account, at: Date.now() };
  void writeAnswer({ ...answer, shape: ACCOUNT_SHAPE }, me.holds);
}

export async function storedAccount(sub: string): Promise<unknown> {
  const copy = await readAnswer(sub, ACCOUNT_HASH);
  return copy?.shape === ACCOUNT_SHAPE ? copy.data : undefined;
}

/** Deletes everything stored on the device (sign-out, "Konto wechseln", an ended session, the end of the demo). */
export function forgetStoredAnswers(): Promise<void> {
  deletions += 1;
  closed = true;
  restored = [];
  // Both deletions are awaited: the sign-out must not leave the pictures behind (US-QS-30). A photo module that fails
  // to load has no pictures to delete.
  const photos = import("./photos").then(
    (m) => m.clearPhotos(),
    () => undefined,
  );
  return Promise.all([clearAnswers(), photos]).then(() => undefined);
}

/**
 * Drops what was read under `family`, from the cache and from the device, so that nothing paints it again: the next screen
 * loads it anew. For a setting that changes what the server puts into an answer. A read still on its way is not stored.
 */
export function forgetFamily(client: QueryClient, family: string): void {
  deletions += 1;
  void removeFamily(family);
  client.removeQueries({ queryKey: [family] });
}

/** The copies shown from now on belong to another page than the earlier ones. */
export function startPage(): void {
  restored = [];
}

/**
 * A page could not show what it was given: the copy restored last goes, from the device and from the cache. `false` when
 * the page was given no copy, so the failure is not one of a stored answer.
 */
export function dropRestored(client: QueryClient): boolean {
  const last = restored.pop();
  if (!last) return false;
  void removeAnswer(last.sub, last.hash);
  client.removeQueries({ predicate: (query) => query.queryHash === last.hash });
  return true;
}
