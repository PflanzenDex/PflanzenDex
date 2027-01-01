import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createSharpProcessor } from "./sharp-processor";

// 200 × 200 = 40 000 pixels. A progressive colour JPEG keeps 2 bytes for each of 3 samples, whatever its subsampling:
// 240 000 bytes. The caps are injected so that the small images exercise the same rule as the real 150 MB cap.
const PASSES = 250_000;
const REFUSES = 230_000;

const jpeg = (chromaSubsampling: "4:2:0" | "4:4:4", progressive: boolean) =>
  sharp({ create: { width: 200, height: 200, channels: 3, background: "#336699" } })
    .jpeg({ progressive, chromaSubsampling })
    .toBuffer();

describe("NFR-12 the processor sizes a progressive colour JPEG by 3 samples per pixel before the decode", () => {
  it("NFR-12 a progressive 4:2:0 JPEG is sized 240 kB, which passes a 250 kB cap", async () => {
    const result = await createSharpProcessor({ maxDecodedBytes: PASSES }).process(
      await jpeg("4:2:0", true),
    );
    expect(result).toMatchObject({ ok: true, value: { width: 200, height: 200 } });
  });

  it("NFR-12 a progressive 4:2:0 JPEG is refused media.too_large by a 230 kB cap, since subsampling does not lower the estimate", async () => {
    const result = await createSharpProcessor({ maxDecodedBytes: REFUSES }).process(
      await jpeg("4:2:0", true),
    );
    expect(result).toMatchObject({ ok: false, error: { code: "media.too_large" } });
  });

  it("NFR-12 a progressive 4:4:4 JPEG of the same size is refused media.too_large by the same 230 kB cap", async () => {
    const result = await createSharpProcessor({ maxDecodedBytes: REFUSES }).process(
      await jpeg("4:4:4", true),
    );
    expect(result).toMatchObject({ ok: false, error: { code: "media.too_large" } });
  });

  it("NFR-12 a baseline 4:4:4 JPEG of the same size is sized by its bytes per pixel and passes the 230 kB cap", async () => {
    const result = await createSharpProcessor({ maxDecodedBytes: REFUSES }).process(
      await jpeg("4:4:4", false),
    );
    expect(result).toMatchObject({ ok: true });
  });
});
