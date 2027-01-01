import { describe, expect, it } from "vitest";
import { decodedBytes, type SizeFacts } from "./decoded-size";

/** The decode cap of the module (starting value, NFR-12): 150 MB. */
const CAP = 150_000_000;

const progressive = (
  width: number,
  height: number,
  channels: number | undefined = 3,
): SizeFacts => ({
  format: "jpeg",
  width,
  height,
  channels,
  depth: "uchar",
  isProgressive: true,
});

describe("NFR-12 a progressive colour JPEG is sized by its coefficients: 2 bytes for each of 3 samples", () => {
  it("NFR-12 a progressive colour JPEG of 25 MP is exactly 150 MB and passes the cap, whatever its subsampling", () => {
    const bytes = decodedBytes(progressive(5_000, 5_000));
    expect(bytes).toBe(CAP);
    expect(bytes <= CAP).toBe(true);
  });

  it("NFR-12 a progressive colour JPEG of 50 MP is 300 MB and is refused by the cap", () => {
    const bytes = decodedBytes(progressive(10_000, 5_000));
    expect(bytes).toBe(300_000_000);
    expect(bytes > CAP).toBe(true);
  });

  it("NFR-12 a progressive JPEG of an unknown channel count counts 3 samples per pixel", () => {
    expect(decodedBytes(progressive(5_000, 5_000, undefined))).toBe(CAP);
  });

  it("NFR-12 a progressive grey JPEG counts 1 sample per pixel: 50 MP is 100 MB and passes", () => {
    expect(decodedBytes(progressive(10_000, 5_000, 1))).toBe(100_000_000);
  });

  it("NFR-12 a progressive CMYK JPEG counts 4 samples per pixel: 18.75 MP is exactly 150 MB, 20 MP is refused", () => {
    expect(decodedBytes(progressive(5_000, 3_750, 4))).toBe(CAP);
    expect(decodedBytes(progressive(5_000, 4_000, 4)) > CAP).toBe(true);
  });

  it("NFR-12 a baseline JPEG is sized by its channels and depth, not by its coefficients", () => {
    const baseline = { ...progressive(5_000, 5_000), isProgressive: false };
    expect(decodedBytes(baseline)).toBe(75_000_000);
  });
});

describe("NFR-12 an image that is not progressive JPEG is sized by its channels and bytes per sample", () => {
  it("NFR-12 an 8-bit RGBA image of 37.5 MP is exactly 150 MB, and one pixel row more is refused", () => {
    const rgba = (width: number, height: number): SizeFacts => ({
      format: "png",
      width,
      height,
      channels: 4,
      depth: "uchar",
    });
    expect(decodedBytes(rgba(7_500, 5_000))).toBe(CAP);
    expect(decodedBytes(rgba(7_500, 5_001)) > CAP).toBe(true);
  });

  it("NFR-12 a 16-bit RGB image counts 2 bytes per sample: 25 MP is exactly 150 MB", () => {
    const rgb16: SizeFacts = {
      format: "png",
      width: 5_000,
      height: 5_000,
      channels: 3,
      depth: "ushort",
    };
    expect(decodedBytes(rgb16)).toBe(CAP);
  });

  it("NFR-12 a 16-bit RGBA image counts 2 bytes per sample: 18.75 MP is exactly 150 MB", () => {
    const rgba16: SizeFacts = {
      format: "png",
      width: 5_000,
      height: 3_750,
      channels: 4,
      depth: "ushort",
    };
    expect(decodedBytes(rgba16)).toBe(CAP);
  });

  it("NFR-12 an unknown depth or channel count counts the widest case: 8 bytes per sample, 4 channels", () => {
    expect(decodedBytes({ width: 1_000, height: 1_000 })).toBe(32_000_000);
    expect(decodedBytes({ format: "png", width: 1_000, height: 1_000, depth: "mystery" })).toBe(
      32_000_000,
    );
  });
});

describe("NFR-12 a WebP is counted with at least 4 channels, so a lossy one is sized like a lossless one", () => {
  const webp = (width: number, height: number, channels?: number): SizeFacts => ({
    format: "webp",
    width,
    height,
    channels,
    depth: "uchar",
  });

  it("NFR-12 a lossy WebP of 3 channels counts 4: 37.5 MP is exactly 150 MB, one pixel row more is refused", () => {
    expect(decodedBytes(webp(7_500, 5_000, 3))).toBe(CAP);
    expect(decodedBytes(webp(7_500, 5_001, 3)) > CAP).toBe(true);
  });

  it("NFR-12 a lossless WebP of 4 channels is sized the same: 37.5 MP is exactly 150 MB", () => {
    expect(decodedBytes(webp(7_500, 5_000, 4))).toBe(CAP);
  });

  it("NFR-12 a WebP of an unknown channel count counts 4 channels", () => {
    expect(decodedBytes(webp(1_000, 1_000))).toBe(4_000_000);
  });
});
