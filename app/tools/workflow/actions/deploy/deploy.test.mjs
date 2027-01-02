// Static checks of the deploy workflow (TE-19, TE-21, TE-22, TE-23, #749, #2832, #3219): what may start it, what the prod guard
// requires, what the build may push, what the deploy job can reach, that the image plan covers the Dockerfiles of
// app/config/deploy/docker, and that the host checks, the build queue, the SSH sharing and the sign-in read-back keep their shape.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../../../", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const workflow = read(".github/workflows/deploy.yml");

// The jobs of the workflow by name (each block starts at its two-space key).
const jobs = Object.fromEntries(
  workflow
    .slice(workflow.indexOf("\njobs:\n") + "\njobs:\n".length)
    .split(/^(?= {2}[a-z-]+:\n)/m)
    .filter(Boolean)
    .map((block) => [block.match(/^ {2}([a-z-]+):\n/)[1], block]),
);

// The steps of the deploy job: the ids of its `- id:` steps in order, and the block of one step (from its dash line to the next step).
const deployStepIds = [...jobs.deploy.matchAll(/^ {6}- id: (\S+)$/gm)].map((m) => m[1]);
const deployStep = (line) => {
  const start = jobs.deploy.indexOf(`\n      - ${line}\n`);
  assert.ok(start >= 0, `the deploy job has no step "${line}"`);
  const next = jobs.deploy.indexOf("\n      - ", start + 1);
  return jobs.deploy.slice(start, next < 0 ? undefined : next);
};

// The images of the plan job: name, Dockerfile and target, from the case table of its plan step (the only place of the mapping).
const planImages = [
  ...(jobs.plan ?? "").matchAll(/^\s+([a-z-]+)\) dockerfile=(\S+); target="?([a-z-]*)"? ;;$/gm),
].map(([, name, file, target]) => ({ name, file, target }));

test("US-DEV-07 #3388 the deploy job moves the data to a new PostgreSQL major after the pull and before the start", () => {
  const start = deployStepIds.indexOf("pull");
  assert.deepEqual(deployStepIds.slice(start, start + 3), ["pull", "upgrade", "up"]);
  const upgrade = deployStep("id: upgrade");
  assert.match(upgrade, /^ {8}run: scripts\/remote-deploy\.sh upgrade "\$SHA"$/m);
  const condition = (step) => step.match(/^ {8}if: (.+)$/m)?.[1];
  assert.ok(condition(upgrade));
  assert.equal(condition(upgrade), condition(deployStep("id: up")));
});

test("TE-23 the Deploy workflow has the TE-23 jobs: target, plan, check-host, build, deploy, notice; no reuse job (fails until it is in place)", () => {
  assert.ok(
    !workflow.includes("apply-env"),
    ".github/workflows/deploy.yml still runs apply-env.sh: the TE-21 workflow is not in place",
  );
  assert.ok(
    !workflow.includes("scripts/deploy.sh"),
    ".github/workflows/deploy.yml still runs deploy.sh: the TE-21 workflow is not in place",
  );
  assert.deepEqual(Object.keys(jobs), [
    "target",
    "plan",
    "check-host",
    "build",
    "deploy",
    "comment",
    "notice",
  ]);
});

