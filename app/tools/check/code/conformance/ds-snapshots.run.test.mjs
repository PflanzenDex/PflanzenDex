// US-QG-02 (issue 3380): a container that never started is not a picture that differs. A fake docker answers by its environment.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { failureText, runContainer } from "./ds-snapshots.run.mjs";

const IMAGE = "mcr.microsoft.com/playwright:v1.2.3-noble";
const MIRROR = "ghcr.io/pflanzendex";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ds-run-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** A docker that logs its calls; `image`, `pull` and `run` are the exit codes of these commands. */
function fakeDocker({ image = 1, pull = 0, run = 0 }) {
  const dir = fs.mkdtempSync(path.join(tmp, "docker-"));
  const docker = path.join(dir, "docker");
  const log = path.join(dir, "log");
  fs.writeFileSync(
    docker,
    `#!/bin/sh\necho "$*" >> "${log}"\ncase "$1" in\n  image) exit ${image} ;;\n  pull) exit ${pull} ;;\n  run) exit ${run} ;;\nesac\nexit 0\n`,
    { mode: 0o755 },
  );
  return { docker, calls: () => fs.readFileSync(log, "utf8").trim().split("\n") };
}
const start = (docker, env = {}) =>
  runContainer(docker, IMAGE, ["run", IMAGE], { env, log: () => {} });

describe("QG-U5 · US-QG-02 · the container run of the snapshots (#3380)", () => {
  it("QG-U5 · US-QG-02 · the image comes from the mirror before the run", () => {
    const { docker, calls } = fakeDocker({});
    assert.deepEqual(start(docker, { GATE_IMAGE_MIRROR: MIRROR }), { status: 0 });
    assert.deepEqual(calls(), [
      `image inspect ${IMAGE}`,
      `pull ${MIRROR}/playwright:v1.2.3-noble`,
      `tag ${MIRROR}/playwright:v1.2.3-noble ${IMAGE}`,
      `run ${IMAGE}`,
    ]);
  });

  it("QG-U5 · US-QG-02 · a failed pull starts no container and says so, without asking for new baselines", () => {
    const { docker, calls } = fakeDocker({ pull: 1 });
    const result = start(docker);
    assert.notEqual(result.status, 0);
    assert.ok(!calls().some((c) => c.startsWith("run ")));
    const text = failureText(result, "results");
    assert.match(text, /image pull failed/);
    assert.match(text, /no picture was compared/);
    assert.doesNotMatch(text, /screenshots differ|make ds-snapshots/);
  });

  it("QG-U5 · US-QG-02 · docker's own failure (exit 125) is not a picture that differs", () => {
    const result = start(fakeDocker({ image: 0, run: 125 }).docker);
    assert.equal(result.status, 125);
    assert.doesNotMatch(failureText(result, "results"), /screenshots differ|make ds-snapshots/);
  });

  it("QG-U5 · US-QS-07 · a failed comparison still fails and names the diff images and the renewal", () => {
    const result = start(fakeDocker({ image: 0, run: 1 }).docker);
    assert.deepEqual(result, { status: 1 });
    assert.match(failureText(result, "results"), /screenshots differ.*results.*make ds-snapshots/);
  });
});
