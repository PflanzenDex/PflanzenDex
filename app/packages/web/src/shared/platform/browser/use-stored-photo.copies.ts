/**
 * What the device keeps of small pictures for one reader (US-QS-30): a thumb is kept after it loads and read when the server
 * cannot be reached. `holds` tells whether the reader still is the account that asked.
 */
export interface PhotoCopies {
  holds(): boolean;
  read(path: string): Promise<Blob | undefined>;
  keep(path: string, blob: Blob): Promise<void>;
  forget(pathPrefix: string): Promise<void>;
}

/**
 * The slot the lazy stored-answers code fills when it loads (`stored-answers/photos.ts`). Until then there are no copies, so a
 * picture that cannot be reached fails as it did before (US-QS-30). This module adds no import of its own.
 */
export interface StoredPhotos {
  /** The copies of the account that asks now; `undefined` when the device keeps nothing for it. */
  begin(): PhotoCopies | undefined;
}

let stored: StoredPhotos | undefined;
/** The lazy code's load; settles after it has filled the slot, or without copies when it failed (US-QS-30). */
let loading: Promise<unknown> = Promise.resolve();

export function setStoredPhotos(next: StoredPhotos | undefined): void {
  stored = next;
}

/** Tells the slot that the lazy code is on its way, so that a request made before it loads waits for its copies. */
export function expectStoredPhotos(load: Promise<unknown>): void {
  loading = load.then(
    () => undefined,
    () => undefined,
  );
}

/** The copies of the account that asks now: taken after the lazy code has loaded, so an early request sees them. */
export async function beginCopies(): Promise<PhotoCopies | undefined> {
  await loading;
  return stored?.begin();
}
