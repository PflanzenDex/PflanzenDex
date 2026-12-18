// Static checks of the deploy workflow (TE-19, TE-21, #749, #2832): what may start it, what the prod guard requires, what the
// build may push, what the deploy job can reach, and that the image matrix covers the Dockerfiles of app/config/deploy/docker.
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

test("TE-21 the Deploy workflow is the TE-21 one: no apply-env.sh, no deploy.sh (fails until it is in place)", () => {
  assert.ok(
    !workflow.includes("apply-env"),
    ".github/workflows/deploy.yml still runs apply-env.sh: the TE-21 workflow is not in place",
  );
  assert.ok(
    !workflow.includes("scripts/deploy.sh"),
    ".github/workflows/deploy.yml still runs deploy.sh: the TE-21 workflow is not in place",
  );
  assert.deepEqual(Object.keys(jobs), ["target", "build", "deploy"]);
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
  const on = workflow.slice(workflow.indexOf("\non:"), workflow.indexOf("\nconcurrency:"));
  assert.match(on, /workflow_dispatch:/);
  assert.doesNotMatch(on, /workflow_run:|push:|pull_request|schedule:/);
  assert.match(on, /type: choice\n\s+options: \[test, prod\]/);
});

test("TE-21: every job runs in the environment of the input, so it reads that environment's secrets and variables", () => {
  for (const name of ["target", "build", "deploy"])
    assert.match(jobs[name], /^ {4}environment: \$\{\{ inputs\.environment \}\}$/m, name);
});

test("TE-19: one deploy per environment, never cancelled, read-only by default, timeouts", () => {
  assert.match(
    workflow,
    /group: deploy-\$\{\{ inputs\.environment \}\}\n\s+cancel-in-progress: false/,
  );
  assert.match(workflow, /^permissions:\n\s+contents: read$/m);
  for (const name of ["target", "build", "deploy"])
    assert.match(jobs[name], /timeout-minutes: \d+/, name);
});

test("TE-21: least privilege: packages: write only in the build job, no other write scope", () => {
  const writes = [...workflow.matchAll(/^\s+([a-z-]+): write\b/gm)].map((m) => m[1]);
  assert.deepEqual(writes, ["packages"]);
  assert.match(jobs.build, /^\s+packages: write\b/m);
  assert.doesNotMatch(jobs.target + jobs.deploy, /write\b/);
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
  assert.doesNotMatch(jobs.deploy, /refs\/remotes\/origin\/main/);
  assert.doesNotMatch(jobs.target + jobs.build, /tailscale\/github-action@/);
  assert.match(jobs.build, /^ {4}needs: target$/m);
  assert.match(jobs.deploy, /^ {4}needs: \[target, build\]$/m);
  assert.ok(jobs.deploy.includes("tailscale/github-action@"));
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

test("TE-21: the build job runs on an arm64 runner and pushes linux/arm64 images without provenance", () => {
  assert.match(jobs.build, /^ {4}runs-on: ubuntu-24\.04-arm$/m);
  for (const name of ["target", "deploy"])
    assert.match(jobs[name], /^ {4}runs-on: ubuntu-24\.04$/m, name);
  assert.match(jobs.build, /platforms: linux\/arm64/);
  assert.match(jobs.build, /provenance: false/);
  assert.match(jobs.build, /push: true/);
  assert.match(jobs.build, /cache-from: type=gha,scope=/);
  assert.match(jobs.build, /cache-to: type=gha,mode=max,scope=/);
});

test("TE-21: keycloak-mcp builds nothing, and the deploy job still runs for it", () => {
  assert.match(jobs.build, /^ {4}if: \$\{\{ inputs\.task != 'keycloak-mcp' \}\}$/m);
  assert.match(jobs.deploy, /inputs\.task == 'keycloak-mcp'/);
  assert.match(jobs.deploy, /!cancelled\(\)/);
});

test("TE-21: the matrix covers every image Dockerfile of app/config/deploy/docker, and each target exists", () => {
  const entries = [
    ...jobs.build.matchAll(/- name: ([a-z-]+)\n\s+dockerfile: (\S+)\n\s+target: "?([a-z-]*)"?\n/g),
  ].map(([, name, file, target]) => ({ name, file, target }));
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
      `${file} is not built by the matrix`,
    );
  }
});

test("TE-22: every image is built under its content tag, reused when GHCR has it, with the release tag when there is one", () => {
  assert.match(jobs.build, /SHA: \$\{\{ needs\.target\.outputs\.sha \}\}/);
  assert.match(jobs.build, /RELEASE: \$\{\{ needs\.target\.outputs\.release \}\}/);
  assert.ok(jobs.build.includes("app/config/deploy/scripts/image-tags.sh tags"));
  assert.ok(jobs.build.includes('var="IMAGE_TAG_${NAME^^}"'));
  assert.ok(jobs.build.includes('echo "ref=ghcr.io/pflanzendex/$image:$tag"'));
  assert.ok(jobs.build.includes("tags: ${{ steps.prep.outputs.ref }}"));
  assert.ok(jobs.build.includes('if out="$(docker buildx imagetools inspect "$REF" 2>&1)"; then'));
  assert.ok(jobs.build.includes("if: ${{ steps.exists.outputs.state == 'built' }}"));
  assert.ok(
    jobs.build.includes(
      'docker buildx imagetools create --tag "ghcr.io/pflanzendex/$IMAGE:$RELEASE" "$REF"',
    ),
  );
  assert.match(jobs.build, /web\) image="pflanzendex-web-\$ENVIRONMENT"/);
  assert.match(jobs.build, /GITHUB_STEP_SUMMARY/);
  assert.match(jobs.build, /docker image inspect --format '\{\{\.Size\}\}'/);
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
    assert.ok(step.includes("\n        if: ${{ inputs.task != 'keycloak-mcp' }}\n"), phase);
    assert.ok(step.includes(`\n        run: scripts/remote-deploy.sh ${phase}${args}\n`), phase);
  }
  assert.doesNotMatch(jobs.deploy, /remote-deploy\.log|\btee\b/);
});

test("TE-21 #2855: reset-db resets the database after preflight, the rollback step runs after a failed phase with the previous version, keycloak-mcp runs alone", () => {
  const reset = deployStep("id: reset");
  assert.ok(reset.includes("\n        if: ${{ inputs.task == 'reset-db' }}\n"));
  assert.ok(reset.includes("\n        run: scripts/remote-deploy.sh reset\n"));
  assert.ok(deployStepIds.indexOf("preflight") < deployStepIds.indexOf("reset"));
  assert.ok(deployStepIds.indexOf("reset") < deployStepIds.indexOf("pull"));

  const rollback = deployStep("id: rollback");
  assert.ok(
    rollback.includes(
      "if: ${{ failure() && inputs.task != 'keycloak-mcp' && steps.preflight.outcome == 'success' && steps.smoke.outcome != 'success' }}",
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

test("TE-21: the deploy job needs a successful target job, so a failed ref or host check stops keycloak-mcp too", () => {
  assert.ok(
    jobs.deploy.includes(
      "if: ${{ !cancelled() && needs.target.result == 'success' && (needs.build.result == 'success' || inputs.task == 'keycloak-mcp') }}",
    ),
    "the deploy job's if: does not require a successful target job",
  );
  assert.match(jobs.deploy, /^ {4}needs: \[target, build\]$/m);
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
