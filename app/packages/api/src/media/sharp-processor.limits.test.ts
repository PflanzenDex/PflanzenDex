import { crc32, deflateSync } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createSharpProcessor } from "./sharp-processor";

const chunk = (type: string, data: Buffer): Buffer => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(data, crc32(Buffer.from(type))));
  return Buffer.concat([length, Buffer.from(type), data, crc]);
};

/**
 * A PNG with a header and an empty data chunk (no pixels): enough for the metadata, never for a decode.
 * The data chunk is a valid zlib stream of one byte, so libvips reads the file as a whole.
 */
function headerOnlyPng(width: number, height: number, bitDepth: number, colorType: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = bitDepth;
  header[9] = colorType;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.alloc(1))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("NFR-12 the processor refuses an image above its decoded size cap before the decode", () => {
  it("NFR-12 a small image above an injected decoded-size cap is refused with media.too_large", async () => {
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: "#336699" },
    })
      .png()
      .toBuffer();
    const refused = await createSharpProcessor({ maxDecodedBytes: 100 }).process(png);
    expect(refused).toMatchObject({ ok: false, error: { code: "media.too_large" } });
  });

  it("NFR-12 the same small image is processed under the real cap", async () => {
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: "#336699" },
    })
      .png()
      .toBuffer();
    const result = await createSharpProcessor().process(png);
    expect(result).toMatchObject({ ok: true, value: { width: 64, height: 64 } });
  });

  it("NFR-12 a 16-bit PNG whose header declares more than the decoded cap is refused from its header", async () => {
    // 10000 × 10000 × 3 channels × 2 bytes = 600 MB decoded, declared in the header only.
    const png = headerOnlyPng(10_000, 10_000, 16, 2);
    const result = await createSharpProcessor().process(new Uint8Array(png));
    expect(result).toMatchObject({ ok: false, error: { code: "media.too_large" } });
  });
});
