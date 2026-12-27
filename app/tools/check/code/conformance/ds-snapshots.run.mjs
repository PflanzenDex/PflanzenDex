// The container run of the QG-U5 visual regression (US-QG-02, issue 3380): the image is pulled first with the timeout, the retry
// and the mirror of image-pull.mjs, and a container that never started is told apart from pictures that differ.
import { spawnSync } from "node:child_process";
import { ensureImageOnce } from "../../../workflow/worktree/image-pull.mjs";

// `docker run` exits with 125 when docker itself failed, so the container did not start.
const DOCKER_FAILED = 125;

/** Runs the container: { status }, plus `notStarted` (the reason) when it never started. A failed pull never throws. */
export function runContainer(docker, image, args, { env = process.env, log } = {}) {
  try {
    ensureImageOnce(docker, image, env, log);
  } catch (error) {
    return { status: 1, notStarted: error.message };
  }
  const run = spawnSync(docker, args, { stdio: "inherit" });
  if (run.error) return { status: 1, notStarted: run.error.message };
  if (run.status === DOCKER_FAILED)
    return { status: DOCKER_FAILED, notStarted: `docker run exited with ${DOCKER_FAILED}` };
  return { status: run.status ?? 1 };
}

/** The message of a run whose status is not 0. */
export function failureText({ notStarted }, results) {
  if (notStarted)
    return `\nQG-U5 snapshots: the browser container did not start, no picture was compared: ${notStarted}`;
  return `\nQG-U5 snapshots: screenshots differ; diff images are in ${results}. If the change is intended run \`make ds-snapshots\` and commit the new baselines.`;
}
