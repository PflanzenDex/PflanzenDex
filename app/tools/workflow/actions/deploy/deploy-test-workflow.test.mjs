// TE-23 (#3219, ADR 0022, FR-QG-14): the shape of the automatic test deploy. The tests read the two workflow files as text
// (no YAML parser: the app declares none) and check the rules that the owner decided and that must hold in the workflow
// itself.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const here = dirname(fileURLToPath(import.meta.url));
const workflows = join(resolve(here, "../../../../.."), ".github/workflows");
const caller = readFileSync(join(workflows, "deploy-test.yml"), "utf8");
const deploy = readFileSync(join(workflows, "deploy.yml"), "utf8");

// The lines that are not comments: a rule must hold in the code, not in a sentence about it.
const code = (text) =>
  text
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

// The lines of a job or step from its key line to the next key line of the same or a lower indent.
function block(text, key) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.trim() === key);
  assert.ok(start >= 0, `${key} is not in the workflow`);
  const indent = lines[start].length - lines[start].trimStart().length;
  const out = [lines[start]];
  for (const line of lines.slice(start + 1)) {
    const own = line.length - line.trimStart().length;
    if (line.trim() !== "" && own <= indent) break;
    out.push(line);
  }
  return out.join("\n");
}

// The body of every `run:` key (the same line, or the lines indented under it).
function runBodies(text) {
  const lines = text.split("\n");
  const bodies = [];
  lines.forEach((line, i) => {
    const match = /^(\s*(?:- )?)run:(.*)$/.exec(line);
    if (!match) return;
    const keyIndent = match[1].length;
    const body = [match[2]];
    for (const next of lines.slice(i + 1)) {
      const own = next.length - next.trimStart().length;
      if (next.trim() !== "" && own <= keyIndent) break;
      body.push(next);
    }
    bodies.push(body.join("\n"));
  });
  return bodies;
}

