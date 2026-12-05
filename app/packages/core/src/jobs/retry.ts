import { JOB_LIMITS } from "./types";

/** The wait doubles with every attempt; the exponent stops at 30, far above any cap of the limits. */
const DOUBLING = 2;
const MAX_EXPONENT = 30;

/** Delay before the next try after `attempts` failed runs (1 = the first run failed): doubling, capped (assumption). */
export function retryDelayMs(attempts: number): number {
  const { baseMs, capMs } = JOB_LIMITS.backoff;
  const exponent = Math.max(0, Math.min(attempts - 1, MAX_EXPONENT));
  return Math.min(baseMs * DOUBLING ** exponent, capMs);
}

/** When to run a job again, or `null` when no attempts are left (the job is then dead and stays visible, P-10). */
export function nextRetryAt(attempts: number, maxAttempts: number, now: Date): Date | null {
  return attempts >= maxAttempts ? null : new Date(now.getTime() + retryDelayMs(attempts));
}
