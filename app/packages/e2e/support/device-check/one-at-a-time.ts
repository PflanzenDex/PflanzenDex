import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";

// The cells of one `make device-check` run run in parallel workers (DEVICE_CHECK_WORKERS, default 4) and share the demo accounts.
// A flow that writes data of a shared account (a friend request, the archive of a plant) takes a lock for the whole write cycle, so
// that two cells never change the same row at the same time: a plant that one cell archived is not archived again by another.

/** A lock older than this belongs to a cell that died; it is taken over. */
const LOCK_STALE_MS = 90_000;
const LOCK_POLL_MS = 500;

/** Runs `work` while no other cell holds the lock `name` (a lock directory in the temp folder, made atomically by `mkdir`). */
export async function oneAtATime<T>(page: Page, name: string, work: () => Promise<T>): Promise<T> {
  const lock = join(tmpdir(), `pflanzendex-device-check-${name}.lock`);
  for (;;) {
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed name in the temp folder
      await mkdir(lock);
      break;
    } catch {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed name in the temp folder
      const since = await stat(lock).then(
        (s) => Date.now() - s.mtimeMs,
        () => 0,
      );
      if (since > LOCK_STALE_MS) await rm(lock, { recursive: true, force: true });
      else await page.waitForTimeout(LOCK_POLL_MS);
    }
  }
  try {
    return await work();
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}
