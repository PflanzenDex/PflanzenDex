import { describe, expect, it } from "vitest";
import { ZIP_SLICE_BYTES, zipArchive, zipStream, type LazyZipEntry, type ZipEntry } from "./zip";

const text = (s: string) => new TextEncoder().encode(s);

describe("US-ACC-04 export archive", () => {
  it("US-ACC-04 writes a ZIP whose entries can be read back from the central directory", () => {
    const zip = zipArchive([
      { path: "photos/b.webp", bytes: new Uint8Array([9, 8, 7]) },
      { path: "data.json", bytes: text('{"a":1}') },
    ]);
    const end = zip.length - 22;
    expect(zip.readUInt32LE(end)).toBe(0x06054b50);
    expect(zip.readUInt16LE(end + 10)).toBe(2);
    let at = zip.readUInt32LE(end + 16);
    const names: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      expect(zip.readUInt32LE(at)).toBe(0x02014b50);
      const size = zip.readUInt32LE(at + 24);
      const nameLength = zip.readUInt16LE(at + 28);
      const local = zip.readUInt32LE(at + 42);
      names.push(zip.subarray(at + 46, at + 46 + nameLength).toString());
      const dataAt = local + 30 + zip.readUInt16LE(local + 26);
      expect(zip.subarray(dataAt, dataAt + size).length).toBe(size);
      at += 46 + nameLength;
    }
    expect(names).toEqual(["data.json", "photos/b.webp"]);
  });

  it("US-ACC-04 gives the same bytes for the same files, whatever the order they come in", () => {
    const a = { path: "a.txt", bytes: text("a") };
    const b = { path: "b.txt", bytes: text("b") };
    expect(zipArchive([a, b]).equals(zipArchive([b, a]))).toBe(true);
  });

  it("NFR-12 US-ACC-04 the streamed archive has the same bytes as the archive written in one piece", async () => {
    const big = new Uint8Array(200 * 1024).map((_, i) => (i * 31) & 0xff);
    const files: ZipEntry[] = [
      { path: "photos/b.webp", bytes: big },
      { path: "data.json", bytes: text('{"a":1}') },
      { path: "photos/a.webp", bytes: new Uint8Array([9, 8, 7]) },
    ];
    const chunks = await readAll(zipStream(lazy(files)));
    expect(Buffer.concat(chunks).equals(zipArchive(files))).toBe(true);
    expect(Math.max(...chunks.map((c) => c.length))).toBeLessThanOrEqual(ZIP_SLICE_BYTES);
  });

  it("NFR-12 US-ACC-04 the stream reads a photo only when the archive reaches it", async () => {
    const reads: string[] = [];
    const reader = zipStream(
      lazy([{ path: "data.json", bytes: text("{}") }, photo], reads),
    ).getReader();
    await reader.read();
    expect(reads).not.toContain("photos/x.webp");
    await reader.cancel();
  });

  it("NFR-12 US-ACC-04 a photo that cannot be read errors the archive, never a short one", async () => {
    const files: LazyZipEntry[] = [
      { path: "data.json", read: async () => text("{}") },
      { path: "photos/x.webp", read: async () => Promise.reject(new Error("unreadable")) },
    ];
    await expect(readAll(zipStream(files))).rejects.toThrow("unreadable");
  });

  it("NFR-12 US-ACC-04 a cancelled archive ends once and reads no further file", async () => {
    const reads: string[] = [];
    let ends = 0;
    const reader = zipStream(lazy([{ path: "data.json", bytes: text("{}") }, photo], reads), {
      onEnd: () => {
        ends += 1;
      },
    }).getReader();
    await reader.read();
    await reader.cancel();
    expect(ends).toBe(1);
    expect(reads).not.toContain("photos/x.webp");
  });

  it("NFR-12 US-ACC-04 an aborted archive errors and ends at once", async () => {
    const controller = new AbortController();
    let ends = 0;
    const reader = zipStream(lazy([photo]), {
      signal: controller.signal,
      onEnd: () => {
        ends += 1;
      },
    }).getReader();
    controller.abort(new Error("expired"));
    await expect(reader.read()).rejects.toThrow("expired");
    expect(ends).toBe(1);
  });
});

const photo: ZipEntry = { path: "photos/x.webp", bytes: new Uint8Array([1, 2, 3]) };

/** The files as lazy entries; `reads` collects the path of each file when it is read. */
function lazy(files: readonly ZipEntry[], reads: string[] = []): LazyZipEntry[] {
  return files.map((f) => ({
    path: f.path,
    read: async () => {
      reads.push(f.path);
      return f.bytes;
    },
  }));
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<Uint8Array[]> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return chunks;
}
