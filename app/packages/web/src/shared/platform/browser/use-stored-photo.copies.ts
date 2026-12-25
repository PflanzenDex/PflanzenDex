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

export function setStoredPhotos(next: StoredPhotos | undefined): void {
  stored = next;
}

/** The copies of the account that asks now, once the lazy code has loaded. */
export const beginCopies = (): PhotoCopies | undefined => stored?.begin();