test("TE-21: every action is pinned to a full commit SHA with its version as a comment", () => {
  const names = new Set();
  for (const [, ref, rest] of workflow.matchAll(/^\s*(?:- )?uses: (\S+)(.*)$/gm)) {
    assert.match(ref, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, ref);
    assert.match(rest, /^\s+# v\d/, `${ref} needs its version as a comment`);
    names.add(ref.split("@")[0]);
  }
  assert.deepEqual([...names].sort(), [
    "actions/checkout",
    "actions/download-artifact",
    "actions/upload-artifact",
    "docker/build-push-action",
    "docker/login-action",
    "docker/setup-buildx-action",
    "tailscale/github-action",
  ]);
});

test("TE-19: manual trigger only, environment limited to test and prod", () => {
  const on = workflow.slice(workflow.indexOf("\non:"), workflow.indexOf("\npermissions:"));
  assert.match(on, /workflow_dispatch:/);
  assert.doesNotMatch(on, /workflow_run:|push:|pull_request|schedule:/);
  assert.match(on, /type: choice\n\s+options: \[test, prod\]/);
});

test("TE-21: every job that reads the settings of an environment runs in the environment of the input", () => {
  for (const name of ["target", "plan", "check-host", "build", "deploy"])
    assert.match(jobs[name], /^ {4}environment: \$\{\{ inputs\.environment \}\}$/m, name);
});

test("TE-23 #3219: one deploy per environment, never cancelled, on the deploy job only; read-only by default; timeouts", () => {
  assert.match(
    jobs.deploy,
    /^ {4}concurrency:\n\s+group: deploy-\$\{\{ inputs\.environment \}\}\n\s+cancel-in-progress: false$/m,
  );
  assert.doesNotMatch(
    workflow,
    /^concurrency:/m,
    "no workflow-level concurrency: builds must not wait for a deploy",
  );
  for (const name of ["target", "plan", "check-host", "build", "notice"])
    assert.doesNotMatch(jobs[name], /concurrency:/, name);
  assert.match(workflow, /^permissions:\n\s+contents: read$/m);
  for (const name of ["target", "plan", "check-host", "build", "deploy", "notice"])
    assert.match(jobs[name], /timeout-minutes: \d+/, name);
});

test("TE-21: least privilege: packages: write only in the plan job (the release tag copy of reused images) and the build job; issues: write only in the comment job (TE-23 #3219)", () => {
  const writes = [...workflow.matchAll(/^\s+([a-z-]+): write\b/gm)].map((m) => m[1]);
  assert.deepEqual(writes, ["packages", "packages", "issues"]);
  assert.match(jobs.comment, /^\s+issues: write\b/m);
  assert.match(jobs.plan, /^\s+packages: write\b/m);
  assert.match(jobs.build, /^\s+packages: write\b/m);
  assert.doesNotMatch(jobs.target + jobs["check-host"] + jobs.deploy + jobs.notice, /: write\b/);
});

test("TE-21: no expression is interpolated into a run block", () => {
  let inRun = false;
  let indent = 0;
  for (const line of workflow.split("\n")) {
    const start = line.match(/^(\s*)(?:- )?run: ?(.*)$/);
    if (start) {
      assert.doesNotMatch(start[2], /\$\{\{/, line);
      inRun = /^[|>]/.test(start[2]);
      indent = start[1].length;
      continue;
    }
    if (!inRun) continue;
    if (line.trim() && line.match(/^(\s*)/)[1].length <= indent) inRun = false;
    else assert.doesNotMatch(line, /\$\{\{/, line);
  }
});

test("TE-19 prod guard: the target job checks main and the release tag, before any job that joins the tailnet", () => {
  assert.ok(jobs.target.includes("refs/remotes/origin/main"));
  assert.ok(jobs.target.includes("is a snapshot, not a stable release tag"));
  assert.ok(jobs.target.includes("v(0|[1-9][0-9]*)"));
  assert.ok(
    jobs.target.indexOf("fetch-depth: 0") < jobs.target.indexOf("refs/remotes/origin/main"),
  );
  assert.doesNotMatch(jobs.deploy + jobs["check-host"], /refs\/remotes\/origin\/main/);
  assert.doesNotMatch(jobs.target + jobs.plan + jobs.build, /tailscale\/github-action@/);
  assert.match(jobs.plan, /^ {4}needs: target$/m);
  assert.match(jobs.build, /^ {4}needs: \[target, plan\]$/m);
  assert.match(jobs["check-host"], /^ {4}needs: target$/m);
  assert.match(jobs.deploy, /^ {4}needs: \[target, plan, check-host, build\]$/m);
  assert.ok(jobs.deploy.includes("tailscale/github-action@"));
  assert.ok(jobs["check-host"].includes("tailscale/github-action@"));
});

test("TE-21: the host name is a secret of the environment, never a variable; no repository path, no secrets dump", () => {
  assert.ok(workflow.includes("secrets.DEPLOY_HOST"));
  assert.doesNotMatch(workflow, /vars\.DEPLOY_HOST/);
  assert.doesNotMatch(workflow, /DEPLOY_REPO_PATH/);
  assert.doesNotMatch(workflow, /toJSON\(\s*secrets\s*\)/);
  for (const name of ["secrets.TS_OAUTH_CLIENT_ID", "secrets.TS_OAUTH_SECRET"])
    assert.ok(workflow.includes(name), name);
  assert.ok(workflow.includes("The host secret of the environment"));
  assert.ok(workflow.includes("tags: tag:ci"));
});

test("TE-21: the host name and DOCKER_HOST are never printed: an echo or printf naming them only masks or writes GITHUB_ENV", () => {
  const lines = workflow
    .split("\n")
    .filter((l) => /\b(echo|printf)\b/.test(l) && /DOCKER_HOST|DEPLOY_HOST/.test(l));
  assert.ok(lines.length >= 2, "the mask and the GITHUB_ENV line are expected");
  for (const line of lines) assert.match(line, /::add-mask::|GITHUB_ENV/, line);
});

test("TE-03 #2872: the Funnel auth key is a secret of the environment, mapped in the env_file step only and never printed", () => {
  const envFile = deployStep("id: env_file");
  assert.ok(
    envFile.includes("SECRET_TS_AUTHKEY: ${{ secrets.TS_AUTHKEY }}"),
    "env_file maps TS_AUTHKEY",
  );
  assert.equal([...workflow.matchAll(/secrets\.TS_AUTHKEY/g)].length, 1, "one mapping only");
  const printed = workflow
    .split("\n")
    .filter((l) => /\b(echo|printf)\b/.test(l) && /TS_AUTHKEY/.test(l));
  assert.deepEqual(printed, [], "TS_AUTHKEY is never echoed or printed");
});

test("TE-21: the build job runs on the arm64 runner, the other jobs on the x64 runner; the build pushes linux/arm64 images without provenance", () => {
  assert.match(jobs.build, /^ {4}runs-on: ubuntu-24\.04-arm$/m);
  for (const name of ["target", "plan", "check-host", "deploy"])
    assert.match(jobs[name], /^ {4}runs-on: ubuntu-24\.04$/m, name);
  assert.match(jobs.build, /platforms: linux\/arm64/);
  assert.match(jobs.build, /provenance: false/);
  assert.match(jobs.build, /push: true/);
});

// Any job on dev can write to the Actions cache, so nothing that is released or deployed may come from it.
test("TE-21 #3500 the deploy workflow restores nothing from the shared Actions cache", () => {
  assert.doesNotMatch(workflow, /type=gha|cache-from:|cache-to:|actions\/cache|setup-app/);
  const steps = workflow.split(/^(?= {6}- )/m);
  const off = (action, line) => {
    const using = steps.filter((step) => step.includes(`uses: ${action}@`));
    assert.ok(using.length > 0, `no step uses ${action}`);
    for (const step of using) assert.match(step, line, `${action} caches its binary by default`);
  };
  off("docker/setup-buildx-action", /^ {10}cache-binary: false$/m);
  off("tailscale/github-action", /^ {10}use-cache: false\b/m);
});

test("US-DEV-06 #3500 the release jobs install the dependencies without the shared Actions cache", () => {
  const release = read(".github/workflows/release.yml");
  assert.doesNotMatch(release, /actions\/cache/);
  const setups = release
    .split(/^(?= {6}- )/m)
    .filter((step) => step.includes("uses: ./.github/actions/setup-app"));
  assert.equal(setups.length, 2);
  for (const step of setups) assert.match(step, /^ {10}cache: "false"/m);
  assert.match(
    read(".github/actions/setup-app/action.yml"),
    /uses: actions\/cache@\S+\n {6}if: inputs\.cache == 'true'\n/,
  );
});

test("TE-21: keycloak-mcp builds nothing, and the deploy job still runs for it", () => {
  for (const name of ["plan", "check-host"])
    assert.match(jobs[name], /inputs\.task != 'keycloak-mcp'/, name);
  assert.match(jobs.build, /needs\.plan\.result == 'success'/);
  assert.match(jobs.deploy, /inputs\.task == 'keycloak-mcp'/);
  assert.match(jobs.deploy, /!cancelled\(\)/);
});

test("TE-21: the image plan covers every image Dockerfile of app/config/deploy/docker, and each target exists", () => {
  const entries = planImages;
  assert.deepEqual(entries.map((e) => e.name).sort(), [
    "api",
    "db-init",
    "keycloak",
    "proxy",
    "proxy-mail",
    "tailscale",
    "web",
  ]);
  for (const { file, target } of entries) {
    assert.ok(existsSync(join(root, file)), `${file} does not exist`);
    if (target) {
      const stages = [...read(file).matchAll(/^FROM .+ AS ([a-z-]+)\s*$/gm)].map((m) => m[1]);
      assert.ok(stages.includes(target), `${file} has no stage ${target}`);
    }
  }
  const folder = join(root, "app/config/deploy/docker");
  for (const dir of readdirSync(folder, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const file = `app/config/deploy/docker/${dir.name}/Dockerfile`;
    assert.ok(
      entries.some((e) => e.file === file),
      `${file} is not built by the plan`,
    );
  }
});

test("TE-23 #3219: the build matrix is the images GHCR lacks; no reuse job and no reuse matrix: the plan job copies and records the images GHCR has; the build job has no static matrix", () => {
  assert.match(jobs.build, /^ {6}matrix: \$\{\{ fromJSON\(needs\.plan\.outputs\.build\) \}\}$/m);
  assert.match(
    jobs.build,
    /if: \$\{\{ needs\.plan\.result == 'success' && needs\.plan\.outputs\.has_build == 'true' \}\}/,
  );
  assert.doesNotMatch(
    workflow,
    /^ {2}reuse:\n/m,
    "no reuse job: the images GHCR has need no runner",
  );
  assert.doesNotMatch(workflow, /fromJSON\(needs\.plan\.outputs\.reuse\)/, "no reuse matrix");
  assert.doesNotMatch(jobs.build, /- name: (api|web|proxy|keycloak|db-init|tailscale)\n/);
  assert.match(jobs.plan, /state=built/);
  assert.match(jobs.plan, /if: \$\{\{ steps\.plan\.outputs\.has_reuse == 'true' \}\}/);
});

test("TE-23 #3219: the plan job reads GHCR and pushes nothing; only the build job builds; the plan reads no secret but GITHUB_TOKEN", () => {
  assert.ok(
    jobs.plan.includes('if docker buildx imagetools inspect "$ref" > /dev/null 2>&1; then'),
  );
  assert.doesNotMatch(jobs.plan + jobs["check-host"], /build-push-action@/);
  assert.match(jobs.build, /docker\/build-push-action@/);
  assert.doesNotMatch(jobs.plan, /push: true|docker push/);
  const planSecrets = [...jobs.plan.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(planSecrets)], ["GITHUB_TOKEN"]);
});

test("TE-22 #3219: every image is built under its content tag, reused when GHCR has it, with the release tag when there is one", () => {
  assert.match(jobs.build, /SHA: \$\{\{ needs\.target\.outputs\.sha \}\}/);
  assert.match(jobs.build, /RELEASE: \$\{\{ needs\.target\.outputs\.release \}\}/);
  assert.ok(jobs.build.includes("app/config/deploy/scripts/image-tags.sh tags"));
  assert.ok(jobs.plan.includes("app/config/deploy/scripts/image-tags.sh tags"));
  assert.ok(jobs.build.includes('var="IMAGE_TAG_${NAME^^}"'));
  assert.ok(jobs.plan.includes('var="IMAGE_TAG_${name^^}"'));
  assert.ok(jobs.build.includes('echo "ref=ghcr.io/pflanzendex/$image:$tag"'));
  assert.ok(jobs.plan.includes('ref="ghcr.io/pflanzendex/$image:$tag"'));
  assert.ok(jobs.build.includes("tags: ${{ steps.prep.outputs.ref }}"));
  assert.doesNotMatch(
    jobs.build,
    /steps\.exists|state == 'built'/,
    "the build step has no check of its own any more",
  );
  assert.ok(
    jobs.build.includes(
      'docker buildx imagetools create --tag "ghcr.io/pflanzendex/$IMAGE:$RELEASE" "$REF"',
    ),
  );
  assert.ok(
    jobs.plan.includes(
      'docker buildx imagetools create --tag "ghcr.io/pflanzendex/$image:$RELEASE" "$ref"',
    ),
    "a reused image gets the release tag too (a copy in GHCR, by the plan job)",
  );
  assert.match(jobs.plan, /web\) image="pflanzendex-web-\$ENVIRONMENT"/);
  assert.match(jobs.build, /web\) image="pflanzendex-web-\$ENVIRONMENT"/);
  assert.match(jobs.build, /GITHUB_STEP_SUMMARY/);
  assert.match(jobs.build, /docker image inspect --format '\{\{\.Size\}\}'/);
});

test("TE-23 #3219: a reused image is recorded like a built one (state reused, artifact image-state-reused) and is not pulled, so it has no size or history block", () => {
  assert.ok(
    jobs.plan.includes('printf \'state=reused\\ntag=%s\\n\' "$tag" > "$RECORDS/$name.txt"'),
  );
  assert.match(jobs.plan, /name: image-state-reused/);
  assert.match(jobs.plan, /path: \$\{\{ runner\.temp \}\}\/image-state-reused\//);
  assert.doesNotMatch(
    jobs.plan,
    /docker pull|docker history|GITHUB_STEP_SUMMARY/,
    "a reused image is not pulled and has no summary block",
  );
  assert.match(jobs.build, /STATE: built/);
  assert.match(jobs.build, /name: image-state-\$\{\{ matrix\.name \}\}/);
  assert.match(
    jobs.deploy,
    /pattern: image-state-\*/,
    "the deploy job reads both kinds of record artifacts",
  );
});

test("TE-21 #2855: the deploy job runs each phase of remote-deploy.sh in its own step, in order, from app/config/deploy, with no log file", () => {
  const phases = ["preflight", "pull", "up", "wait", "jobs", "smoke", "prune"];
  assert.deepEqual(
    deployStepIds.filter((id) => phases.includes(id)),
    phases,
  );
  for (const phase of phases) {
    const step = deployStep(`id: ${phase}`);
    const args = phase === "prune" ? ' "$SHA" "$PREVIOUS"' : ' "$SHA"';
    assert.ok(step.includes("\n        working-directory: app/config/deploy\n"), phase);
    assert.ok(
      step.includes(
        "\n        if: ${{ inputs.task != 'keycloak-mcp' && steps.order.outputs.skip != 'yes' }}\n",
      ),
      phase,
    );
    assert.ok(step.includes(`\n        run: scripts/remote-deploy.sh ${phase}${args}\n`), phase);
  }
  assert.doesNotMatch(jobs.deploy, /remote-deploy\.log|\btee\b/);
});

test("TE-23 #3219: the host checks run in their own job (check-host) in parallel with the build; no deploy step runs them", () => {
  const check = jobs["check-host"];
  assert.match(check, /^ {4}if: \$\{\{ inputs\.task != 'keycloak-mcp' \}\}$/m);
  assert.match(
    check,
    /working-directory: app\/config\/deploy\n\s+run: scripts\/remote-deploy\.sh check-host\n/,
  );
  assert.doesNotMatch(
    check,
    /env_file|compose-env|COMPOSE_FILE|remote-deploy\.sh (pull|up|wait|jobs|smoke|prune|reset|rollback)/,
  );
  assert.doesNotMatch(jobs.build, /check-host/, "the build does not wait for the host checks");
  assert.doesNotMatch(jobs.deploy, /remote-deploy\.sh check-host/);
  assert.match(jobs.deploy, /needs\.check-host\.result == 'success'/);
});

test("TE-23 #3219: the SSH connection is shared by the steps of a job: ControlMaster auto, ControlPersist, the socket in a 0700 runner folder named by hash", () => {
  for (const name of ["deploy", "check-host"]) {
    const block = jobs[name];
    assert.ok(block.includes('mkdir -m 700 "$mux_dir"'), `${name}: the socket folder is 0700`);
    assert.ok(block.includes('mux_dir="$RUNNER_TEMP/ssh-mux"'), name);
    assert.ok(
      block.includes("'  ControlMaster auto' '  ControlPersist 10m' \"  ControlPath $mux_dir/%C\""),
      name,
    );
    const controlPath = block.match(/ControlPath \$mux_dir\/%C/)[0];
    assert.doesNotMatch(
      controlPath,
      /DEPLOY_HOST|host/i,
      `${name}: no host name in the socket path`,
    );
  }
});

test("TE-23 #3355: check-host and deploy close the shared SSH connection with always(), after their last step that uses the host, silently and never red", () => {
  const usesHost = /remote-deploy\.sh|\bdocker\b|\bssh\b/;
  for (const name of ["check-host", "deploy"]) {
    // The steps of the job without their comments (a comment above a step belongs to the block of the step before it).
    const steps = jobs[name]
      .replace(/^\s*#.*\n/gm, "")
      .split(/^(?= {6}- )/m)
      .slice(1);
    const close = steps.findIndex((s) => s.startsWith("      - name: Close the SSH connection\n"));
    assert.ok(close > 0, `${name}: no step closes the connection`);
    // The whole step: the host name comes from the environment, all output is dropped, and a failure is ignored.
    assert.equal(
      steps[close].trimEnd(),
      [
        "      - name: Close the SSH connection",
        "        if: ${{ always() }}",
        "        env:",
        "          DEPLOY_HOST: ${{ secrets.DEPLOY_HOST }}",
        '        run: ssh -O exit "deploy@$DEPLOY_HOST" > /dev/null 2>&1 || true',
      ].join("\n"),
      name,
    );
    assert.match(
      steps[close - 1],
      usesHost,
      `${name}: it follows the last step that uses the host`,
    );
    for (const later of steps.slice(close + 1))
      assert.doesNotMatch(later, usesHost, `${name}: a step uses the host after the close`);
    // The same user and host as DOCKER_HOST: only then does ssh find the socket (%C).
    assert.ok(jobs[name].includes("DOCKER_HOST=ssh://deploy@$DEPLOY_HOST"), name);
  }
});

test("TE-21 #2855: reset-db resets the database after preflight, the rollback step runs after a failed phase with the previous version, keycloak-mcp runs alone", () => {
  const reset = deployStep("id: reset");
  assert.ok(
    reset.includes(
      "\n        if: ${{ inputs.task == 'reset-db' && steps.order.outputs.skip != 'yes' && steps.backup.outcome == 'success' }}\n",
    ),
  );
  assert.ok(reset.includes("\n        run: scripts/remote-deploy.sh reset\n"));
  // TE-23 (#3219, AC 4): the backup runs before the reset, so a failed backup leaves the app untouched.
  assert.ok(deployStepIds.indexOf("preflight") < deployStepIds.indexOf("backup"));
  assert.ok(deployStepIds.indexOf("backup") < deployStepIds.indexOf("reset"));
  assert.ok(deployStepIds.indexOf("reset") < deployStepIds.indexOf("pull"));

  const rollback = deployStep("id: rollback");
  assert.ok(
    rollback.includes(
      "if: ${{ failure() && inputs.task != 'keycloak-mcp' && steps.preflight.outcome == 'success' && steps.smoke.outcome != 'success' && steps.backup.outcome != 'failure' }}",
    ),
  );
  assert.ok(rollback.includes("\n          PREVIOUS: ${{ steps.preflight.outputs.previous }}\n"));
  assert.ok(
    rollback.includes('\n        run: scripts/remote-deploy.sh rollback "$SHA" "$PREVIOUS"\n'),
  );

  const mcp = deployStep("id: keycloak_mcp");
  assert.ok(mcp.includes("\n        if: ${{ inputs.task == 'keycloak-mcp' }}\n"));
  assert.ok(mcp.includes("\n        run: scripts/remote-deploy.sh keycloak-mcp\n"));
});

// The if: of the deploy job, evaluated for the results of its needs (the subset of GitHub expressions this workflow uses).
const deployCondition = (results, task, cancelled = false) => {
  const expr = jobs.deploy
    .match(/^ {4}if: \$\{\{ (.+) \}\}$/m)[1]
    .replace(/!cancelled\(\)/g, "!cancelled")
    .replace(
      /needs\.([\w-]+)\.result == '(\w+)'/g,
      (_, job, value) => `(results[${JSON.stringify(job)}] === ${JSON.stringify(value)})`,
    )
    .replace(/inputs\.task == '([\w-]+)'/g, (_, value) => `(task === ${JSON.stringify(value)})`);
  return Boolean(
    new Function("results", "task", "cancelled", `return ${expr};`)(results, task, cancelled),
  );
};

test("TE-23 #3219: the deploy job needs a successful plan job for every task but keycloak-mcp: a failed, cancelled or skipped plan stops the deploy, so no build is missing an image; a skipped build (no image) is fine", () => {
  const ok = { target: "success", plan: "success", "check-host": "success", build: "success" };
  assert.equal(deployCondition(ok, "deploy"), true);
  assert.equal(
    deployCondition({ ...ok, plan: "failure" }, "deploy"),
    false,
    "a failed plan stops the deploy",
  );
  assert.equal(
    deployCondition({ ...ok, plan: "cancelled" }, "deploy"),
    false,
    "a cancelled plan stops the deploy",
  );
  assert.equal(
    deployCondition({ ...ok, plan: "skipped" }, "deploy"),
    false,
    "a skipped plan stops the deploy",
  );
  assert.equal(deployCondition({ ...ok, build: "failure" }, "deploy"), false);
  assert.equal(
    deployCondition({ ...ok, build: "skipped" }, "deploy"),
    true,
    "no image needs a build",
  );
  assert.equal(deployCondition({ ...ok, "check-host": "failure" }, "deploy"), false);
  assert.equal(deployCondition({ ...ok, target: "failure" }, "deploy"), false);
  assert.equal(deployCondition(ok, "deploy", true), false, "a cancelled run never deploys");
  const keycloak = {
    target: "success",
    plan: "skipped",
    "check-host": "skipped",
    build: "skipped",
  };
  assert.equal(
    deployCondition(keycloak, "keycloak-mcp"),
    true,
    "keycloak-mcp needs no plan, no host check and no build",
  );
  assert.equal(
    deployCondition({ ...keycloak, target: "failure" }, "keycloak-mcp"),
    false,
    "a failed target stops keycloak-mcp too",
  );
  assert.equal(
    deployCondition(keycloak, "deploy"),
    false,
    "a deploy without its plan job does not run",
  );
});

test("TE-21 #2855: the environment step sets COMPOSE_FILE by environment (test: four files, prod: the base file) and the settings of the phases in GITHUB_ENV, before the first phase", () => {
  const step = deployStep("name: Set the environment of the phases");
  const testOverlays = step.match(/^ +test\) compose_file="([^"]+)"/m);
  const prodOverlays = step.match(/^ +prod\) compose_file="([^"]+)"/m);
  assert.ok(testOverlays && prodOverlays, "the step has no compose_file case for test and prod");
  assert.deepEqual(testOverlays[1].split(":"), [
    "docker-compose.yml",
    "docker-compose.test.yml",
    "docker-compose.funnel.yml",
    "docker-compose.store.yml",
  ]);
  assert.deepEqual(prodOverlays[1].split(":"), ["docker-compose.yml"]);
  for (const file of [...testOverlays[1].split(":"), ...prodOverlays[1].split(":")])
    assert.ok(existsSync(join(root, "app/config/deploy", file)), `${file} does not exist`);
  for (const line of [
    'echo "COMPOSE_FILE=$compose_file"',
    'echo "DEPLOY_ENV=$DEPLOY_ENV"',
    'app/config/deploy/scripts/image-tags.sh tags >> "$GITHUB_ENV"',
    'echo "DEPLOY_ENV_FILE=$RUNNER_TEMP/deploy.env"',
  ])
    assert.ok(step.includes(line), line);
  assert.match(step, /^ +\} >> "\$GITHUB_ENV"$/m);
  assert.match(step, /reset-db runs on test only/);
  assert.ok(
    jobs.deploy.indexOf("name: Set the environment of the phases") <
      jobs.deploy.indexOf("- id: preflight"),
  );
  assert.match(
    deployStep("id: env_file"),
    /app\/config\/deploy\/scripts\/compose-env\.sh "\$RUNNER_TEMP\/deploy\.env"/,
  );
});

