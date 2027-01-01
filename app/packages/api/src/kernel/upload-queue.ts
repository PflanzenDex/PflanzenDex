const MIB = 1024 * 1024;

/**
 * Bytes that requests holding a photo may hold together in this process (NFR-12, issue 3437).
 * The API container has 512 MiB: 512 − 180 (loaded API process) − 180 (one image decode) − 32 (headroom) = 120.
 */
export const UPLOAD_BUDGET_BYTES = 120 * MIB;
/** One account may hold 45 MiB (3 × the 15 MiB upload limit), so one account cannot take the whole budget. */
export const ACCOUNT_SHARE_BYTES = 45 * MIB;
/** A waiting request gives up after this time and answers 429. */
export const UPLOAD_WAIT_MS = 20_000;
/** At most this many requests wait in total; the next one is refused at once. */
export const UPLOAD_QUEUE_MAX = 32;
/** At most this many requests of one account wait; a flood from one account cannot fill the queue. */
export const UPLOAD_QUEUE_PER_ACCOUNT = 4;
/** Retry-After of a refused request, in seconds. */
export const UPLOAD_RETRY_AFTER_SECONDS = 10;

export type Admission =
  /** `large`: the reservation is above the account share (its body gets the shorter total deadline). */
  { admitted: true; large: boolean; release: () => void } | { admitted: false; retryAfter: number };

export interface UploadGate {
  /** Reserves `bytes` for `account`, waiting for room; the signal of the request leaves the queue on abort. */
  admit(account: string, bytes: number, signal?: AbortSignal): Promise<Admission>;
  held(): number;
  heldBy(account: string): number;
  waiting(): number;
}

export interface GateOptions {
  budget?: number;
  accountShare?: number;
  waitMs?: number;
  queueMax?: number;
  queuePerAccount?: number;
}

type Limits = Required<GateOptions>;

interface Waiter {
  account: string;
  bytes: number;
  /** Answers the request and ends its wait (the timer and the abort listener are removed). */
  done: (a: Admission) => void;
}

interface State {
  limits: Limits;
  total: number;
  byAccount: Map<string, number>;
  queue: Waiter[];
}

const REFUSED: Admission = { admitted: false, retryAfter: UPLOAD_RETRY_AFTER_SECONDS };

function resolveLimits(options: GateOptions): Limits {
  return {
    budget: options.budget ?? UPLOAD_BUDGET_BYTES,
    accountShare: options.accountShare ?? ACCOUNT_SHARE_BYTES,
    waitMs: options.waitMs ?? UPLOAD_WAIT_MS,
    queueMax: options.queueMax ?? UPLOAD_QUEUE_MAX,
    queuePerAccount: options.queuePerAccount ?? UPLOAD_QUEUE_PER_ACCOUNT,
  };
}

function bytesOf(s: State, account: string): number {
  return s.byAccount.get(account) ?? 0;
}

/** Fits the budget: above the budget a request is admitted only when nothing else is held. */
function budgetFits(s: State, bytes: number): boolean {
  const { budget } = s.limits;
  return bytes > budget ? s.total === 0 : s.total + bytes <= budget;
}

/** Fits the account share: above the share a request is admitted only when its account holds nothing. */
function shareFits(s: State, account: string, bytes: number): boolean {
  const { accountShare } = s.limits;
  const mine = bytesOf(s, account);
  return bytes > accountShare ? mine === 0 : mine + bytes <= accountShare;
}

function reserve(s: State, account: string, bytes: number): Admission {
  s.total += bytes;
  s.byAccount.set(account, bytesOf(s, account) + bytes);
  let released = false;
  return {
    admitted: true,
    large: bytes > s.limits.accountShare,
    release: () => {
      if (released) return;
      released = true;
      unreserve(s, account, bytes);
      pump(s);
    },
  };
}

function unreserve(s: State, account: string, bytes: number): void {
  s.total -= bytes;
  const left = bytesOf(s, account) - bytes;
  if (left > 0) s.byAccount.set(account, left);
  else s.byAccount.delete(account);
}

/**
 * Admits the waiters in arrival order. A waiter that the budget holds back stops the queue: every later waiter and
 * every new request waits behind it until it fits, so small requests cannot starve a large one. A waiter that fits
 * the budget but not its account share holds back only the later waiters of its own account.
 */
function pump(s: State): void {
  const blocked = new Set<string>();
  for (let i = 0; i < s.queue.length;) {
    const w = s.queue[i];
    if (w === undefined) break;
    if (blocked.has(w.account) || !shareFits(s, w.account, w.bytes)) {
      blocked.add(w.account);
      i += 1;
    } else if (budgetFits(s, w.bytes)) {
      s.queue.splice(i, 1);
      w.done(reserve(s, w.account, w.bytes));
    } else {
      break;
    }
  }
}

function leave(s: State, waiter: Waiter): void {
  const i = s.queue.indexOf(waiter);
  if (i >= 0) s.queue.splice(i, 1);
}

/** Queues a waiter; its timer or the abort of its request leaves the queue and refuses it. */
function enqueue(
  s: State,
  req: { account: string; bytes: number; signal: AbortSignal | undefined },
  resolve: (a: Admission) => void,
): Waiter {
  const { account, bytes, signal } = req;
  const waiter: Waiter = {
    account,
    bytes,
    done: (a) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", expire);
      resolve(a);
    },
  };
  const expire = () => {
    leave(s, waiter);
    waiter.done(REFUSED);
    pump(s);
  };
  const timer = setTimeout(expire, s.limits.waitMs);
  s.queue.push(waiter);
  signal?.addEventListener("abort", expire, { once: true });
  return waiter;
}

/**
 * Every request enters the queue and the queue is pumped, so a new request never passes a waiter that is ahead of it.
 * A request the queue has no room for (the queue or its account's share of it is full) is refused at once.
 */
function admitOrWait(
  s: State,
  account: string,
  bytes: number,
  signal?: AbortSignal,
): Promise<Admission> {
  if (signal?.aborted) return Promise.resolve(REFUSED);
  return new Promise<Admission>((resolve) => {
    const waiter = enqueue(s, { account, bytes, signal }, resolve);
    pump(s);
    if (!s.queue.includes(waiter)) return;
    const own = s.queue.filter((w) => w.account === account).length;
    if (s.queue.length > s.limits.queueMax || own > s.limits.queuePerAccount) {
      leave(s, waiter);
      waiter.done(REFUSED);
    }
  });
}

/**
 * A byte budget with a FIFO queue. A request that fits is admitted at once; one that does not waits with its body
 * unread. A waiter that the budget holds back blocks every later request until it fits; a waiter that only its own
 * account's share holds back blocks only the later requests of that account. A request above the budget is admitted
 * only when nothing else is held; a request above the account share only when its account holds nothing.
 */
export function createUploadGate(options: GateOptions = {}): UploadGate {
  const s: State = { limits: resolveLimits(options), total: 0, byAccount: new Map(), queue: [] };
  return {
    admit: (account, bytes, signal) => admitOrWait(s, account, bytes, signal),
    held: () => s.total,
    heldBy: (account) => bytesOf(s, account),
    waiting: () => s.queue.length,
  };
}
