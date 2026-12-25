// TE-23 (#3219, AC 4): the migration backup copies verified dumps to the host volume, run against a fake docker and a fake backup.sh
import test from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const SCRIPT = new URL("../../../../config/deploy/scripts/migration-backup.sh", import.meta.url)
  .pathname;

// The fake docker logs its arguments; with -i it stores stdin under the volume folder, named by the last argument; a size check
// (wc -c) answers the stored size; FAKE_TRUNCATE=1 stores one byte only, as a short copy would.
const FAKE_DOCKER = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DOCKER_LOG"
last="\${@: -1}"
case "$*" in
  *" -i "*) if [ -n "\${FAKE_TRUNCATE:-}" ]; then head -c 1 > "$FAKE_VOLUME/$last"; else cat > "$FAKE_VOLUME/$last"; fi ;;
esac
case "$*" in
  *"wc -c"*) if [ -f "$FAKE_VOLUME/$last" ]; then wc -c < "$FAKE_VOLUME/$last"; else echo 0; fi ;;
esac
`;

// The fake backup.sh writes the two dumps the real one writes, into BACKUP_DIR (or the names given by FAKE_DUMPS).
const FAKE_BACKUP = `#!/usr/bin/env bash
for name in \${FAKE_DUMPS-pflanzendex-test.dump keycloak-test.dump}; do
  printf 'dump-a' > "$BACKUP_DIR/$name"
done
`;

function setup({ dumps, truncate } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "migration-backup-"));
  const volume = join(dir, "volume");
  mkdirSync(volume);
  for (const [name, body] of [
    ["docker", FAKE_DOCKER],
    ["backup.sh", FAKE_BACKUP],
  ]) {
    writeFileSync(join(dir, name), body);
    chmodSync(join(dir, name), 0o755);
  }
  const env = {
    ...process.env,
    PATH: `${dir}:${process.env.PATH}`,
    RUNNER_TEMP: dir,
    BACKUP_SCRIPT: join(dir, "backup.sh"),
    BACKUP_VOLUME: "test-backups",
    BACKUP_KEEP: "3",
    BACKUP_IMAGE: "test-image",
    FAKE_DOCKER_LOG: join(dir, "log"),
    FAKE_VOLUME: volume,
  };
  if (dumps !== undefined) env.FAKE_DUMPS = dumps;
  if (truncate) env.FAKE_TRUNCATE = "1";
  return { env, volume, log: join(dir, "log") };
}

const run = (env) => spawnSync("bash", [SCRIPT], { env, encoding: "utf8" });

test("TE-23 (#3219) AC 4: both dumps are copied to the host volume, sizes checked, and the host keeps the newest three", () => {
  const { env, volume, log } = setup();
  const result = run(env);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(volume, "pflanzendex-test.dump"), "utf8"), "dump-a");
  assert.equal(readFileSync(join(volume, "keycloak-test.dump"), "utf8"), "dump-a");
  assert.match(result.stdout, /backup copied: pflanzendex-test\.dump \(6 bytes\)/);
  assert.match(result.stdout, /newest 3 of each kind/);
  const calls = readFileSync(log, "utf8");
  assert.match(calls, /-v test-backups:\/backups test-image sh -c/);
  assert.match(calls, / 3\n?$/m, "the prune call gets the keep count as its argument");
});

test("TE-23 (#3219) AC 4: a short copy fails the backup before any migration runs", () => {
  const { env } = setup({ truncate: true });
  const result = run(env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /bytes on the host/);
});

test("TE-23 (#3219) AC 4: a backup that writes no dump fails", () => {
  const { env } = setup({ dumps: "" });
  const result = run(env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /wrote no dump/);
});

test("TE-23 (#3219) AC 4: a dump with an unexpected name is refused, nothing is copied", () => {
  const { env, volume } = setup({ dumps: "pflanzendex-test.dump pflanzendex-a+b.dump" });
  const result = run(env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unexpected dump name pflanzendex-a\+b\.dump/);
  assert.equal(existsSync(join(volume, "pflanzendex-a+b.dump")), false);
  assert.ok(readdirSync(volume).length <= 1);
});
