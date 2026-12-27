// What the app keeps on the device to show the last loaded data without a network (US-QS-30): one record per account and
// query in IndexedDB. It is a copy for convenience, so nothing here fails for the caller: without a database, or with a
// blocked, broken or full one, every call resolves and the app behaves as if it had never stored anything.

export type Answer = { sub: string; hash: string; data: unknown; at: number; shape: number };

/** The record of the account itself, for the start without a network. It is never dropped for room. */
export const ACCOUNT_HASH = "account";
/** The most records a device keeps; the oldest goes first. Starting value, assumption. */
export const LIMIT = 500;

const NAME = "pflanzendex.answers";
const STORE = "answers";
/** How long an open may take before the app goes on without a database. Starting value, assumption. */
const OPEN_MS = 2000;

let opened: Promise<IDBDatabase | undefined> | undefined;

function open(): Promise<IDBDatabase | undefined> {
  opened ??= new Promise((done) => {
    // A failed open is not remembered: the next call tries again.
    const give = (db?: IDBDatabase) => {
      clearTimeout(timer);
      if (!db) opened = undefined;
      done(db);
    };
    const timer = setTimeout(give, OPEN_MS);
    try {
      const request = indexedDB.open(NAME, 1);
      request.onupgradeneeded = () =>
        request.result
          .createObjectStore(STORE, { keyPath: ["sub", "hash"] })
          .createIndex("at", "at");
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opened = undefined;
        };
        give(db);
      };
      request.onerror = () => give();
      request.onblocked = () => give();
    } catch {
      give();
    }
  });
  return opened;
}

/** One transaction: resolves once it has ended, with what `work` read, or `undefined` when it could not run. */
async function transact<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => () => T,
  wanted: () => boolean = () => true,
): Promise<T | undefined> {
  const db = await open();
  // Asked here, not by the caller: the account may have changed while the database opened.
  if (!db || !wanted()) return undefined;
  return new Promise((done) => {
    try {
      const transaction = db.transaction(STORE, mode);
      const read = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => done(read());
      transaction.onabort = () => done(undefined);
    } catch {
      done(undefined);
    }
  });
}

const nothing = () => undefined;

export async function writeAnswer(answer: Answer, wanted: () => boolean): Promise<void> {
  await transact(
    "readwrite",
    (store) => {
      store.put(answer);
      const keys = store.index("at").getAllKeys();
      keys.onsuccess = () => {
        const over = keys.result.length - LIMIT;
        const droppable = (keys.result as [string, string][]).filter(
          ([, hash]) => hash !== ACCOUNT_HASH,
        );
        for (const key of droppable.slice(0, Math.max(0, over))) store.delete(key);
      };
      return nothing;
    },
    wanted,
  );
}

export function readAnswer(sub: string, hash: string): Promise<Answer | undefined> {
  return transact("readonly", (store) => {
    const request = store.get([sub, hash]);
    return () => request.result as Answer | undefined;
  });
}

export async function removeAnswer(sub: string, hash: string): Promise<void> {
  await transact("readwrite", (store) => {
    store.delete([sub, hash]);
    return nothing;
  });
}

async function removeWhere(
  drop: (sub: string, hash: string) => boolean,
  wanted?: () => boolean,
): Promise<void> {
  await transact(
    "readwrite",
    (store) => {
      const keys = store.index("at").getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result as [string, string][]) if (drop(...key)) store.delete(key);
      };
      return nothing;
    },
    wanted,
  );
}

/** Removes the records of every account but `sub`: an account can sign in without a sign-out before it (P-05). */
export const removeOtherAccounts = (sub: string, wanted: () => boolean) =>
  removeWhere((of) => of !== sub, wanted);

/** Removes the records of every query whose key starts with `family`; a record's hash is its key as JSON. */
export const removeFamily = (family: string) =>
  removeWhere((_, hash) => hash.startsWith(`["${family}"`));

/** Deletes what is stored for every account (sign-out, US-QS-30): one device has one sign-in. */
export async function clearAnswers(): Promise<void> {
  await transact("readwrite", (store) => {
    store.clear();
    return nothing;
  });
}
