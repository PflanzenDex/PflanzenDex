import { describe, expect, it } from "vitest";
import { decodedBytes, type SizeFacts } from "./decoded-size";

/** The decode cap of the module (starting value, NFR-12): 150 MB. */
const CAP = 150_000_000;

const progressive = (
  width: number,
  height: number,
  chromaSubsampling: string | undefined,
  channels = 3,
): SizeFacts => ({
  format: "jpeg",
  width,
  height,
  channels,
  depth: "uchar",
  chromaSubsampling,
  isProgressive: true,
});

describe("NFR-12 a progressive JPEG is sized by its coefficients, 2 bytes per sample", () => {
  it("NFR-12 a progressive JPEG of 50 MP in 4:2:0 is exactly 150 MB and passes the cap", () => {
    const bytes = decodedBytes(progressive(10_000, 5_000, "4:2:0"));
    expect(bytes).toBe(CAP);
    expect(bytes <= CAP).toBe(true);
  });

  it("NFR-12 a progressive JPEG of 50 MP in 4:4:4 is 300 MB and is refused by the cap", () => {
    const bytes = decodedBytes(progressive(10_000, 5_000, "4:4:4"));
    expect(bytes).toBe(300_000_000);
    expect(bytes > CAP).toBe(true);
  });

  it("NFR-12 a progressive JPEG of 25 MP in 4:4:4 is exactly 150 MB and passes the cap", () => {
    const bytes = decodedBytes(progressive(5_000, 5_000, "4:4:4"));
    expect(bytes).toBe(CAP);
  });

  it("NFR-12 the samples per pixel follow the layout: 2 for 4:2:2, 1 for grey, 4 for CMYK", () => {
    expect(decodedBytes(progressive(5_000, 5_000, "4:2:2"))).toBe(100_000_000);
    expect(decodedBytes(progressive(10_000, 5_000, undefined, 1))).toBe(100_000_000);
    expect(decodedBytes(progressive(5_000, 5_000, undefined, 4))).toBe(200_000_000);
  });

  it("NFR-12 a progressive JPEG of an unknown layout counts 3 samples per pixel", () => {
    expect(decodedBytes(progressive(5_000, 5_000, undefined))).toBe(150_000_000);
  });

  it("NFR-12 a baseline JPEG is sized by its channels and depth, not by its coefficients", () => {
    const baseline = { ...progressive(5_000, 5_000, "4:2:0"), isProgressive: false };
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
