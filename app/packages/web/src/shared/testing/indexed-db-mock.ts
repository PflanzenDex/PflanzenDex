// jsdom has no IndexedDB. A small in-memory stand-in for the calls the stored answers make (US-QS-30): one object store
// with a compound key and the index "at". Values are cloned on the way in and out, as the real one does.

type Key = readonly string[];
type Row = Record<string, unknown>;

export type IndexedDbFake = {
  /** Every record on the "device", of all accounts. */
  rows: () => Row[];
  /** `blocked`: opening never succeeds; `full`: every write aborts; `broken`: opening throws. */
  fail: (how: "blocked" | "full" | "broken" | undefined) => void;
  factory: IDBFactory;
};

type Request<T> = {
  result?: T;
  onsuccess?: () => void;
  onerror?: () => void;
  onblocked?: () => void;
  onupgradeneeded?: () => void;
};

type Failure = "blocked" | "full" | "broken" | undefined;

const later = (run: () => void) => void setTimeout(run, 0);
const at = (key: Key) => JSON.stringify(key);
const keyOf = (row: Row) => [row["sub"], row["hash"]] as Key;

/** One transaction over `data`; it ends once every request of it has answered. */
function transactionOver(data: Map<string, Row>, failure: () => Failure) {
  const tx: { oncomplete?: () => void; onabort?: () => void; onerror?: () => void } = {};
  let open = 0;
  let aborted = false;
  const settle = () =>
    later(() => {
      if (open > 0) return;
      if (aborted) tx.onabort?.();
      else tx.oncomplete?.();
    });
  function ask<T>(work: () => T): Request<T> {
    const request: Request<T> = {};
    open += 1;
    later(() => {
      open -= 1;
      if (!aborted) {
        request.result = work();
        request.onsuccess?.();
      }
      settle();
    });
    return request;
  }
  const store = {
    get: (key: Key) => ask(() => structuredClone(data.get(at(key)))),
    put: (row: Row) =>
      ask(() => {
        if (failure() === "full") aborted = true;
        else data.set(at(keyOf(row)), structuredClone(row));
      }),
    delete: (key: Key) => ask(() => void data.delete(at(key))),
    clear: () => ask(() => data.clear()),
    index: () => ({
      getAllKeys: () =>
        ask(() => [...data.values()].sort((a, b) => Number(a["at"]) - Number(b["at"])).map(keyOf)),
    }),
  };
  return Object.assign(tx, { objectStore: () => store });
}

export function fakeIndexedDb(): IndexedDbFake {
  const data = new Map<string, Row>();
  let failure: Failure;
  let upgraded = false;
  const db = {
    createObjectStore: () => ({ createIndex: () => undefined }),
    transaction: () => transactionOver(data, () => failure),
    close: () => undefined,
  };

  const factory = {
    open: () => {
      if (failure === "broken") throw new DOMException("no storage", "SecurityError");
      const request: Request<typeof db> = {};
      later(() => {
        if (failure === "blocked") return request.onblocked?.();
        request.result = db;
        if (!upgraded) request.onupgradeneeded?.();
        upgraded = true;
        request.onsuccess?.();
      });
      return request;
    },
  } as unknown as IDBFactory;

  return {
    rows: () => [...data.values()].map((row) => structuredClone(row)),
    fail: (how) => void (failure = how),
    factory,
  };
}