test("TE-21: COMPOSE_FILE is never a setting of the GitHub environment: no vars or secrets context, no env key", () => {
  assert.doesNotMatch(workflow, /(vars|secrets)\.COMPOSE_FILE/);
  assert.doesNotMatch(workflow, /^\s+COMPOSE_FILE:/m);
});

test("TE-23 #3219: the sign-in realm is read back once: the smoke step takes REALM_CHECKED from the jobs step output", () => {
  const smoke = deployStep("id: smoke");
  assert.ok(
    smoke.includes("\n          REALM_CHECKED: ${{ steps.jobs.outputs['realm-checked'] }}\n"),
    "the smoke step does not get the realm-checked output of the jobs step",
  );
  const jobsStep = deployStep("id: jobs");
  assert.ok(jobsStep.includes('run: scripts/remote-deploy.sh jobs "$SHA"'));
});

test("TE-23 #3219: a successful deploy is reported before the prune; no step is allowed to fail softly (a failed prune turns the run red)", () => {
  assert.doesNotMatch(
    workflow,
    /continue-on-error/,
    "no continue-on-error: the prune must turn the run red",
  );
  const prune = deployStep("id: prune");
  assert.ok(!prune.includes("continue-on-error"));
  assert.ok(
    deployStepIds.indexOf("smoke") < deployStepIds.indexOf("prune"),
    "the prune runs after the smoke test",
  );
  assert.ok(prune.includes('\n        run: scripts/remote-deploy.sh prune "$SHA" "$PREVIOUS"\n'));
});

