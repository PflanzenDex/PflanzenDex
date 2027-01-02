// TE-05 (issue 1630): the photo storage of a CI job. A fake docker writes its calls to a file, a local server plays MinIO.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { CONTAINER, startStorage } from "./ci-storage.mjs";
import { mirrorRef, pinnedImages } from "./image-pull.mjs";

const MIRROR = "ghcr.io/pflanzendex";
const MINIO = pinnedImages().minio;
const dirs = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// `failure`: this docker command exits 1. The password that `docker run` gets through its environment is logged as well.
function fakeDocker(failure = "none") {
  const dir = mkdtempSync(join(tmpdir(), "ci-storage-"));
  dirs.push(dir);
  const docker = join(dir, "docker");
  const text = `#!/bin/sh
echo "$*" >> "${dir}/log"
[ "$1" = run ] && echo "password $MINIO_ROOT_PASSWORD" >> "${dir}/log"
[ "$1" = image ] && exit 1
[ "$1" = "${failure}" ] && exit 1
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

// A server that answers the health check with `status`, and its port.
async function fakeMinio(t, status) {
  const server = createServer((req, res) => {
    res.statusCode = req.url === "/minio/health/live" ? status : 404;
    res.end();
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  return server.address().port;
}

const options = { env: { GATE_IMAGE_MIRROR: MIRROR }, log: () => {}, tries: 2, waitMs: 1 };

describe("TE-05 the photo storage of a CI job (issue 1630)", () => {
  test("the pinned image of the mirror is started, and the settings carry the password of the container", async (t) => {
    const { docker, calls } = fakeDocker();
    const port = await fakeMinio(t, 200);
    const settings = await startStorage(docker, port, options);
    const ref = mirrorRef(MINIO, MIRROR);
    assert.deepEqual(calls("pull"), [`pull ${ref}`]);
    assert.deepEqual(calls("run"), [
      `run -d --name ${CONTAINER} -e MINIO_ROOT_USER=pflanzendex -e MINIO_ROOT_PASSWORD -p 127.0.0.1:${port}:9000 ${ref} server /data`,
    ]);
    const { S3_SECRET_ACCESS_KEY: password, ...rest } = settings;
    assert.match(password, /^[0-9a-f]{48}$/);
    assert.deepEqual(calls("password"), [`password ${password}`]);
    assert.deepEqual(rest, {
      S3_ENDPOINT: `http://127.0.0.1:${port}`,
      S3_REGION: "eu-central-1",
      S3_BUCKET: "pflanzendex-test",
      S3_ACCESS_KEY_ID: "pflanzendex",
    });
  });

  test("a failed pull, a failed start and a storage that never gets ready end with their own message", async (t) => {
    const port = await fakeMinio(t, 503);
    const pull = fakeDocker("pull");
    await assert.rejects(startStorage(pull.docker, port, options), /image pull failed: .*minio/);
    assert.deepEqual(pull.calls("run"), []);
    const run = fakeDocker("run");
    await assert.rejects(startStorage(run.docker, port, options), /docker run failed: exit 1/);
    const silent = fakeDocker();
    await assert.rejects(
      startStorage(silent.docker, port, options),
      /did not answer after 2 checks/,
    );
    assert.equal(silent.calls("logs").length, 1);
  });

  test("outside of CI the command refuses before it starts anything", () => {
    const script = fileURLToPath(new URL("./ci-storage.mjs", import.meta.url));
    const env = { ...process.env, GITHUB_ENV: "" };
    const run = spawnSync(process.execPath, [script, "19000"], { env, encoding: "utf8" });
    assert.equal(run.status, 2);
    assert.match(run.stderr, /CI only/);
  });
});
