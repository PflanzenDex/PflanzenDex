// The small pictures of the keeper's own plants and wishes, kept on the device for the start without a network (US-QS-30,
// third part). A thumbnail (256 px, `size=thumb`) is kept under its API path in its own IndexedDB database, so that the lists
// and the cards show it offline. It is a copy for convenience: without a database, or with a blocked, broken or full one,
// nothing fails and the picture is missing as it is without the copy (P-10).
//
// This module loads lazily, with the stored answers (`installStoredAnswers`), and fills the slot of the photo hook when it
// loads. Its reads and writes belong to the account that asked (`reader` of stored-answers), and that is asked again after
// every await (P-04, P-05). The database plumbing is in `photos.db.ts`.

import {
  setStoredPhotos,
  type PhotoCopies,
  type StoredPhotos,
} from "@/shared/platform/browser/use-stored-photo.copies";
import { reader } from "./stored-answers";
import { USED, transact } from "./photos.db";

/** The most the device keeps of these pictures, all accounts together. Starting value, assumption (about 50 MB). */
export const PHOTO_LIMIT = 50 * 1024 * 1024;
/** Only the keeper's own pictures are kept (P-05): friend, sharing, Pokédex, AI, swap and discover paths never are. */
const OWN = ["/specimens/", "/wishes/"];

/** One kept picture. `used` is the tick of its last use; the index orders the pictures by it and by their size. */
type Picture = { sub: string; path: string; blob: Blob; size: number; used: number };

let clock = 0;
/** A use time that grows within one start, so that the order of the uses is the order of the calls. */
const tick = () => (clock = Math.max(clock + 1, Date.now()));

const own = (path: string) => OWN.some((prefix) => path.startsWith(prefix));

/** Whether a removal of `prefix` takes `path`: the path itself, or what lies below a folder ("/" ends it) or a query. */
const covers = (prefix: string, path: string) =>
  path === prefix ||
  (path.startsWith(prefix) && (prefix.endsWith("/") || path[prefix.length] === "?"));

const nothing = () => undefined;

/** Removes the pictures that `removed` names. `wanted` asks, before the removal, that the reader still holds. */
function removeWhere(
  removed: (sub: string, path: string) => boolean,
  wanted?: () => boolean,
): Promise<void> {
  return transact(
    "readwrite",
    (store) => {
      const cursor = store.openKeyCursor();
      cursor.onsuccess = () => {
        const found = cursor.result;
        if (!found) return;
        const [sub, path] = found.primaryKey as [string, string];
        if (removed(sub, path)) store.delete(found.primaryKey);
        found.continue();
      };
      return nothing;
    },
    wanted,
  ).then(nothing);
}

/** Deletes every kept picture (sign-out and an ended session, US-QS-30). */
export function clearPhotos(): Promise<void> {
  return transact("readwrite", (store) => {
    store.clear();
    return nothing;
  }).then(nothing);
}

/**
 * A remembered account keeps only its own pictures: those of another account go at once, without a sign-out. `holds`
 * asks that the reader still holds the account before the removal (P-04, P-05).
 */
export function forgetOtherAccounts(sub: string, holds: () => boolean): Promise<void> {
  return removeWhere((owner) => owner !== sub, holds);
}

/** The copies of one reader: its pictures only, and nothing once that reader no longer holds the account (P-04). */
function copiesOf(sub: string, holds: () => boolean): PhotoCopies {
  return {
    holds,
    read: async (path) => {
      if (!own(path)) return undefined;
      // The read and its use are one transaction: the use is the tick of this read.
      const found = await transact(
        "readwrite",
        (store) => {
          const request = store.get([sub, path]);
          request.onsuccess = () => {
            const row = request.result as Picture | undefined;
            if (row) store.put({ ...row, used: tick() });
          };
          return () => request.result as Picture | undefined;
        },
        holds,
      );
      return found && holds() ? found.blob : undefined;
    },
    keep: async (path, blob) => {
      if (!own(path) || blob.size > PHOTO_LIMIT) return;
      await transact(
        "readwrite",
        (store) => {
          store.put({ sub, path, blob, size: blob.size, used: tick() });
          // The oldest pictures go first, until all kept pictures fit into the limit (US-QS-30).
          const order = store.index(USED).openKeyCursor();
          const uses: { key: IDBValidKey; size: number }[] = [];
          order.onsuccess = () => {
            const found = order.result;
            if (found) {
              uses.push({ key: found.primaryKey, size: (found.key as [number, number])[1] });
              found.continue();
              return;
            }
            let total = uses.reduce((sum, use) => sum + use.size, 0);
            for (const use of uses) {
              if (total <= PHOTO_LIMIT) break;
              store.delete(use.key);
              total -= use.size;
            }
          };
          return nothing;
        },
        holds,
      );
    },
    forget: (prefix) => removeWhere((owner, path) => owner === sub && covers(prefix, path), holds),
  };
}

/** The slot of the photo hook: the copies of the account that asks now. */
export const storedPhotos: StoredPhotos = {
  begin() {
    const me = reader();
    return me && copiesOf(me.sub, me.holds);
  },
};

setStoredPhotos(storedPhotos);
