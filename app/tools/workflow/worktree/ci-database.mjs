// The database of a CI job (`make ci-db-up`, US-QG-02, issue 3383). It replaces the `services:` container: GitHub pulls the image
// of a service from Docker Hub in every job and has no fallback. Here the pinned image comes from the GHCR mirror
// (GATE_IMAGE_MIRROR) and falls back to Docker Hub with the timeout and the retry of image-pull.mjs. It runs right after the
// checkout, so it imports nothing from node_modules.
//   node ci-database.mjs <port>
import { spawnSync } from "node:child_process";
import { isEntryPoint } from "../../check/shared/entry-point.mjs";
import { pinnedImages, pulledRef } from "./image-pull.mjs";

export const CONTAINER = "pflanzendex-ci-db";
const DATABASE = "pflanzendex_test";

/** The arguments of `docker run`: the same user, password, database and port as the service container had. */
export function runArgs(ref, port) {
  const env = ["-e", "POSTGRES_PASSWORD=postgres", "-e", `POSTGRES_DB=${DATABASE}`];
  return ["run", "-d", "--name", CONTAINER, ...env, "-p", `${port}:5432`, ref];
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Starts the database and returns when it answers. The check goes over TCP: the temporary server of the image's first start
 * listens on its socket only, so a check over the socket can pass too early. A failure throws and shows the container's log.
 */
export function startDatabase(
  docker,
  port,
  { env = process.env, log = console.error, tries = 120, waitMs = 500 } = {},
) {
  const ref = pulledRef(docker, pinnedImages().postgres, env, log);
  const run = spawnSync(docker, runArgs(ref, port), { stdio: ["ignore", "ignore", "inherit"] });
  if (run.status !== 0)
    throw new Error(`ci-db-up: docker run failed: ${run.error?.message ?? `exit ${run.status}`}`);
  const ready = ["exec", CONTAINER, "pg_isready", "-q", "-h", "127.0.0.1", "-d", DATABASE];
  for (let n = 0; n < tries; n++) {
    if (spawnSync(docker, ready, { stdio: "ignore" }).status === 0) return ref;
    sleep(waitMs);
  }
  spawnSync(docker, ["logs", "--tail", "50", CONTAINER], { stdio: "inherit" });
  throw new Error(`ci-db-up: the database did not answer after ${tries} checks, its log is above`);
}

if (isEntryPoint(import.meta.url)) {
  const port = process.argv[2] ?? "";
  if (!/^\d+$/.test(port)) {
    console.error("usage: ci-database.mjs <port>");
    process.exitCode = 2;
  } else {
    const began = Date.now();
    try {
      const ref = startDatabase("docker", port);
      const seconds = ((Date.now() - began) / 1000).toFixed(1);
      console.log(`ci-db-up: ${ref} answers on port ${port} after ${seconds} s`);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
