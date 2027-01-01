import { appError, failed, ok, type Result } from "../kernel";
import type { ObjectStore } from "../media";

/** Indentation of `data.json`: two spaces, readable in an editor. */
const JSON_INDENT = 2;

// Export of all data of one account (US-ACC-04, P-04): `data.json` with every table row the keeper owns plus the photos
// as files. Pure: where the rows come from is the port `AccountDataSource` (adapter in `db`), where the photos come
// from the `ObjectStore`; the ZIP container is built in the API. Nothing in here reads a clock or a random number, so
// the same data gives the same bytes ("reproducible").

export const EXPORT_FORMAT = { format: "pflanzendex-export", version: 1 } as const;

export type ExportRow = Readonly<Record<string, unknown>>;

/** Where a photo is mentioned: the row's column holds the object name below the account prefix of the store. */
export interface PhotoRef {
  readonly table: string;
  readonly column: string;
  readonly name: string;
}

export interface AccountDataSnapshot {
  /** Table name to its rows, ordered by the adapter in a fixed way. Credentials are already left out. */
  readonly tables: Readonly<Record<string, readonly ExportRow[]>>;
  readonly photos: readonly PhotoRef[];
}

export interface AccountDataSource {
  /** `null` when the account does not exist. */
  read(accountId: string): Promise<AccountDataSnapshot | null>;
}

export interface ArchiveFile {
  /** Path inside the archive, `/` separated, without leading slash. */
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface DataExport {
  /** The text of `data.json` (UTF-8 without byte order mark; the container encodes it). */
  readonly dataJson: string;
  /** The photo files `photos/<name>`, sorted by path. */
  readonly files: readonly ArchiveFile[];
  /** Photos that a row names but the store no longer holds; they are listed in `data.json`, never dropped (P-10). */
  readonly missingPhotos: number;
}

export interface DataExportDependencies {
  readonly source: AccountDataSource;
  readonly photos: ObjectStore;
}

/** One photo of the archive: its path inside the archive and its object name. */
export interface PlannedPhoto {
  readonly path: string;
  readonly name: string;
}

/**
 * The export before any photo is read (NFR-12): `data.json`, the photos the store still holds and a reader for each.
 * The API counts the photos in the headers before the first byte, and reads each photo only when the archive reaches
 * it, so the archive never holds every photo at once.
 */
export interface AccountExportPlan {
  readonly dataJson: string;
  /** The photos of the archive, sorted by path. */
  readonly photos: readonly PlannedPhoto[];
  /** Photos a row names but the store no longer holds: listed in `data.json`, never dropped (P-10). */
  readonly missingPhotos: number;
  /** Reads one planned photo. A failure ends the archive; a photo is never left out of it silently (P-10). */
  readonly read: (name: string) => Promise<Result<Uint8Array>>;
}

/** JSON with keys sorted at every level and two spaces of indentation: one canonical text per value. */
export function canonicalJson(value: unknown): string {
  const sorted = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sorted);
    if (v !== null && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([k, x]) => [k, sorted(x)]),
      );
    return v;
  };
  return `${JSON.stringify(sorted(value), null, JSON_INDENT)}\n`;
}

const photoPath = (name: string) => `photos/${name}`;

/** `data.json` of a snapshot: the tables as they are, and each photo with its file (`null` when the store lacks it). */
function documentJson(snapshot: AccountDataSnapshot, missing: ReadonlySet<string>): string {
  return canonicalJson({
    ...EXPORT_FORMAT,
    tables: snapshot.tables,
    photos: [...snapshot.photos]
      .sort((a, b) => a.name.localeCompare(b.name) || a.table.localeCompare(b.table))
      .map((p) => ({ ...p, file: missing.has(p.name) ? null : photoPath(p.name) })),
  });
}

/**
 * Collects the data of the account. A photo missing in the store is noted in the document (`file: null`) and the
 * export goes on; any other store error stops it, because a silent gap would be a wrong export (P-10).
 */
export async function exportAccountData(
  deps: DataExportDependencies,
  accountId: string,
): Promise<Result<DataExport>> {
  const snapshot = await deps.source.read(accountId);
  if (!snapshot) return failed(appError("access.denied"));
  const names = [...new Set(snapshot.photos.map((p) => p.name))].sort();
  const files: ArchiveFile[] = [];
  const missing = new Set<string>();
  for (const name of names) {
    const got = await deps.photos.get(accountId, name);
    if (got.ok) files.push({ path: photoPath(name), bytes: got.value.bytes });
    else if (got.error.code === "media.not_found") missing.add(name);
    else return got;
  }
  return ok({ dataJson: documentJson(snapshot, missing), files, missingPhotos: missing.size });
}

/**
 * Plans the export of the account (NFR-12): the rows, and which photos the store still holds. Existence is checked
 * with `exists` for each photo, without reading any bytes; a failing check stops the plan (P-10).
 */
export async function planAccountExport(
  deps: DataExportDependencies,
  accountId: string,
): Promise<Result<AccountExportPlan>> {
  const snapshot = await deps.source.read(accountId);
  if (!snapshot) return failed(appError("access.denied"));
  const names = [...new Set(snapshot.photos.map((p) => p.name))].sort();
  const missing = new Set<string>();
  for (const name of names) {
    const found = await deps.photos.exists(accountId, name);
    if (!found.ok) return failed(found.error);
    if (!found.value) missing.add(name);
  }
  const photos = names
    .filter((name) => !missing.has(name))
    .map((name) => ({ path: photoPath(name), name }));
  return ok({
    dataJson: documentJson(snapshot, missing),
    photos,
    missingPhotos: missing.size,
    read: async (name) => {
      const got = await deps.photos.get(accountId, name);
      return got.ok ? ok(got.value.bytes) : failed(got.error);
    },
  });
}
