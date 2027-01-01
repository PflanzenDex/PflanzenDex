// The read lane of the stored photos (NFR-12, issue 3459): the bytes of a photo read stay in memory until the answer has
// been sent, and the lane bounds them for all reads together. A read outside a scope holds nothing (the export holds its
// own weight, and a copy inside a write is no photo read).
import { AsyncLocalStorage } from "node:async_hooks";
import type { Context, Next } from "hono";
import {
  READ_ACCOUNT_SHARE_BYTES,
  READ_BUDGET_BYTES,
  READ_QUEUE_MAX,
  READ_QUEUE_PER_ACCOUNT,
} from "../../kernel/upload-limits";
import { createUploadGate, type UploadGate } from "../../kernel/upload-queue";
import { releaseWhenSent } from "./read-stream";

/**
 * Bytes of a read in memory per byte of the photo, for a raw answer: the object, the ETag's copy of the answer and the
 * send buffer. Starting value, assumed, not measured as a whole.
 */
export const READ_RAW_FACTOR = 3;
/**
 * The same for an answer of the AI interface: the photo is base64-encoded into the tool result on top of the raw answer
 * (7.4 times, measured on a 5 MiB photo: 6,990,606 bytes of answer, +38,024 KB RSS).
 */
export const READ_MCP_FACTOR = 7.5;

/** The lane of the stored photo reads, shared by the process (its own gate, apart from the upload gate). */
export const READ_GATE: UploadGate = createUploadGate({
  budget: READ_BUDGET_BYTES,
  accountShare: READ_ACCOUNT_SHARE_BYTES,
  queueMax: READ_QUEUE_MAX,
  queuePerAccount: READ_QUEUE_PER_ACCOUNT,
});

/** The reads of one request: the lane they are held in, the memory factor of the answer and the leases not yet ended. */
export interface ReadScope {
  readonly gate: UploadGate;
  readonly factor: number;
  /** False when the reads are not held: the export, and any request but GET. */
  lane: boolean;
  readonly leases: Set<() => void>;
  /** Ends every lease of the scope; a lease ends once. */
  release(): void;
}

export function readScope(factor: number, lane: boolean, gate: UploadGate = READ_GATE): ReadScope {
  const leases = new Set<() => void>();
  return {
    gate,
    factor,
    lane,
    leases,
    release() {
      for (const end of leases) end();
      leases.clear();
    },
  };
}

const scopes = new AsyncLocalStorage<ReadScope>();

/** Runs `run` in the scope: every stored read inside it is held in the scope's lane. */
export async function inReadScope<T>(scope: ReadScope, run: () => T | Promise<T>): Promise<T> {
  return scopes.run(scope, run);
}

/**
 * The weight of one read: its bytes times the factor, at most one account share. The clamp under-counts a large read:
 * a clamped 5 MiB MCP read (7.5 × 5 = 37.5 MiB) counts 18 MiB, about 19 MiB less. Only one such read fits the 24 MiB lane
 * at a time, so the under-count stays inside the 32 MiB headroom of the 512 MiB container (upload-limits.ts).
 */
export function readWeight(length: number, factor: number): number {
  return Math.min(Math.ceil(factor * length), READ_ACCOUNT_SHARE_BYTES);
}

/**
 * Holds one stored read of `length` bytes in the scope's lane and returns the end of its lease. Resolves to `undefined`
 * when the lane refuses the read (the caller answers `request.rate_limited`). Outside a scope, or in a scope without lane,
 * the read holds nothing.
 */
export async function holdRead(
  accountId: string,
  length: number,
): Promise<(() => void) | undefined> {
  const scope = scopes.getStore();
  if (!scope || !scope.lane) return () => undefined;
  const admission = await scope.gate.admit(accountId, readWeight(length, scope.factor));
  if (!admission.admitted) return undefined;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    admission.release();
  };
  scope.leases.add(end);
  return end;
}

/** A request whose stored reads are not held in the lane (the account export holds its own weight). */
export function exemptFromReadLane(): void {
  const scope = scopes.getStore();
  if (scope) scope.lane = false;
}

/**
 * The scope of every request of the app, registered before the ETag middleware: the ETag reads the answer, and the scope
 * ends its leases only after that, when the answer has been sent (a GET's reads are held; the body is wrapped).
 */
export function readLaneScope(gate: UploadGate = READ_GATE) {
  return async (c: Context, next: Next) => {
    const scope = readScope(READ_RAW_FACTOR, c.req.method === "GET", gate);
    await inReadScope(scope, next);
    if (scope.leases.size === 0) return;
    const res = c.res;
    if (!res.body) {
      scope.release();
      return;
    }
    c.res = new Response(releaseWhenSent(res.body, scope.release), {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  };
}
