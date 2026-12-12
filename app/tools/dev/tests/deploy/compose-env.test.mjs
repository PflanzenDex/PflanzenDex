// Tests for deploy/scripts/compose-env.sh (TE-21, #2832): it writes the settings of one deploy from stdin to a new 0600 file
// that the runner sources and Compose reads. It replaces apply-env.sh, so the input rules of apply-env stay: the same
// validation, the same quoting, and only key names are ever printed.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, after } from "node:test";

// Folders this file makes are removed after it, also when a test fails (#1278).
const madeDirs = [];
after(() => {
  for (const dir of madeDirs) rmSync(dir, { recursive: true, force: true });
});
function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  madeDirs.push(dir);
  return dir;
}

const deploy = new URL("../../../../config/deploy/", import.meta.url).pathname;
const script = join(deploy, "scripts/compose-env.sh");
const mode = (path) => statSync(path).mode & 0o777;

// Runs the script with `input` on stdin; `target` is the file it writes (its folder must exist).
const run = (target, input) =>
  spawnSync("bash", [script, target], { encoding: "utf8", input, env: { PATH: process.env.PATH } });

test("TE-21 compose-env writes the keys as KEY=value lines in a new file with mode 0600", () => {
  const dir = tempDir("compose-env-");
  const target = join(dir, "deploy.env");
  const r = run(target, "APP_URL=https://app.example.test\nCADDY_SCHEME=http://\n");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    readFileSync(target, "utf8"),
    "APP_URL=https://app.example.test\nCADDY_SCHEME=http://\n",
  );
  assert.equal(mode(target), 0o600);
});

test("TE-21 compose-env replaces an older file completely: nothing of the old file survives (no merge)", () => {
  const dir = tempDir("compose-env-");
  const target = join(dir, "deploy.env");
  writeFileSync(target, "OLD_ONLY=1\nAPP_URL=https://old.example.test\n");
  assert.equal(run(target, "APP_URL=https://app.example.test\n").status, 0);
  assert.equal(readFileSync(target, "utf8"), "APP_URL=https://app.example.test\n");
});

test("TE-21 compose-env logs only key names and added, never a value", () => {
  const dir = tempDir("compose-env-");
  const r = run(join(dir, "deploy.env"), "MAIL_UI_HASH=$2a$14$secret\nFEATURES=social,ai\n");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "compose-env: MAIL_UI_HASH added\ncompose-env: FEATURES added\n");
  assert.doesNotMatch(r.stdout + r.stderr, /secret|social/);
});

test("TE-21 compose-env quotes values that the shell and Compose would otherwise expand, and sourced values match", () => {
  const dir = tempDir("compose-env-");
  const target = join(dir, "deploy.env");
  const input = [
    "MAIL_UI_HASH=$2a$14$abc#def",
    "KEYCLOAK_JAVA_HEAP=-Xms128m -Xmx512m",
    "PLAIN=https://app.example.test:8443",
    "HOME_LIKE=~/data",
    "",
  ].join("\n");
  assert.equal(run(target, input).status, 0);
  assert.equal(
    readFileSync(target, "utf8"),
    "MAIL_UI_HASH='$2a$14$abc#def'\nKEYCLOAK_JAVA_HEAP='-Xms128m -Xmx512m'\nPLAIN=https://app.example.test:8443\nHOME_LIKE='~/data'\n",
  );
  const sourced = spawnSync(
    "bash",
    [
      "-c",
      `set -a; . "${target}"; printf '%s|%s|%s' "$MAIL_UI_HASH" "$KEYCLOAK_JAVA_HEAP" "$HOME_LIKE"`,
    ],
    { encoding: "utf8" },
  );
  assert.equal(sourced.stdout, "$2a$14$abc#def|-Xms128m -Xmx512m|~/data");
});

test("TE-21 compose-env refuses bad input and leaves the target and the folder untouched", () => {
  const bad = [
    "a=1\n", // lower case key
    "1A=1\n", // starts with a digit
    "A B=1\n", // space in the key
    "A\n", // no value separator
    "A=\n", // empty value
    "A=x\ty\n", // control character
    "A=x\ry\n",
    "A=it's\n", // single quote
    "A=ends\\\n", // trailing backslash
    "A=1\nA=2\n", // key twice
    "A=1\nBAD LINE\n", // second line invalid: nothing is written
    `A=${"x".repeat(4097)}\n`,
  ];
  for (const input of bad) {
    const dir = tempDir("compose-env-");
    const target = join(dir, "deploy.env");
    writeFileSync(target, "A=orig\n");
    const before = readdirSync(dir).sort();
    const r = run(target, input);
    assert.equal(r.status, 1, JSON.stringify(input.slice(0, 20)));
    assert.match(r.stderr, /ERROR: compose-env/);
    assert.equal(readFileSync(target, "utf8"), "A=orig\n");
    assert.deepEqual(readdirSync(dir).sort(), before);
  }
});

test("TE-21 compose-env never prints the value of a rejected line", () => {
  const dir = tempDir("compose-env-");
  const r = run(join(dir, "deploy.env"), "A=SECRET'VALUE\n");
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.stdout + r.stderr, /SECRET/);
});

test("TE-21 compose-env with no input writes an empty file and says so", () => {
  const dir = tempDir("compose-env-");
  const target = join(dir, "deploy.env");
  const r = run(target, "");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "compose-env: no keys given, empty file written\n");
  assert.equal(readFileSync(target, "utf8"), "");
});

test("TE-21 compose-env refuses a target whose folder does not exist, and writes nothing", () => {
  const dir = tempDir("compose-env-");
  const target = join(dir, "missing", "deploy.env");
  const r = run(target, "A=1\n");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /folder of the target does not exist/);
  assert.equal(existsSync(target), false);
});

test("TE-21 compose-env drops nothing else in its folder: no temporary file is left behind", () => {
  const dir = tempDir("compose-env-");
  assert.equal(run(join(dir, "deploy.env"), "A=1\n").status, 0);
  assert.deepEqual(readdirSync(dir), ["deploy.env"]);
});
