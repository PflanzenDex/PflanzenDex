// The photo storage of a CI job (`make ci-storage-up`, TE-05, issue 1630): without it the S3 adapter tests are skipped in every
// run. The pinned MinIO of config/dev/storage.compose.yaml comes from the GHCR mirror first, like the database (ci-database.mjs).
// The password is random and lives as long as the job. The S3_* settings go to GITHUB_ENV, so the next steps have them. It runs
// right after the checkout, so it imports nothing from node_modules.
//   node ci-storage.mjs <port>
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { isEntryPoint } from "../../check/shared/entry-point.mjs";
import { pinnedImages, pulledRef } from "./image-pull.mjs";

export const CONTAINER = "pflanzendex-ci-storage";
const USER = "pflanzendex";

/** The arguments of `docker run`; the password is named only, docker takes its value from the environment. */
export function runArgs(ref, port) {
  const env = ["-e", `MINIO_ROOT_USER=${USER}`, "-e", "MINIO_ROOT_PASSWORD"];
  const publish = ["-p", `127.0.0.1:${port}:9000`];
  return ["run", "-d", "--name", CONTAINER, ...env, ...publish, ref, "server", "/data"];
}

const answers = async (url) => {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
};

/** Starts the storage and returns its S3_* settings when it answers. A failure throws and shows the container's log. */
export async function startStorage(
  docker,
  port,
  { env = process.env, log = console.error, tries = 120, waitMs = 500 } = {},
) {
  const password = randomBytes(24).toString("hex");
  const ref = pulledRef(docker, pinnedImages().minio, env, log);
  const run = spawnSync(docker, runArgs(ref, port), {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, MINIO_ROOT_PASSWORD: password },
  });
  if (run.status !== 0)
    throw new Error(
      `ci-storage-up: docker run failed: ${run.error?.message ?? `exit ${run.status}`}`,
    );
  const endpoint = `http://127.0.0.1:${port}`;
  for (let n = 0; n < tries; n++) {
    if (await answers(`${endpoint}/minio/health/live`))
      return {
        S3_ENDPOINT: endpoint,
        S3_REGION: "eu-central-1",
        S3_BUCKET: "pflanzendex-test",
        S3_ACCESS_KEY_ID: USER,
        S3_SECRET_ACCESS_KEY: password,
      };
    await sleep(waitMs);
  }
  spawnSync(docker, ["logs", "--tail", "50", CONTAINER], { stdio: "inherit" });
  throw new Error(
    `ci-storage-up: the storage did not answer after ${tries} checks, its log is above`,
  );
}

if (isEntryPoint(import.meta.url)) {
  const port = process.argv[2] ?? "";
  const envFile = process.env["GITHUB_ENV"];
  if (!/^\d+$/.test(port) || !envFile) {
    console.error(
      "usage: ci-storage.mjs <port> (CI only: GITHUB_ENV names the file for the S3_* settings)",
    );
    process.exitCode = 2;
  } else {
    const began = Date.now();
    try {
      const settings = await startStorage("docker", port);
      console.log(`::add-mask::${settings.S3_SECRET_ACCESS_KEY}`);
      const lines = Object.entries(settings).map(([name, value]) => `${name}=${value}\n`);
      appendFileSync(envFile, lines.join(""));
      const seconds = ((Date.now() - began) / 1000).toFixed(1);
      console.log(`ci-storage-up: MinIO answers on port ${port} after ${seconds} s`);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
