import sharp from "sharp";
import { MEDIA_LIMITS, appError } from "@pflanzendex/core";
import type { ImageProcessor } from "@pflanzendex/core";
import { createLane } from "./one-at-a-time";

const READABLE = new Set(["jpeg", "png", "webp"]); // what may come in; the stored copy is always WebP

/** Bytes per channel sample of each sharp depth; an unknown depth counts as the widest (8 bytes), the safe side. */
const BYTES_PER_SAMPLE: Record<string, number> = {
  uchar: 1,
  char: 1,
  ushort: 2,
  short: 2,
  uint: 4,
  int: 4,
  float: 4,
  double: 8,
};
/** An unknown depth or channel count is taken as the widest case (8 bytes, RGBA), so the check errs on the safe side. */
const UNKNOWN_SAMPLE_BYTES = 8;
const UNKNOWN_CHANNELS = 4;

/**
 * Process-wide memory bounds of the decoder (NFR-12, issue 3437): one decode pipeline at a time, one libvips thread,
 * no libvips operation cache. The API holds one image at most, so the peak of a decode is bounded by the header check.
 */
sharp.concurrency(1);
sharp.cache(false);
const decodeLane = createLane();

/**
 * The processing stage (FR-WAC-09, QG-D3, NFR-12): rotate by the EXIF orientation, shrink to the maximum edge, re-encode
 * as WebP (issue 1289). The thumbnail is made from that stored copy in the same step. sharp writes no metadata unless asked
 * (`keepMetadata`/`withExif` are never called), so EXIF, GPS, XMP, IPTC and the ICC profile are gone; the decoded pixels
 * are re-encoded, never copied byte for byte.
 */
export function createSharpProcessor(
  options: { readonly maxPixels?: number; readonly maxDecodedBytes?: number } = {},
): ImageProcessor {
  const limitInputPixels = options.maxPixels ?? MEDIA_LIMITS.inputMaxPixels;
  const maxDecodedBytes = options.maxDecodedBytes ?? MEDIA_LIMITS.inputMaxDecodedBytes;
  return {
    process: (input) => decodeLane.run(() => processOne(input, limitInputPixels, maxDecodedBytes)),
  };
}

async function processOne(input: Uint8Array, limitInputPixels: number, maxDecodedBytes: number) {
  try {
    const image = sharp(input, { limitInputPixels, failOn: "error" });
    const { format, width, height, channels, depth } = await image.metadata();
    if (!format || !READABLE.has(format)) return refuse("media.not_an_image");
    // Refused from the header, before any decode: the decoded size of the image is known from its metadata.
    const sample = BYTES_PER_SAMPLE[depth ?? ""] ?? UNKNOWN_SAMPLE_BYTES;
    if ((width ?? 0) * (height ?? 0) * (channels ?? UNKNOWN_CHANNELS) * sample > maxDecodedBytes) {
      return refuse("media.too_large");
    }
    const { data, info } = await image
      .rotate()
      .resize({
        width: MEDIA_LIMITS.maxEdgePx,
        height: MEDIA_LIMITS.maxEdgePx,
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .webp({ quality: MEDIA_LIMITS.webpQuality })
      .toBuffer({ resolveWithObject: true });
    // The thumbnail is cut from the stored copy, which is already upright and free of metadata.
    const small = await sharp(data)
      .resize({
        width: MEDIA_LIMITS.thumbEdgePx,
        height: MEDIA_LIMITS.thumbEdgePx,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: MEDIA_LIMITS.thumbWebpQuality })
      .toBuffer({ resolveWithObject: true });
    return {
      ok: true,
      value: {
        bytes: new Uint8Array(data),
        contentType: MEDIA_LIMITS.storedType,
        width: info.width,
        height: info.height,
        thumbnail: {
          bytes: new Uint8Array(small.data),
          contentType: MEDIA_LIMITS.storedType,
          width: small.info.width,
          height: small.info.height,
        },
      },
    } as const;
  } catch (cause) {
    const overLimit = cause instanceof Error && /pixel limit/i.test(cause.message);
    return refuse(overLimit ? "media.too_large" : "media.not_an_image", cause);
  }
}

const refuse = (code: "media.too_large" | "media.not_an_image", cause?: unknown) =>
  ({ ok: false, error: appError(code, { cause }) }) as const;
