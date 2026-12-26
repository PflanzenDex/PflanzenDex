import { crc32 } from "node:zlib";

// A ZIP archive without compression ("stored"), written by hand because the export needs nothing more: photos are WebP
// already (issue 1289), `data.json` is small, and a fixed date and fixed order make the same files give the same bytes (US-ACC-04).
// Sizes stay below 4 GB (no ZIP64); the export of one keeper is far below that (assumption).

export interface ZipEntry {
  readonly path: string;
  readonly bytes: Uint8Array;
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

export function zipArchive(entries: readonly ZipEntry[]): Buffer {
  const sorted = [...entries].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of sorted) {
    const name = Buffer.from(e.path, "utf8");
    const data = Buffer.from(e.bytes);
    const crc = crc32(data);
    const common = [
      u16(ZIP_VERSION), // version needed
      u16(UTF8_NAMES),
      u16(0), // method: stored
      u16(DOS_TIME),
      u16(DOS_DATE),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0), // extra field length
    ];
    const header = Buffer.concat([u32(LOCAL_FILE_HEADER), ...common, name]);
    local.push(header, data);
    central.push(
      Buffer.concat([
        u32(CENTRAL_DIRECTORY_HEADER),
        u16(ZIP_VERSION), // version made by
        ...common,
        u16(0), // comment length
        u16(0), // disk number
        u16(0), // internal attributes
        u32(0), // external attributes
        u32(offset),
        name,
      ]),
    );
    offset += header.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.concat([
    u32(END_OF_CENTRAL_DIRECTORY),
    u16(0),
    u16(0),
    u16(sorted.length),
    u16(sorted.length),
    u32(directory.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...local, directory, end]);
}
