import { appError, failed, type ImageDownload } from "@pflanzendex/core";
import type { UploadGate } from "../kernel";

/**
 * The fetch of one wish picture, held in the upload gate (NFR-12, issue 3459). The weight is reserved when the fetch of the
 * original starts, not before: an unknown wish and the Commons lookup, which the store runs before the fetch, reserve
 * nothing. The route gives the reservation back after the copy is written (`release`). A refused reservation fails the
 * fetch as `request.rate_limited`, and the route answers 429 with Retry-After (`refusedAfter`).
 */
export interface PictureHold {
  readonly download: ImageDownload;
  /** The retry time in seconds when the gate refused the picture, else undefined. */
  refusedAfter(): number | undefined;
  /** Gives the reservation back; a call without a reservation does nothing. */
  release(): void;
}

export interface PictureRequest {
  readonly account: string;
  readonly signal: AbortSignal;
  readonly weight: number;
}

export function pictureHold(
  inner: ImageDownload,
  gate: UploadGate,
  request: PictureRequest,
): PictureHold {
  let retryAfter: number | undefined;
  let giveBack: (() => void) | undefined;
  return {
    download: {
      async get(url) {
        if (giveBack === undefined && retryAfter === undefined) {
          const admission = await gate.admit(request.account, request.weight, request.signal);
          if (!admission.admitted) {
            retryAfter = admission.retryAfter;
            return failed(appError("request.rate_limited"));
          }
          giveBack = admission.release;
        }
        return inner.get(url);
      },
    },
    refusedAfter: () => retryAfter,
    release: () => {
      giveBack?.();
      giveBack = undefined;
    },
  };
}
