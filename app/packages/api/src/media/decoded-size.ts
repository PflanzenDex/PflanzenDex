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
/** A progressive JPEG keeps 2 bytes per DCT coefficient; its samples per pixel depend on its layout. */
const COEFFICIENT_BYTES = 2;
const CMYK_CHANNELS = 4;
const RGB_SAMPLES = 3;
const YUV_422_SAMPLES = 2;
const YUV_420_SAMPLES = 1.5;

/** The header facts of an image that size its decode (the sharp metadata, read without decoding). */
export interface SizeFacts {
  format?: string | undefined;
  width?: number | undefined;
  height?: number | undefined;
  channels?: number | undefined;
  depth?: string | undefined;
  chromaSubsampling?: string | undefined;
  isProgressive?: boolean | undefined;
}

/**
 * The samples per pixel that a progressive JPEG keeps as DCT coefficients: 1 for grey, 4 for CMYK, 2 for 4:2:2,
 * 1.5 for 4:2:0; 3 for 4:4:4 and for an unknown layout, the widest of the colour layouts.
 */
function coefficientSamples(facts: SizeFacts): number {
  if (facts.channels === 1) return 1;
  if (facts.channels === CMYK_CHANNELS) return CMYK_CHANNELS;
  if (facts.chromaSubsampling === "4:2:2") return YUV_422_SAMPLES;
  if (facts.chromaSubsampling === "4:2:0") return YUV_420_SAMPLES;
  return RGB_SAMPLES;
}

/**
 * The bytes the decoder holds for an image, from its header alone (NFR-12, issue 3437). A progressive JPEG keeps its
 * coefficients at 2 bytes per sample, so it is sized by its samples per pixel. Every other image is sized by its
 * channels and depth; an unknown value counts as the widest case.
 */
export function decodedBytes(facts: SizeFacts): number {
  const pixels = (facts.width ?? 0) * (facts.height ?? 0);
  if (facts.format === "jpeg" && facts.isProgressive === true) {
    return COEFFICIENT_BYTES * pixels * coefficientSamples(facts);
  }
  const sample = BYTES_PER_SAMPLE[facts.depth ?? ""] ?? UNKNOWN_SAMPLE_BYTES;
  return pixels * (facts.channels ?? UNKNOWN_CHANNELS) * sample;
}
