// TE-23 (#3219, ADR 0022, FR-QG-14): the shape of the automatic test deploy. The tests read the two workflow files as text
// (no YAML parser: the app declares none) and check the rules that the owner decided and that must hold in the workflow
// itself.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
    /if: \$\{\{ inputs\.environment == 'test' && \(steps\.order\.outputs\.migrate == 'yes' \|\| inputs\.task == 'reset-db'\) && steps\.order\.outputs\.skip != 'yes' \}\}/,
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

// Runs the first checks of the step `target` (up to the host secret) as the workflow has them, with the given inputs.
function runTargetGuard(env) {
  const body = runBodies(code(deploy)).find((text) => text.includes("CONFIRM_RESET"));
  assert.ok(body, "the target step checks CONFIRM_RESET");
  const guard = body.replace(/^ *\|/, "").split('if [ -z "$DEPLOY_HOST" ]')[0];
  return spawnSync("bash", ["-c", `${guard}\necho passed`], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, ...env },
  });
}

test("TE-21 (#3489): reset-db runs only when the environment's name is typed; every other task ignores the field", () => {
  const target = block(code(deploy), "- id: target");
  assert.match(target, /CONFIRM_RESET: \$\{\{ inputs\.confirm_reset \}\}/);
  assert.match(target, /TASK: \$\{\{ inputs\.task \}\}/);

  for (const typed of [undefined, "", "prod", "Test", "test ", "yes", "reset-db"]) {
    const env = { TARGET_ENV: "test", TASK: "reset-db" };
    if (typed !== undefined) env.CONFIRM_RESET = typed;
    const refused = runTargetGuard(env);
    assert.equal(refused.status, 1, `"${typed}" is refused`);
    assert.match(refused.stdout, /::error::reset-db deletes all app data .*Nothing was changed\./);
  }
  const confirmed = { TARGET_ENV: "test", TASK: "reset-db", CONFIRM_RESET: "test" };
  assert.equal(runTargetGuard(confirmed).stdout, "passed\n");
  const prod = { TARGET_ENV: "prod", TASK: "reset-db", CONFIRM_RESET: "prod" };
  assert.equal(runTargetGuard(prod).status, 1, "prod stays refused when its name is typed");
  for (const task of ["deploy", "keycloak-mcp", ""])
    assert.equal(
      runTargetGuard({ TARGET_ENV: "test", TASK: task }).stdout,
      "passed\n",
      `task "${task}" needs no name`,
    );
});

test("TE-23 (#3489): a reset needs a backup that succeeded in the same run, with or without a migration", () => {
  // Evaluates a step condition of deploy.yml with the given context; `&&`, `||`, `==` and `!=` mean the same in both languages.
  const condition = (step) => {
    const expr = /if: \$\{\{ (.*) \}\}/.exec(block(code(deploy), `- id: ${step}`))[1];
    return (inputs, order, backup) =>
      Boolean(
        new Function("inputs", "steps", `return ${expr};`)(inputs, {
          order: { outputs: order },
          backup: { outcome: backup },
        }),
      );
  };
  const reset = { environment: "test", task: "reset-db" };
  const backs = condition("backup");
  const resets = condition("reset");
  for (const migrate of ["yes", "no"]) {
    assert.equal(backs(reset, { migrate, skip: "no" }), true, `backup with migrate=${migrate}`);
    for (const outcome of ["failure", "skipped", "cancelled", undefined])
      assert.equal(resets(reset, { migrate, skip: "no" }, outcome), false, `backup ${outcome}`);
    assert.equal(resets(reset, { migrate, skip: "no" }, "success"), true);
  }
  // A normal deploy is unchanged: a backup for a migration only, never a reset.
  const normal = { environment: "test", task: "deploy" };
  assert.equal(backs(normal, { migrate: "no", skip: "no" }), false);
  assert.equal(backs(normal, { migrate: "yes", skip: "no" }), true);
  assert.equal(resets(normal, { migrate: "yes", skip: "no" }, "success"), false);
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
  assert.match(comment, /run: make deploy-test-comment$/m);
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
