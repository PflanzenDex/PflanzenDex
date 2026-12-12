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
  POSTGRES_USER:
    "fixed when the database cluster is created; changing it later locks the stack out",
  POSTGRES_PASSWORD:
    "stored in the cluster at creation; the value must match it, changing one side breaks the stack",
  POSTGRES_DB: "fixed when the database cluster is created",
  TS_AUTHKEY: "one-time key for the first start of the Funnel nodes, deleted afterwards (runbook)",
  BACKUP_DIR: "where the dumps (password hashes, realm keys) are written is a host decision",
  BACKUP_REMOTE:
    "the rsync target of the dumps; from GitHub, a writer of the environment could send them elsewhere",
  // US-WAC-06: the test host's object store (docker-compose.store.yml) takes its password from the host, set by hand.
  // An allowlisted secret needs its mapping in the Deploy workflow (a gate file) and would fail the step without it.
  MINIO_ROOT_PASSWORD:
    "root password of the test host's object store, set by hand (docker-compose.store.yml)",
  // TE-21: the images of one deploy. The workflow sets them from the run (the commit SHA, the environment name), never from
  // the settings of the GitHub environment.
  IMAGE_TAG:
    "the full commit SHA of the deploy, set by the Deploy workflow from the run, not a setting of the environment",
  DEPLOY_ENV: "the name of the environment (test or prod), set by the Deploy workflow from the run",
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

test("TE-19 keys that look like credentials are secrets, so the workflow masks them (#1013)", () => {
  for (const [key, kind] of allowlist) {
    if (/PASSWORD|SECRET|TOKEN|AUTHKEY|HASH/.test(key)) assert.equal(kind, "secret", key);
  }
});

test("TE-19 the workflow maps exactly the allowlisted secrets, never toJSON(secrets) (#1049)", () => {
  const step = workflow.slice(
    workflow.indexOf("- id: apply_env"),
    workflow.indexOf("- id: deploy"),
  );
  assert.doesNotMatch(workflow, /toJSON\(\s*secrets\s*\)/);
  const mapped = [
    ...step.matchAll(/^\s+SECRET_([A-Z][A-Z0-9_]*): \$\{\{ secrets\.([A-Z][A-Z0-9_]*) \}\}$/gm),
  ];
  for (const [, envName, secretName] of mapped) assert.equal(envName, secretName);
  const allowlisted = allowlist.filter(([, kind]) => kind === "secret").map(([key]) => key);
  assert.deepEqual(mapped.map(([, name]) => name).sort(), allowlisted.sort());
  // No other secret reaches this step.
  assert.equal([...step.matchAll(/secrets\./g)].length, allowlisted.length);
});
