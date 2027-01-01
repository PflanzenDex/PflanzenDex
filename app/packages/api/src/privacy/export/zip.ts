import { crc32 } from "node:zlib";

// A ZIP archive without compression ("stored"), written by hand because the export needs nothing more: photos are WebP
// already (issue 1289), `data.json` is small, and a fixed date and fixed order make the same files give the same bytes (US-ACC-04).
// Sizes stay below 4 GB (no ZIP64); the export of one keeper is far below that (assumption).
// `zipStream` writes the same bytes as a stream (NFR-12): one file is read at a time and goes out in slices.

export interface ZipEntry {
  readonly path: string;
  readonly bytes: Uint8Array;
}

/** A file that is read only when the archive reaches it (NFR-12): the export holds one photo at a time. */
export interface LazyZipEntry {
  readonly path: string;
  readonly read: () => Promise<Uint8Array>;
}

// 1980-01-01 00:00:00 in DOS time and date.
const DOS_TIME = 0;
const DOS_DATE = (1 << 5) | 1;
const UTF8_NAMES = 0x0800;
/** Field widths of the format: 16-bit and 32-bit little-endian integers. */
const U16_BYTES = 2;
const U32_BYTES = 4;
/** Version needed and version made by: 2.0, the first version with stored entries (ZIP specification). */
const ZIP_VERSION = 20;
/** Signatures of a local file header, a central directory header and the end of the central directory. */
const LOCAL_FILE_HEADER = 0x04034b50;
const CENTRAL_DIRECTORY_HEADER = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
/** Bytes per slice of a file in a streamed archive (NFR-12). */
export const ZIP_SLICE_BYTES = 64 * 1024;

function u16(n: number): Buffer {
  const b = Buffer.alloc(U16_BYTES);
  b.writeUInt16LE(n);
  return b;
}
function u32(n: number): Buffer {
  const b = Buffer.alloc(U32_BYTES);
  b.writeUInt32LE(n >>> 0);
  return b;
}

/** The fields a local file header and a central directory header share (from "version needed" on). */
function fileFields(name: Buffer, crc: number, size: number): Buffer[] {
  return [
    u16(ZIP_VERSION), // version needed
    u16(UTF8_NAMES),
    u16(0), // method: stored
    u16(DOS_TIME),
    u16(DOS_DATE),
    u32(crc),
    u32(size),
    u32(size),
    u16(name.length),
    u16(0), // extra field length
  ];
}

function localHeader(name: Buffer, crc: number, size: number): Buffer {
  return Buffer.concat([u32(LOCAL_FILE_HEADER), ...fileFields(name, crc, size), name]);
}

function centralRecord(name: Buffer, crc: number, size: number, offset: number): Buffer {
  return Buffer.concat([
    u32(CENTRAL_DIRECTORY_HEADER),
    u16(ZIP_VERSION), // version made by
    ...fileFields(name, crc, size),
    u16(0), // comment length
    u16(0), // disk number
    u16(0), // internal attributes
    u32(0), // external attributes
    u32(offset),
    name,
  ]);
}

function endRecord(count: number, directorySize: number, directoryOffset: number): Buffer {
  return Buffer.concat([
    u32(END_OF_CENTRAL_DIRECTORY),
    u16(0), // disk number
    u16(0), // disk of the directory
    u16(count),
    u16(count),
    u32(directorySize),
    u32(directoryOffset),
    u16(0), // comment length
  ]);
}

const byPath = (a: { readonly path: string }, b: { readonly path: string }) =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : 0;

/** The bytes of a view, without a copy. */
function view(bytes: Uint8Array): Buffer {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function zipArchive(entries: readonly ZipEntry[]): Buffer {
  const sorted = [...entries].sort(byPath);
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of sorted) {
    const name = Buffer.from(e.path, "utf8");
    const data = Buffer.from(e.bytes);
    const crc = crc32(data);
    const header = localHeader(name, crc, data.length);
    parts.push(header, data);
    central.push(centralRecord(name, crc, data.length, offset));
    offset += header.length + data.length;
  }
  const directory = Buffer.concat(central);
  return Buffer.concat([...parts, directory, endRecord(sorted.length, directory.length, offset)]);
}

/** Every part of the archive in order; a file is read when its turn comes (NFR-12). */
async function* archiveParts(entries: readonly LazyZipEntry[]): AsyncGenerator<Buffer> {
  const sorted = [...entries].sort(byPath);
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of sorted) {
    const data = view(await e.read());
    const name = Buffer.from(e.path, "utf8");
    const crc = crc32(data);
    const header = localHeader(name, crc, data.length);
    yield header;
    for (let at = 0; at < data.length; at += ZIP_SLICE_BYTES)
      yield data.subarray(at, at + ZIP_SLICE_BYTES);
    central.push(centralRecord(name, crc, data.length, offset));
    offset += header.length + data.length;
  }
  const directory = Buffer.concat(central);
  yield directory;
  yield endRecord(sorted.length, directory.length, offset);
}

/** What the consumer of a streamed archive tells the archive about itself. */
export interface ZipStreamHooks {
  /** Aborting it errors the stream with the reason: the client gets a broken download, never a short archive. */
  readonly signal?: AbortSignal | undefined;
  /** Called each time the consumer asks for more: the consumer is alive. */
  readonly onPull?: (() => void) | undefined;
  /** Called once when the archive ends: closed, failed, cancelled or aborted. */
  readonly onEnd?: (() => void) | undefined;
}

/**
 * The archive as a stream of slices (NFR-12): the same bytes as `zipArchive` of the same files, but a file is read only
 * when the archive reaches it and its bytes go out in `ZIP_SLICE_BYTES` pieces. A file that cannot be read errors the
 * stream (US-ACC-04): the client sees a broken download, never an archive with a file missing.
 */
export function zipStream(
  entries: readonly LazyZipEntry[],
  hooks: ZipStreamHooks = {},
): ReadableStream<Uint8Array> {
  const parts = archiveParts(entries);
  let ended = false;
  const end = (): void => {
    if (ended) return;
    ended = true;
    hooks.onEnd?.();
  };
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const signal = hooks.signal;
      const abort = (): void => {
        end();
        controller.error(signal?.reason);
      };
      if (signal?.aborted) abort();
      else signal?.addEventListener("abort", abort, { once: true });
    },
    async pull(controller) {
      hooks.onPull?.();
      if (hooks.signal?.aborted) return;
      try {
        const next = await parts.next();
        if (hooks.signal?.aborted) return;
        if (next.done) {
          end();
          controller.close();
        } else controller.enqueue(next.value);
      } catch (error) {
        end();
        controller.error(error);
      }
    },
    async cancel() {
      end();
      await parts.return(undefined);
    },
  });
}
