// Tests for the allowlist of the deploy settings (.github/deploy-env-allowlist.txt) against the template (.env.example), and
// for the secret mapping of the Deploy workflow (TE-19, #1013, #1049; moved here from apply-env.test.mjs with apply-env, TE-21).
// Every key of the template is either sent from the GitHub environment (the allowlist) or excluded with a reason, so a new
// key forces a decision. Names that are not listed are never sent to the runner.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const deploy = new URL("../../../../config/deploy/", import.meta.url).pathname;

// Keys of .env.example that the workflow must never send, with the reason.
const excluded = {
  BACKUP_DIR: "where the dumps (password hashes, realm keys) are written is a host decision",
  BACKUP_REMOTE:
    "the rsync target of the dumps; from GitHub, a writer of the environment could send them elsewhere",
  // TE-21, TE-22: the images of one deploy. The workflow sets the seven content tags from the run (each computed from the
  // inputs of its image), never from the settings of the GitHub environment.
  ...Object.fromEntries(
    ["API", "WEB", "PROXY", "PROXY_MAIL", "KEYCLOAK", "DB_INIT", "TAILSCALE"].map((name) => [
      `IMAGE_TAG_${name}`,
      "the content tag of one image of the deploy, set by the Deploy workflow from the run, not a setting of the environment",
    ]),
  ),
  DEPLOY_ENV: "the name of the environment (test or prod), set by the Deploy workflow from the run",
  // TE-21 (#2832): the Compose overlays of the environment. The workflow sets them in the step that runs remote-deploy.sh,
  // by environment (test: four files, prod: the base file), so a setting of the GitHub environment cannot change them.
  COMPOSE_FILE:
    "the Compose overlays of the environment, set by the Deploy workflow in the step that runs remote-deploy.sh",
};

const envExample = readFileSync(join(deploy, ".env.example"), "utf8");
const templateKeys = new Set([...envExample.matchAll(/^#?([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]));
const allowlist = readFileSync(
  new URL("../../../../../.github/deploy-env-allowlist.txt", import.meta.url),
  "utf8",
)
  .split("\n")
  .filter((l) => l.trim() && !l.startsWith("#"))
  .map((l) => l.trim().split(/\s+/));
const workflow = readFileSync(
  new URL("../../../../../.github/workflows/deploy.yml", import.meta.url),
  "utf8",
);

test("TE-21 the Deploy workflow is the TE-21 one: it no longer runs apply-env.sh or deploy.sh (fails until it is in place)", () => {
  assert.ok(
    !workflow.includes("apply-env"),
    ".github/workflows/deploy.yml still runs apply-env.sh: the TE-21 workflow is not in place",
  );
  assert.ok(
    !workflow.includes("scripts/deploy.sh"),
    ".github/workflows/deploy.yml still runs deploy.sh: the TE-21 workflow is not in place",
  );
});

test("TE-19 every allowlisted key exists in .env.example and has the kind var or secret (#1013)", () => {
  assert.ok(allowlist.length > 0);
  const names = allowlist.map(([key]) => key);
  assert.equal(new Set(names).size, names.length, "duplicate key in the allowlist");
  for (const [key, kind, extra] of allowlist) {
    assert.match(key, /^[A-Z][A-Z0-9_]{0,63}$/);
    assert.ok(templateKeys.has(key), `${key} is not in .env.example`);
    assert.ok(kind === "var" || kind === "secret", `${key}: kind must be var or secret`);
    assert.equal(extra, undefined, `${key}: unexpected extra column`);
  }
});

test("TE-19 every key of .env.example is allowlisted or excluded with a reason, never both (#1013)", () => {
  const names = new Set(allowlist.map(([key]) => key));
  for (const key of templateKeys) {
    assert.ok(
      names.has(key) || key in excluded,
      `${key} is neither in deploy-env-allowlist.txt nor in the exclusion list`,
    );
    assert.ok(!(names.has(key) && key in excluded), `${key} is both allowlisted and excluded`);
  }
  for (const key of Object.keys(excluded))
    assert.ok(templateKeys.has(key), `excluded ${key} is not in .env.example`);
});

test("TE-21 the database and store passwords and the smoke tester are allowlisted, not excluded (#2832)", () => {
  const names = new Set(allowlist.map(([key]) => key));
  for (const key of [
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "POSTGRES_DB",
    "MINIO_ROOT_PASSWORD",
    "SMOKE_USER",
    "SMOKE_PASSWORD",
  ]) {
    assert.ok(names.has(key), `${key} is not in deploy-env-allowlist.txt`);
    assert.ok(!(key in excluded), `${key} is still excluded`);
  }
});

test("TE-19 keys that look like credentials are secrets, so the workflow masks them (#1013)", () => {
  for (const [key, kind] of allowlist) {
    if (/PASSWORD|SECRET|TOKEN|AUTHKEY|HASH/.test(key)) assert.equal(kind, "secret", key);
  }
});

test("TE-03 #2872 TS_AUTHKEY is allowlisted as a secret, never excluded: a new node registration after a lost state volume needs it on the host", () => {
  assert.deepEqual(
    allowlist.find(([key]) => key === "TS_AUTHKEY"),
    ["TS_AUTHKEY", "secret"],
  );
  assert.ok(!("TS_AUTHKEY" in excluded), "TS_AUTHKEY is still excluded");
});

test("TE-21 the workflow maps exactly the allowlisted secrets, never toJSON(secrets) (#1049, #2832)", () => {
  const start = workflow.indexOf("- id: env_file");
  assert.ok(
    start > -1,
    "the Deploy workflow has no step env_file (the TE-21 workflow is not in place)",
  );
  const end = workflow.indexOf("\n      - ", start);
  assert.ok(end > start, "the step env_file is not followed by another step");
  const step = workflow.slice(start, end);
  assert.doesNotMatch(workflow, /toJSON\(\s*secrets\s*\)/);
  const mapped = [
    ...step.matchAll(/^\s+SECRET_([A-Z][A-Z0-9_]*): \$\{\{ secrets\.([A-Z][A-Z0-9_]*) \}\}$/gm),
  ];
  for (const [, envName, secretName] of mapped) assert.equal(envName, secretName);
  const allowlisted = allowlist.filter(([, kind]) => kind === "secret").map(([key]) => key);
  assert.deepEqual(mapped.map(([, name]) => name).sort(), allowlisted.sort());
  // No other secret reaches this step.
  assert.equal([...step.matchAll(/secrets\./g)].length, allowlisted.length);
  // After it, only the host name is read again, once: the step that closes the SSH connection (#3355).
  const later = [...workflow.slice(end).matchAll(/secrets\.([A-Za-z0-9_]*)/g)].map(([, n]) => n);
  assert.deepEqual(later, ["DEPLOY_HOST"]);
});

test("TE-21 COMPOSE_FILE is not sent from the GitHub environment: not allowlisted, no env key of the workflow sets it (#2832)", () => {
  assert.ok(
    !allowlist.some(([key]) => key === "COMPOSE_FILE"),
    "COMPOSE_FILE is in deploy-env-allowlist.txt; the workflow sets it per environment",
  );
  assert.doesNotMatch(workflow, /^\s+COMPOSE_FILE:/m);
  assert.doesNotMatch(workflow, /(vars|secrets)\.COMPOSE_FILE/);
});