test("TE-23 (#3219) AC 8: the automatic path names no prod: the call passes test, dev and deploy as literals", () => {
  const call = block(code(caller), "deploy:");
  assert.ok(!/prod/i.test(code(caller)), "deploy-test.yml names prod outside its comments");
  assert.match(call, /uses: \.\/\.github\/workflows\/deploy\.yml/);
  assert.match(call, /environment: test\s*$/m);
  assert.match(call, /ref: dev\s*$/m);
  assert.match(call, /task: deploy\s*$/m);
  assert.doesNotMatch(
    call,
    /\$\{\{[^}]*inputs/,
    "the call takes no value from inputs or the event",
  );
});

test("TE-23 (#3219) AC 8: deploy.yml refuses an automatic run for prod, another ref and another task", () => {
  const target = block(code(deploy), "target:");
  assert.match(target, /EVENT_NAME: \$\{\{ github\.event_name \}\}/);
  assert.match(target, /if \[ "\$EVENT_NAME" = push \]; then/);
  assert.match(target, /\[ "\$TARGET_ENV" = test \] \|\| fail/);
  assert.match(target, /\[ "\$ref" = dev \] \|\| fail/);
  assert.match(target, /\[ "\$\{TASK:-deploy\}" = deploy \] \|\| fail/);
});

test("TE-23 (#3219) AC 8: the caller starts on a push to dev only, never by hand or from a pull request", () => {
  const on = block(code(caller), "on:");
  assert.match(on, /push:\s*\n\s*branches: \[dev\]/);
  assert.doesNotMatch(on, /workflow_dispatch|pull_request/);
});

test("TE-23 (#3219) AC 8: no untrusted text reaches a run block of the caller (no ${{ }} inside run:)", () => {
  const bodies = runBodies(code(caller));
  assert.ok(bodies.length >= 1, "the caller has a run block to check");
  for (const body of bodies) assert.doesNotMatch(body, /\$\{\{/);
});

test("TE-23 (#3219) AC 8: the caller's concurrency group is not the one deploy.yml uses inside (no deadlock)", () => {
  const callerDeploy = block(code(caller), "deploy:");
  assert.match(callerDeploy, /group: deploy-test-auto/);
  assert.match(callerDeploy, /cancel-in-progress: false/);
  assert.doesNotMatch(callerDeploy, /deploy-\$\{\{ inputs\.environment \}\}/);
});

test("TE-23 (#3219) AC 8: decide runs outside every concurrency group and grants no write", () => {
  const decide = block(code(caller), "decide:");
  assert.doesNotMatch(decide, /concurrency:/);
  assert.doesNotMatch(decide, /: write/);
});

test("TE-23 (#3219): deploy.yml accepts workflow_call with environment, ref and task next to workflow_dispatch", () => {
  const on = block(code(deploy), "on:");
  assert.match(on, /workflow_dispatch:/);
  assert.match(on, /workflow_call:/);
  const called = on.slice(on.indexOf("workflow_call:"));
  for (const input of ["environment:", "ref:", "task:"])
    assert.ok(called.includes(`\n      ${input}\n`), `workflow_call has the input ${input}`);
});

test("TE-23 (#3219) AC 4: the migration backup is test only, runs after the preflight and before the reset and up, and a failed backup never starts the rollback", () => {
  const text = code(deploy);
  const backup = block(text, "- id: backup");
  assert.match(
    backup,
    /if: \$\{\{ inputs\.environment == 'test' && steps\.order\.outputs\.migrate == 'yes'/,
  );
  assert.match(backup, /scripts\/migration-backup\.sh/);
  assert.ok(
    text.indexOf("- id: preflight") < text.indexOf("- id: backup"),
    "the backup follows the preflight",
  );
  assert.ok(
    text.indexOf("- id: backup") < text.indexOf("- id: reset"),
    "the backup runs before the reset",
  );
  assert.ok(
    text.indexOf("- id: backup") < text.indexOf("- id: up"),
    "the backup runs before the migration in up",
  );
  const rollback = block(text, "- id: rollback");
  assert.match(rollback, /steps\.backup\.outcome != 'failure'/);
  assert.match(text, /the backup failed before any change to the app: the app is unchanged/);
});

test("TE-23 (#3219) AC 6 and 7: the order check runs before any host change, and the record is written after a green smoke test only", () => {
  const text = code(deploy);
  const order = text.indexOf("- id: order");
  assert.ok(order > 0, "the order step exists");
  assert.ok(order < text.indexOf("- id: preflight"), "the order check runs before preflight");
  assert.ok(order < text.indexOf("- id: pull"), "the order check runs before pull");
  const record = block(text, "- id: record_write");
  assert.match(
    record,
    /if: \$\{\{ steps\.smoke\.outcome == 'success' && steps\.order\.outputs\.skip != 'yes' \}\}/,
  );
  assert.match(record, /scripts\/deploy-record\.sh write "\$SHA"/);
  assert.ok(
    text.indexOf("- id: record_write") > text.indexOf("- id: smoke"),
    "the record follows the smoke test",
  );
});

test("TE-23 (#3219) AC 5: the comment job runs for a green test deploy of dev only and holds no host", () => {
  const text = code(deploy);
  const comment = block(text, "comment:");
  assert.match(comment, /needs\.deploy\.outputs\.deployed == 'yes'/);
  assert.match(comment, /inputs\.environment == 'test'/);
  assert.match(comment, /needs\.target\.outputs\.ref == 'dev'/);
  assert.match(comment, /issues: write/);
  assert.doesNotMatch(comment, /DEPLOY_HOST|tailscale|DOCKER_HOST/);
  assert.match(comment, /node app\/tools\/workflow\/actions\/deploy-test\/comment\.mjs/);
});

test("TE-23 (#3219) AC 6: a skipped (older) automatic run changes nothing on the host and says so in the run summary", () => {
  const text = code(deploy);
  const phases = [
    "preflight",
    "reset",
    "pull",
    "backup",
    "up",
    "wait",
    "jobs",
    "smoke",
    "prune",
    "record_write",
  ];
  for (const id of phases) {
    assert.match(
      block(text, `- id: ${id}`),
      /steps\.order\.outputs\.skip != 'yes'/,
      `phase ${id} honours the order check`,
    );
  }
  const rollback = block(text, "- id: rollback");
  assert.match(
    rollback,
    /steps\.preflight\.outcome == 'success'/,
    "no rollback after a skipped preflight",
  );
  assert.match(
    text,
    /this commit is older than the deployed one \(automatic run; nothing changed on the host\)/,
  );
});

test("TE-23 (#3219): the run summary lists the record, order and backup steps, so a failed one never reads as ok (P-10)", () => {
  const text = code(deploy);
  for (const [name, id] of [
    ["record-read", "record_read"],
    ["order", "order"],
    ["backup", "backup"],
    ["record", "record_write"],
  ])
    assert.ok(
      text.includes(`            ${name}=\${{ steps.${id}.outcome }}\n`),
      `${name} is in RESULTS`,
    );
});

test("TE-23 (#3219): the automatic run grants no write beyond packages and issues", () => {
  const grants = [...code(caller).matchAll(/^\s+([a-z-]+): (read|write)\b/gm)].map(
    (m) => `${m[1]}:${m[2]}`,
  );
  assert.ok(grants.length > 0);
  for (const grant of grants)
    assert.doesNotMatch(grant, /^(contents|actions|checks|deployments|statuses):write$/);
  assert.ok(grants.includes("packages:write"));
  assert.ok(grants.includes("issues:write"));
});
