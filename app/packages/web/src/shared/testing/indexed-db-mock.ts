// jsdom has no IndexedDB. A small in-memory stand-in for the calls the stored answers and the stored photos make (US-QS-30):
// named databases with object stores (a key path each), indexes with a key path, `get`, `put`, `delete`, `clear`,
// `getAllKeys` and key cursors. The transactions are in `indexed-db-mock.transaction.ts`.

import {
  copy,
  later,
  transactionOver,
  type Database,
  type Failure,
  type Request,
  type Row,
  type Store,
} from "./indexed-db-mock.transaction";

export type IndexedDbFake = {
  /** Every record of the object store `store` (default: the answers), of all databases and accounts. */
  rows: (store?: string) => Row[];
  /** `blocked`: opening never succeeds; `full`: every write aborts; `broken`: opening throws. */
  fail: (how: Failure) => void;
  factory: IDBFactory;
};

/** The database as the code sees it while it opens: its object stores are made here, in the upgrade. */
const wrap = (database: Database, failure: () => Failure) => ({
  createObjectStore: (name: string, options: { keyPath: string | string[] }) => {
    const store: Store = { keyPath: options.keyPath, indexes: new Map(), rows: new Map() };
    database.set(name, store);
    return {
      createIndex: (indexName: string, keyPath: string | string[]) =>
        void store.indexes.set(indexName, keyPath),
    };
  },
  transaction: (names: string | string[], mode?: IDBTransactionMode) => {
    void mode;
    return transactionOver(database, Array.isArray(names) ? names : [names], failure);
  },
  close: () => undefined,
});

export function fakeIndexedDb(): IndexedDbFake {
  const databases = new Map<string, Database>();
  let failure: Failure;
  const current = () => failure;

  const factory = {
    open: (name: string) => {
      if (failure === "broken") throw new DOMException("no storage", "SecurityError");
      const request: Request<ReturnType<typeof wrap>> = {};
      later(() => {
        if (failure === "blocked") return request.onblocked?.();
        const created = !databases.has(name);
        const database = databases.get(name) ?? new Map<string, Store>();
        databases.set(name, database);
        request.result = wrap(database, current);
        if (created) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  } as unknown as IDBFactory;

  return {
    rows: (store = "answers") =>
      [...databases.values()].flatMap((database) => {
        const found = database.get(store);
        return found ? [...found.rows.values()].map((row) => copy(row)) : [];
      }),
    fail: (how) => void (failure = how),
    factory,
  };
}
