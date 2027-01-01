import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createSharpProcessor } from "./sharp-processor";

// 200 × 200 = 40 000 pixels. A progressive JPEG keeps 2 bytes per sample: 4:2:0 is 120 000 bytes, 4:4:4 240 000.
// The cap is injected at 150 000 bytes so that the small images exercise the same rule as the real 150 MB cap.
const CAP = 150_000;

const jpeg = (chromaSubsampling: "4:2:0" | "4:4:4", progressive: boolean) =>
  sharp({ create: { width: 200, height: 200, channels: 3, background: "#336699" } })
    .jpeg({ progressive, chromaSubsampling })
    .toBuffer();

describe("NFR-12 the processor sizes a progressive JPEG by its coefficients before the decode", () => {
  it("NFR-12 a progressive 4:2:0 JPEG of 120 kB passes an injected 150 kB cap", async () => {
    const result = await createSharpProcessor({ maxDecodedBytes: CAP }).process(
      await jpeg("4:2:0", true),
    );
    expect(result).toMatchObject({ ok: true, value: { width: 200, height: 200 } });
  });

  it("NFR-12 a progressive 4:4:4 JPEG of 240 kB is refused media.too_large by the same cap", async () => {
    const result = await createSharpProcessor({ maxDecodedBytes: CAP }).process(
      await jpeg("4:4:4", true),
    );
    expect(result).toMatchObject({ ok: false, error: { code: "media.too_large" } });
  });

  it("NFR-12 a baseline 4:4:4 JPEG of the same size is sized by its bytes per pixel and passes", async () => {
    const result = await createSharpProcessor({ maxDecodedBytes: CAP }).process(
      await jpeg("4:4:4", false),
    );
    expect(result).toMatchObject({ ok: true });
  });
});
