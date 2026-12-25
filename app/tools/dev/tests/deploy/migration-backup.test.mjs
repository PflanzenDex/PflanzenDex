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
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const SCRIPT = new URL("../../../../config/deploy/scripts/migration-backup.sh", import.meta.url)
  .pathname;

// The fake docker logs its arguments. The container's sh -c script runs on this host: /backups is the fake volume folder, and the
// container's stdin is this process's stdin. FAKE_TRUNCATE=1 stores one byte only (a short copy); FAKE_CORRUPT=1 stores six other
// bytes (the same size, another content).
const FAKE_DOCKER = `#!/usr/bin/env bash
echo "$*" >> "$FAKE_DOCKER_LOG"
while [ "$#" -gt 0 ] && [ "$1" != "test-image" ]; do shift; done
shift
[ "$1" = sh ] && [ "$2" = -c ] || exit 0
script="$3"
script="\${script//\\/backups/$FAKE_VOLUME}"
if [ -n "\${FAKE_TRUNCATE:-}" ]; then script="\${script//cat > /head -c 1 > }"; fi
if [ -n "\${FAKE_CORRUPT:-}" ]; then script="\${script//cat > /printf XXXXXX > }"; fi
shift 3
exec bash -c "$script" "$@"
`;

// The fake backup.sh writes the dumps the real one writes into BACKUP_DIR (or the names given by FAKE_DUMPS).
const FAKE_BACKUP = `#!/usr/bin/env bash
for name in \${FAKE_DUMPS-pflanzendex-test.dump keycloak-test.dump}; do
  printf 'dump-a' > "$BACKUP_DIR/$name"
done
`;

function setup({ dumps, truncate, corrupt } = {}) {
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
  if (corrupt) env.FAKE_CORRUPT = "1";
  return { env, dir, volume, log: join(dir, "log") };
}

const run = (env) => spawnSync("bash", [SCRIPT], { env, encoding: "utf8" });
const mode = (path) => statSync(path).mode & 0o777;

test("TE-23 (#3219) AC 4: both dumps are copied to the host volume, checked by size and sha256, owner-only, and the host keeps the newest three", () => {
  const { env, volume, log } = setup();
  const result = run(env);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(volume, "pflanzendex-test.dump"), "utf8"), "dump-a");
  assert.equal(readFileSync(join(volume, "keycloak-test.dump"), "utf8"), "dump-a");
  assert.equal(mode(join(volume, "pflanzendex-test.dump")), 0o600);
  assert.equal(mode(join(volume, "keycloak-test.dump")), 0o600);
  assert.match(result.stdout, /backup copied: pflanzendex-test\.dump \(6 bytes, sha256 checked\)/);
  assert.match(result.stdout, /newest 3 of each kind/);
  const calls = readFileSync(log, "utf8");
  assert.match(calls, /-v test-backups:\/backups test-image sh -c/);
  assert.match(calls, / 3\n?$/m, "the prune call gets the keep count as its argument");
});

test("TE-23 (#3219) AC 4: a short copy fails the backup, and neither the final name nor a partial copy stays in the volume", () => {
  const { env, volume } = setup({ truncate: true });
  const result = run(env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /bytes on the host/);
  assert.deepEqual(readdirSync(volume), []);
});

test("TE-23 (#3219) AC 4: a copy of the same size with other content fails the sha256 check, and gets no final name", () => {
  const { env, volume } = setup({ corrupt: true });
  const result = run(env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /sha256 .* on the host/);
  assert.deepEqual(readdirSync(volume), []);
});

test("TE-23 (#3219) AC 4: a backup that writes no dump fails", () => {
  const { env } = setup({ dumps: "" });
  const result = run(env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /wrote no dump/);
});

test("TE-23 (#3219) AC 4: a dump with an unexpected name is refused, nothing is copied", () => {
  const { env, volume } = setup({ dumps: "pflanzendex-a+b.dump keycloak-test.dump" });
  const result = run(env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unexpected dump name pflanzendex-a\+b\.dump/);
  assert.deepEqual(readdirSync(volume), []);
});

test("TE-23 (#3219) AC 4: without the sign-in dump the migration does not run, and the app dump is not copied either", () => {
  const { env, volume } = setup({ dumps: "pflanzendex-test.dump" });
  const result = run(env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /need exactly one app dump and one sign-in dump, found 1 and 0/);
  assert.deepEqual(readdirSync(volume), []);
});

test("TE-23 (#3219) AC 4: two app dumps and one sign-in dump are refused, so no dump of this run is picked by chance", () => {
  const { env, volume } = setup({
    dumps: "pflanzendex-a.dump pflanzendex-b.dump keycloak-test.dump",
  });
  const result = run(env);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /found 2 and 1/);
  assert.deepEqual(readdirSync(volume), []);
});

test("TE-23 (#3219) AC 4: a partial copy of an earlier killed run is removed before this run copies", () => {
  const { env, volume } = setup();
  writeFileSync(join(volume, "pflanzendex-old.dump.partial"), "short");
  const result = run(env);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(join(volume, "pflanzendex-old.dump.partial")), false);
});

test("TE-23 (#3219) AC 4: the runner's copies are removed when the script ends, after a success and after a failure", () => {
  const ok = setup();
  assert.equal(run(ok.env).status, 0);
  assert.deepEqual(
    readdirSync(ok.dir).filter((name) => name.startsWith("pflanzendex-backup.")),
    [],
  );
  const failed = setup({ truncate: true });
  assert.equal(run(failed.env).status, 1);
  assert.deepEqual(
    readdirSync(failed.dir).filter((name) => name.startsWith("pflanzendex-backup.")),
    [],
  );
});
