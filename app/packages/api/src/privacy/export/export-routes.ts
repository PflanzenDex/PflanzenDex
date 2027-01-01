import {
  MEDIA_LIMITS,
  planAccountExport,
  type AccountDataSource,
  type AccountExportPlan,
  type ObjectStore,
} from "@pflanzendex/core";
import { AccountDataPostgres } from "@pflanzendex/db";
import { Hono, type Context } from "hono";
import type { Pool } from "pg";
import {
  errorBody,
  exemptFromReadLane,
  rateLimited,
  statusFor,
  UPLOAD_GATE,
  type AuthEnv,
  type UploadGate,
} from "../../kernel";
import { NO_STORE } from "../unavailable-store";
import {
  EXPORT_LIMITS,
  EXPORT_RETRY_AFTER_SECONDS,
  openExportLease,
  type ExportLimits,
} from "./export-lease";
import { zipStream, type LazyZipEntry } from "./zip";

/**
 * The weight of one export in the upload gate (NFR-12): 3 times the largest stored photo. The port reports no sizes, so
 * the processor's limit for a stored object stands for the largest photo.
 */
export const EXPORT_WEIGHT = 3 * MEDIA_LIMITS.storedMaxBytes;

export interface ExportOptions {
  /** The gate that holds the weight of an export; the process gate by default (tests inject one). */
  readonly gate?: UploadGate | undefined;
  /** The idle and total limits of an archive; tests inject short ones. */
  readonly limits?: Partial<ExportLimits> | undefined;
}

interface ExportDeps {
  readonly source: AccountDataSource;
  readonly photos: ObjectStore;
  readonly gate: UploadGate;
  readonly limits: ExportLimits;
  /** The accounts with an archive being sent: one export per account at a time (NFR-12). */
  readonly running: Set<string>;
}

/**
 * `GET /account/export` (US-ACC-04): all data of the caller as a ZIP archive, `data.json` plus `photos/<name>`. Reads
 * only, for the account of the caller (P-04), regardless of which function groups are switched on (what is switched
 * off is still the keeper's data). The headers are set before the first byte: `X-Missing-Photos` counts photos the store
 * no longer holds, listed in `data.json` (P-10); `X-Photo-Count` counts the photos in the archive (Q-155).
 *
 * The archive streams (NFR-12): each photo is read when the archive reaches it. One export per account runs at a time
 * (a second answers 429), and the export holds its weight in the upload gate until the archive ends. A photo that cannot
 * be read while the archive is sent breaks the download; the archive is never sent without it (US-ACC-04).
 */
export function exportRoutes(
  pool: Pool,
  store: ObjectStore | undefined,
  opt: ExportOptions = {},
): Hono<AuthEnv> {
  const deps: ExportDeps = {
    source: new AccountDataPostgres(pool),
    photos: store ?? NO_STORE,
    gate: opt.gate ?? UPLOAD_GATE,
    limits: { ...EXPORT_LIMITS, ...opt.limits },
    running: new Set<string>(),
  };
  const routes = new Hono<AuthEnv>();
  routes.get("/export", (c) => exportArchive(c, deps));
  return routes;
}

async function exportArchive(c: Context<AuthEnv>, deps: ExportDeps): Promise<Response> {
  // The archive holds its own weight in the upload gate (above), so its photo reads are not held a second time (NFR-12).
  exemptFromReadLane();
  const account = c.get("account").id;
  if (deps.running.has(account)) return rateLimited(c, EXPORT_RETRY_AFTER_SECONDS);
  deps.running.add(account);
  const admission = await deps.gate.admit(account, EXPORT_WEIGHT, c.req.raw.signal);
  if (!admission.admitted) {
    deps.running.delete(account);
    return rateLimited(c, admission.retryAfter);
  }
  const lease = openExportLease(deps.limits, () => {
    admission.release();
    deps.running.delete(account);
  });
  try {
    const plan = await planAccountExport({ source: deps.source, photos: deps.photos }, account);
    if (!plan.ok) {
      lease.end();
      return c.json(errorBody(plan.error), statusFor(plan.error));
    }
    // The planning is done: the reader's idle limit starts now, not while the photos were checked (NFR-12, issue 3459).
    lease.touch();
    const archive = zipStream(entriesOf(plan.value), {
      signal: lease.signal,
      onPull: () => lease.touch(),
      onEnd: () => lease.end(),
    });
    return c.body(archive, 200, archiveHeaders(plan.value));
  } catch (error) {
    lease.end();
    throw error;
  }
}

/** The files of the archive: `data.json` first, then each photo, which is read only when the archive reaches it. */
function entriesOf(plan: AccountExportPlan): LazyZipEntry[] {
  const data: LazyZipEntry = {
    path: "data.json",
    read: async () => new TextEncoder().encode(plan.dataJson),
  };
  const photos = plan.photos.map((p): LazyZipEntry => ({
    path: p.path,
    read: async () => {
      const got = await plan.read(p.name);
      if (!got.ok) throw new Error(`photo unreadable: ${got.error.code}`);
      return got.value;
    },
  }));
  return [data, ...photos];
}

function archiveHeaders(plan: AccountExportPlan): Record<string, string> {
  return {
    "content-type": "application/zip",
    "content-disposition": 'attachment; filename="pflanzendex-export.zip"',
    "cache-control": "no-store",
    "x-missing-photos": String(plan.missingPhotos),
    "x-photo-count": String(plan.photos.length),
  };
}
