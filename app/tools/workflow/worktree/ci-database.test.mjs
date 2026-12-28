// US-QG-02 (issue 3383): the database of a CI job. A fake docker writes its calls to a file; files in its folder make it fail.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { CONTAINER, startDatabase } from "./ci-database.mjs";
import { mirrorRef, pinnedImages } from "./image-pull.mjs";

const MIRROR = "ghcr.io/pflanzendex";
const POSTGRES = pinnedImages().postgres;
const dirs = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// `fail-<command>`: this docker command exits 1; `fail-mirror`: only a pull from the mirror does.
function fakeDocker(...failures) {
  const dir = mkdtempSync(join(tmpdir(), "ci-database-"));
  dirs.push(dir);
  for (const name of failures) writeFileSync(join(dir, `fail-${name}`), "");
  const docker = join(dir, "docker");
  const text = `#!/bin/sh
echo "$*" >> "${dir}/log"
[ "$1" = image ] && exit 1
[ -e "${dir}/fail-$1" ] && exit 1
case "$*" in "pull ${MIRROR}"*) [ -e "${dir}/fail-mirror" ] && exit 1 ;; esac
exit 0
`;
  writeFileSync(docker, text);
  chmodSync(docker, 0o755);
  const calls = (command) =>
    (existsSync(join(dir, "log")) ? readFileSync(join(dir, "log"), "utf8") : "")
      .split("\n")
      .filter((line) => line.startsWith(`${command} `));
  return { docker, calls };
}

const options = (more = {}) => ({
  env: { GATE_IMAGE_MIRROR: MIRROR },
  log: () => {},
  tries: 2,
  waitMs: 1,
  ...more,
});

describe("US-QG-02 the database of a CI job (issue 3383)", () => {
  test("the image of the mirror is started by its digest, Docker Hub is not asked", () => {
    const { docker, calls } = fakeDocker();
    const ref = mirrorRef(POSTGRES, MIRROR);
    assert.equal(startDatabase(docker, 54329, options()), ref);
    assert.deepEqual(calls("pull"), [`pull ${ref}`]);
    assert.deepEqual(calls("run"), [
      `run -d --name ${CONTAINER} -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=pflanzendex_test -p 54329:5432 ${ref}`,
    ]);
    assert.match(calls("exec")[0], /pg_isready -q -h 127\.0\.0\.1 -d pflanzendex_test$/);
  });

  test("a digest that the mirror does not have yet comes from Docker Hub", () => {
    const { docker, calls } = fakeDocker("mirror");
    assert.equal(startDatabase(docker, 54329, options()), POSTGRES);
    assert.deepEqual(calls("pull"), [`pull ${mirrorRef(POSTGRES, MIRROR)}`, `pull ${POSTGRES}`]);
    assert.ok(calls("run")[0].endsWith(` ${POSTGRES}`));
  });

  test("without a mirror only Docker Hub is asked", () => {
    const { docker, calls } = fakeDocker();
    assert.equal(startDatabase(docker, 54329, options({ env: {} })), POSTGRES);
    assert.deepEqual(calls("pull"), [`pull ${POSTGRES}`]);
  });

  test("a failed pull, a failed start and a database that never answers end with their own message", () => {
    const pull = fakeDocker("pull");
    assert.throws(
      () => startDatabase(pull.docker, 54329, options()),
      /image pull failed: postgres/,
    );
    assert.deepEqual(pull.calls("run"), []);
    const run = fakeDocker("run");
    assert.throws(() => startDatabase(run.docker, 54329, options()), /docker run failed: exit 1/);
    const silent = fakeDocker("exec");
    assert.throws(
      () => startDatabase(silent.docker, 54329, options()),
      /did not answer after 2 checks/,
    );
    assert.equal(silent.calls("logs").length, 1);
  });
});
