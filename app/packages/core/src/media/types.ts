import type { Result } from "../kernel";

// Port and value types for photo storage and image processing (TE-05, FR-WAC-09, QG-D3). `core` only describes them:
// the S3 adapter and the image library live in the API (AB-1). Numbers marked "assumption" are starting values.

export const MEDIA_LIMITS = {
  /** Long side of a stored image in px: set by US-WAC-06. */
  maxEdgePx: 1600,
  /** WebP quality of the stored copy (issue 1289, owner decision 2026-11-05): a starting value (assumption), measured on 20 plant photos. */
  webpQuality: 82,
  /** Long side of the thumbnail in px (tiles and cards show 56 to 96 px, NFR-12). */
  thumbEdgePx: 256,
  /** WebP quality of the thumbnail (issue 1289): a starting value (assumption). */
  thumbWebpQuality: 72,
  /** Largest accepted upload in bytes (assumption: a current phone photo is 2 to 8 MB). */
  uploadMaxBytes: 15 * 1024 * 1024,
  /** Largest processed object the store accepts (assumption: 1600 px as WebP stays well below 1 MB). */
  storedMaxBytes: 5 * 1024 * 1024,
  /** Decoder guard against decompression bombs, in pixels (assumption: above any phone camera of today). */
  inputMaxPixels: 50_000_000,
  /**
   * Decoded size guard in bytes, checked from the header before any decode (NFR-12, issue 3437): width × height ×
   * channels × bytes per sample. A progressive colour JPEG keeps its coefficients at 2 bytes for each of 3 samples
   * whatever its subsampling (libvips reports only 4:2:0 or 4:4:4); grey counts 1 sample, CMYK 4. A WebP counts at
   * least 4 channels. 150 MB holds the 50 MP limit of 8-bit RGB. Refused above it: 8-bit RGBA and CMYK above about
   * 37.5 MP, 16-bit RGB above about 25 MP, 16-bit RGBA above about 18.75 MP, progressive colour JPEG above about 25 MP,
   * progressive CMYK above about 18.75 MP, WebP above about 37.5 MP. The cap stays at 150 MB.
   */
  inputMaxDecodedBytes: 150_000_000,
  /** Upload types the processor reads; everything stored is WebP (issue 1289). */
  uploadTypes: ["image/jpeg", "image/png", "image/webp"],
  storedType: "image/webp",
  /** Object name below the account prefix: no slash, no dots except the extension, always `.webp`. */
  namePattern: /^[a-z0-9][a-z0-9-]{0,63}\.webp$/,
} as const;

export interface StoredObject {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

/**
 * Port of the object store. Every call names the account: adapters derive the key from `objectKey` only, so one
 * account can never address another's object (P-04, QG-D3). `get` of an unknown or foreign object is `media.not_found`;
 * `delete` of a missing object succeeds. Contract test: `object-store.contract.test.ts`.
 */
export interface ObjectStore {
  put(
    accountId: string,
    name: string,
    bytes: Uint8Array,
    contentType: string,
  ): Promise<Result<void>>;
  get(accountId: string, name: string): Promise<Result<StoredObject>>;
  delete(accountId: string, name: string): Promise<Result<void>>;
  exists(accountId: string, name: string): Promise<Result<boolean>>;
  /**
   * Removes every object of the account, whether a row still names it or not (deleting the account, US-ACC-04), and
   * answers how many were removed. Repeating it removes nothing more. Only objects below the account's own prefix.
   */
  deleteAll(accountId: string): Promise<Result<number>>;
}

/** One WebP of an image: rotated upright, shrunk, free of EXIF/GPS and all other metadata. */
export interface ImageVariant {
  readonly bytes: Uint8Array;
  readonly contentType: typeof MEDIA_LIMITS.storedType;
  readonly width: number;
  readonly height: number;
}

/** An image after processing: the stored copy and its thumbnail, made in the same step (NFR-12). */
export interface ProcessedImage extends ImageVariant {
  readonly thumbnail: ImageVariant;
}

/** The size an image is read in (NFR-12): the stored copy, or the thumbnail that tiles and cards ask for. */
export type ImageSize = "full" | "thumb";

/** Port of the processing stage. Unreadable input is `media.not_an_image`. */
export interface ImageProcessor {
  process(input: Uint8Array): Promise<Result<ProcessedImage>>;
}