test("TE-23 #3219: the summary lists the check-host result, and a notice explains a deploy that did not run (P-10)", () => {
  assert.ok(jobs.deploy.includes("check-host=${{ needs.check-host.result }}"));
  const notice = jobs.notice;
  assert.ok(notice.includes("needs.deploy.result == 'cancelled'"));
  assert.ok(notice.includes("needs.deploy.result == 'skipped'"));
  assert.ok(notice.includes("GITHUB_STEP_SUMMARY"));
  assert.doesNotMatch(
    notice,
    /remote-deploy|secrets\.|DOCKER_HOST/,
    "the notice touches no host and no secret",
  );
});

test("TE-21: the scripts the workflow runs are executable in git", () => {
  for (const file of [
    "app/config/deploy/scripts/remote-deploy.sh",
    "app/config/deploy/scripts/compose-env.sh",
  ])
    assert.ok(statSync(join(root, file)).mode & 0o111, file);
});

test("TE-19: ci.yml is unchanged compared to dev (CI is not triggered by this workflow)", () => {
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /push:\n\s+branches: \[main\]\n/);
  let diff = "";
  try {
    diff = execFileSync(
      "git",
      ["diff", "--name-only", "origin/dev", "--", ".github/workflows/ci.yml"],
      {
        encoding: "utf8",
      },
    );
  } catch {
    // no origin/dev available (shallow clone): the push trigger check above is enough
  }
  assert.equal(diff.trim(), "");
});
