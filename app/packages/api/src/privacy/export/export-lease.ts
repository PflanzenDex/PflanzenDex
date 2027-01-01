// The running export of one account (US-ACC-04, NFR-12): its weight in the upload gate and its one slot per account are
// held until the archive ends, whatever ends it.

/** How long an archive may wait for its reader (idle) and how long it may run in all (total). */
export interface ExportLimits {
  readonly idleMs: number;
  readonly totalMs: number;
}

/** 60 s without a read of the next part, 30 min in all: a stalled download gives its weight back (NFR-12). */
export const EXPORT_LIMITS: ExportLimits = { idleMs: 60_000, totalMs: 30 * 60_000 };

/** Seconds a refused second export waits: the running archive ends at its idle or its total limit. */
export const EXPORT_RETRY_AFTER_SECONDS = 30;

export interface ExportLease {
  /** Aborted when the archive expires; the archive stream errors with the reason. */
  readonly signal: AbortSignal;
  /** The reader asked for more: the idle limit starts again. */
  touch(): void;
  /** The archive ended (sent, failed, cancelled or expired). Gives the weight and the slot back once; repeats do nothing. */
  end(): void;
}

/**
 * Opens the lease of one export. `release` runs once, when the lease ends. The lease ends by itself when the reader is
 * idle for `idleMs` or the archive has run for `totalMs`, and then aborts the archive's stream. The idle limit starts with
 * the first `touch` (the planning of the archive is not idle time; the total limit covers it).
 */
export function openExportLease(limits: ExportLimits, release: () => void): ExportLease {
  const abort = new AbortController();
  let idle: ReturnType<typeof setTimeout> | undefined;
  let ended = false;
  const end = (): void => {
    if (ended) return;
    ended = true;
    clearTimeout(idle);
    clearTimeout(total);
    release();
  };
  const expire = (): void => {
    end();
    abort.abort(new Error("export expired"));
  };
  const total = setTimeout(expire, limits.totalMs);
  const touch = (): void => {
    if (ended) return;
    clearTimeout(idle);
    idle = setTimeout(expire, limits.idleMs);
  };
  return { signal: abort.signal, touch, end };
}
