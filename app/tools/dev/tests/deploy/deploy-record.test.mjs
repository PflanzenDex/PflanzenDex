// TE-23 (#3219): the record of the deployed commit (deploy-record.sh), run against a fake docker on PATH
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const SCRIPT = new URL("../../../../config/deploy/scripts/deploy-record.sh", import.meta.url)
  .pathname;
const SHA = "0123456789abcdef0123456789abcdef01234567";

// The fake docker logs its arguments, copies stdin when run with -i, and answers a read with FAKE_RECORD.
const FAKE_DOCKER = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DOCKER_LOG"
case "$*" in *" -i "*) cat > "$FAKE_DOCKER_STDIN" ;; esac
case "$*" in *"if [ -f"*) printf '%s' "$FAKE_RECORD" ;; esac
`;

function setup(recorded = "") {
  const dir = mkdtempSync(join(tmpdir(), "deploy-record-"));
  const fake = join(dir, "docker");
  writeFileSync(fake, FAKE_DOCKER);
  chmodSync(fake, 0o755);
  return {
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      FAKE_DOCKER_LOG: join(dir, "log"),
      FAKE_DOCKER_STDIN: join(dir, "stdin"),
      FAKE_RECORD: recorded,
      DEPLOY_RECORD_VOLUME: "test-volume",
      DEPLOY_RECORD_IMAGE: "test-image",
    },
    dir,
  };
}

const run = (args, env) => spawnSync("bash", [SCRIPT, ...args], { env, encoding: "utf8" });

test("TE-23 (#3219) FR-QG-14: read prints nothing when no commit is recorded yet", () => {
  const { env } = setup("");
  const result = run(["read"], env);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "");
});

test("TE-23 (#3219) FR-QG-14: read prints the recorded commit", () => {
  const { env } = setup(SHA);
  const result = run(["read"], env);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, SHA);
});

test("TE-23 (#3219) FR-QG-14: read refuses a record that is not a commit sha, and says so (P-10)", () => {
  const { env } = setup("not-a-sha");
  const result = run(["read"], env);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /not a commit sha/);
});

test("TE-23 (#3219) FR-QG-14: write sends the commit over stdin, never as an argument of the shell string", () => {
  const { env } = setup();
  const result = run(["write", SHA], env);
  assert.equal(result.status, 0);
  assert.equal(readFileSync(env.FAKE_DOCKER_STDIN, "utf8"), `${SHA}\n`);
  const log = readFileSync(env.FAKE_DOCKER_LOG, "utf8");
  assert.ok(!log.includes(SHA), "the commit must not appear in the docker arguments");
  assert.match(log, /deployed-commit/);
  assert.match(log, /\bmv\b/);
});

test("TE-23 (#3219) FR-QG-14: write refuses anything but a full commit sha before docker runs", () => {
  const { env } = setup();
  for (const bad of ["", "main", "0123456", `${SHA}; rm -rf /`, SHA.toUpperCase()]) {
    const result = run(["write", bad], env);
    assert.equal(result.status, 2, `status for "${bad}"`);
  }
  assert.equal(existsSync(env.FAKE_DOCKER_LOG), false);
});

test("TE-23 (#3219) FR-QG-14: an unknown subcommand prints the usage and fails", () => {
  const { env } = setup();
  const result = run(["delete"], env);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /usage: deploy-record\.sh/);
});
