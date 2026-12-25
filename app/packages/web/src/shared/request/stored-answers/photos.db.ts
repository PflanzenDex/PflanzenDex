// The IndexedDB connection of the small pictures (US-QS-30): one try to open the database, a shared connection, and
// transactions that are asked again after every await (P-04). A blocked, slow or broken database gives no copy and no error (P-10).

export const NAME = "pflanzendex.photos";
export const STORE = "pictures";
export const USED = "lastUse";
/** How long an open may take before the app goes on without a copy. Starting value, assumption. */
const OPEN_MS = 2000;

/** One try to open the database, at most OPEN_MS. A blocked or failed open gives no copy; the page goes on without one. */
function attempt(): Promise<IDBDatabase | undefined> {
  return new Promise((done) => {
    let finished = false;
    const give = (found?: IDBDatabase) => {
      // An answer after the first one (or after the timeout) is closed and not used.
      if (finished) {
        found?.close();
        return;
      }
      finished = true;
      clearTimeout(timer);
      done(found);
    };
    const timer = setTimeout(() => give(), OPEN_MS);
    try {
      const request = indexedDB.open(NAME, 1);
      request.onupgradeneeded = () =>
        request.result
          .createObjectStore(STORE, { keyPath: ["sub", "path"] })
          .createIndex(USED, ["used", "size"]);
      request.onsuccess = () => {
        const found = request.result;
        found.onversionchange = () => {
          found.close();
          connection = undefined;
        };
        give(found);
      };
      request.onerror = () => give();
      request.onblocked = () => give();
    } catch {
      give();
    }
  });
}

/** The open connection, shared by the calls. A failed open is not remembered: the next call tries again. */
let connection: Promise<IDBDatabase | undefined> | undefined;

function open(): Promise<IDBDatabase | undefined> {
  if (!connection) {
    const started = attempt();
    connection = started;
    void started.then((found) => {
      if (!found) connection = undefined;
    });
  }
  return connection;
}

/** One transaction: `work` runs in it and returns what the caller gets once it has committed; `undefined` when it cannot run. */
export async function transact<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => () => T,
  wanted: () => boolean = () => true,
): Promise<T | undefined> {
  const found = await open();
  // Asked again after the await: the account may have changed while the database opened.
  if (!found || !wanted()) return undefined;
  return new Promise((done) => {
    try {
      const transaction = found.transaction(STORE, mode);
      const result = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => done(result());
      transaction.onabort = () => done(undefined);
    } catch {
      done(undefined);
    }
  });
}
