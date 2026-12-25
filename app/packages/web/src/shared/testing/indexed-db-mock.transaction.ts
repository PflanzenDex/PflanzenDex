// The transactions of the in-memory IndexedDB stand-in (see `indexed-db-mock.ts`, US-QS-30): the queued requests, the key
// cursors and the object stores as one transaction offers them. Values are copied on the way in and out, as the real one does.

export type Row = Record<string, unknown>;
export type Key = unknown;
export type Entry = { key: Key; primaryKey: Key };
export type Failure = "blocked" | "full" | "broken" | undefined;

export type Request<T> = {
  result?: T;
  onsuccess?: () => void;
  onerror?: () => void;
  onblocked?: () => void;
  onupgradeneeded?: () => void;
};

type Tx = { oncomplete?: () => void; onabort?: () => void; onerror?: () => void };

export type Store = {
  keyPath: string | string[];
  indexes: Map<string, string | string[]>;
  rows: Map<string, Row>;
};
export type Database = Map<string, Store>;

/** The requests of one transaction: each runs later, unless the transaction has aborted (see `queueOf`). */
type Queue = {
  ask: <T>(work: () => T) => Request<T>;
  cursor: (entries: () => Entry[]) => Request<unknown>;
  abort: () => void;
};

export const later = (run: () => void) => void setTimeout(run, 0);
const at = (key: Key) => JSON.stringify(key);

/** The key of a row for a key path: one property, or the values of several, as IndexedDB reads them. */
const keyFrom = (row: Row, path: string | string[]): Key =>
  Array.isArray(path) ? path.map((part) => row[part]) : row[path];

/** Orders keys as IndexedDB does for numbers, strings and arrays of them. */
function compare(a: Key, b: Key): number {
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const order = compare(a[i], b[i]);
      if (order !== 0) return order;
    }
    return a.length - b.length;
  }
  if (
    (typeof a === "number" && typeof b === "number") ||
    (typeof a === "string" && typeof b === "string")
  )
    return a < b ? -1 : a > b ? 1 : 0;
  return 0;
}

/** A copy of plain data (objects and arrays); anything else, a Blob included, is kept as it is. */
export function copy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copy) as T;
  if (
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  )
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)])) as T;
  return value;
}

/** The queue of one transaction: it ends (`tx` hears it) once every request of it has answered. */
function queueOf(tx: Tx): Queue {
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
  /** A cursor over the entries as they are when its first step runs, so the writes queued before it count. */
  function cursor(entries: () => Entry[]): Request<unknown> {
    const request: Request<unknown> = {};
    let list: Entry[] | undefined;
    let position = 0;
    const step = () => {
      open += 1;
      later(() => {
        open -= 1;
        if (!aborted) {
          list ??= entries();
          const entry = list[position];
          request.result = entry && {
            key: entry.key,
            primaryKey: entry.primaryKey,
            continue: () => {
              position += 1;
              step();
            },
          };
          request.onsuccess?.();
        }
        settle();
      });
    };
    step();
    return request;
  }
  return { ask, cursor, abort: () => void (aborted = true) };
}

/** One object store as a transaction offers it: the calls run through the transaction's queue. */
function storeView(database: Database, name: string, failure: () => Failure, queue: Queue) {
  const store = database.get(name) as Store;
  const primary = (row: Row) => keyFrom(row, store.keyPath);
  const sorted = (path: string | string[]): Entry[] =>
    [...store.rows.values()]
      .map((row) => ({ key: keyFrom(row, path), primaryKey: primary(row) }))
      .sort((a, b) => compare(a.key, b.key));
  return {
    get: (key: Key) => queue.ask(() => copy(store.rows.get(at(key)))),
    put: (row: Row) =>
      queue.ask(() => {
        if (failure() === "full") queue.abort();
        else store.rows.set(at(primary(row)), copy(row));
      }),
    delete: (key: Key) => queue.ask(() => void store.rows.delete(at(key))),
    clear: () => queue.ask(() => store.rows.clear()),
    openKeyCursor: () => queue.cursor(() => sorted(store.keyPath)),
    index: (indexName: string) => {
      const path = store.indexes.get(indexName) as string | string[];
      return {
        getAllKeys: () => queue.ask(() => sorted(path).map((entry) => entry.primaryKey)),
        openKeyCursor: () => queue.cursor(() => sorted(path)),
      };
    },
  };
}

/** One transaction over `database`, with a view of each of its object stores. */
export function transactionOver(database: Database, names: string[], failure: () => Failure) {
  const tx: Tx = {};
  const queue = queueOf(tx);
  const stores = new Map(names.map((name) => [name, storeView(database, name, failure, queue)]));
  return Object.assign(tx, { objectStore: (name: string) => stores.get(name) });
}
