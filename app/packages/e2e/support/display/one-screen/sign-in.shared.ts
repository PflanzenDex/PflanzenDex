import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// One sign-in per account for all workers of a UI gate run (issue 3309). Each worker signed in every account on its own: 30
// sign-ins and 16 % of the test time in one shard. Shared sessions are safe only while no context renews one: the realm accepts
// a refresh token once, so a second context with the same session would be signed out. The caller gives the age limit.
/* eslint-disable security/detect-non-literal-fs-filename -- files in the private temp folder of this run, named by account */

/** Switched on by the scripts of the read-only UI gates; the device check writes and runs longer, so it never shares. */
export const SHARE_VARIABLE = "E2E_SHARE_SIGN_IN";
/** The folder of one run, set by the main process before the workers start (they inherit it). */
export const FOLDER_VARIABLE = "E2E_SIGN_IN_DIR";
const POLL_MS = 100;

type Env = Record<string, string | undefined>;

/**
 * Makes the folder of this run, readable by this user only, and removes it when the main process ends. It lies outside the
 * repository and the test results, so no session reaches an uploaded report.
 */
export function openSharedSignIns(env: Env = process.env): void {
  if (env[SHARE_VARIABLE] !== "1" || env[FOLDER_VARIABLE]) return;
  const folder = mkdtempSync(join(tmpdir(), "pflanzendex-sign-in-"));
  env[FOLDER_VARIABLE] = folder;
  process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
}

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code;

/** The stored session when it is younger than the limit, else undefined. */
function readFresh<T>(file: string, maxAgeMs: number): T | undefined {
  try {
    const stored = JSON.parse(readFileSync(file, "utf8")) as { at: number; state: T };
    return Date.now() - stored.at < maxAgeMs ? stored.state : undefined;
  } catch (error) {
    if (codeOf(error) === "ENOENT") return undefined;
    throw error;
  }
}

/** Takes the lock, or gives false while a live worker holds it. The lock of a worker that is gone is removed. */
function takeLock(lock: string): boolean {
  try {
    writeFileSync(lock, String(process.pid), { flag: "wx" });
    return true;
  } catch (error) {
    if (codeOf(error) !== "EEXIST") throw error;
  }
  try {
    const holder = Number(readFileSync(lock, "utf8"));
    if (holder > 0) process.kill(holder, 0);
  } catch (error) {
    if (codeOf(error) === "ESRCH") rmSync(lock, { force: true });
    else if (codeOf(error) !== "ENOENT") throw error;
  }
  return false;
}

/**
 * The session of `key`, younger than `maxAgeMs`: from the folder, or from `signIn`, which one worker runs while the others wait.
 * The age counts from the start of the sign-in. A failed sign-in fails its own test, and the next worker tries again.
 */
export async function sharedSignIn<T>(
  folder: string,
  key: string,
  maxAgeMs: number,
  signIn: () => Promise<T>,
): Promise<T> {
  const file = join(folder, `${key}.json`);
  const lock = join(folder, `${key}.lock`);
  for (;;) {
    const known = readFresh<T>(file, maxAgeMs);
    if (known !== undefined) return known;
    if (!takeLock(lock)) {
      await new Promise((done) => setTimeout(done, POLL_MS));
      continue;
    }
    try {
      // Another worker may have finished between the read and the lock.
      const late = readFresh<T>(file, maxAgeMs);
      if (late !== undefined) return late;
      const at = Date.now();
      const state = await signIn();
      const draft = `${file}.${process.pid}`;
      writeFileSync(draft, JSON.stringify({ at, state }), { mode: 0o600 });
      renameSync(draft, file);
      return state;
    } finally {
      rmSync(lock, { force: true });
    }
  }
}
