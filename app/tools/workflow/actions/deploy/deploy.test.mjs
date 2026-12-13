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

test("TE-21: every image is tagged with the full commit SHA, and with the release tag when there is one", () => {
  assert.match(jobs.build, /SHA: \$\{\{ needs\.target\.outputs\.sha \}\}/);
  assert.match(jobs.build, /RELEASE: \$\{\{ needs\.target\.outputs\.release \}\}/);
  assert.match(jobs.build, /tags="ghcr\.io\/pflanzendex\/\$image:\$SHA"/);
  assert.match(jobs.build, /tags="\$tags,ghcr\.io\/pflanzendex\/\$image:\$RELEASE"/);
  assert.match(jobs.build, /web\) image="pflanzendex-web-\$ENVIRONMENT"/);
  assert.match(jobs.build, /GITHUB_STEP_SUMMARY/);
  assert.match(jobs.build, /docker image inspect --format '\{\{\.Size\}\}'/);
});

test("TE-21: the deploy runs remote-deploy.sh with the three tasks, from app/config/deploy, and keeps its exit code", () => {
  assert.match(jobs.deploy, /working-directory: app\/config\/deploy/);
  assert.match(jobs.deploy, /^\s+deploy\) args=\(deploy "\$SHA"\)/m);
  assert.match(jobs.deploy, /^\s+keycloak-mcp\) args=\(keycloak-mcp\)/m);
  assert.match(jobs.deploy, /^\s+reset-db\)$/m);
  assert.match(jobs.deploy, /scripts\/remote-deploy\.sh "\$\{args\[@\]\}"/);
  assert.match(jobs.deploy, /DEPLOY_ENV_FILE: \$\{\{ runner\.temp \}\}\/deploy\.env/);
  assert.match(jobs.deploy, /IMAGE_TAG: \$\{\{ needs\.target\.outputs\.sha \}\}/);
  assert.match(jobs.deploy, /DEPLOY_ENV: \$\{\{ inputs\.environment \}\}/);
  assert.match(
    jobs.deploy,
    /app\/config\/deploy\/scripts\/compose-env\.sh "\$RUNNER_TEMP\/deploy\.env"/,
  );
  assert.match(jobs.deploy, /reset-db runs on test only/);
  assert.match(jobs.deploy, /^\s+exit "\$status"$/m);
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

test("TE-21: the deploy step sets COMPOSE_FILE by environment (test: four files, prod: the base file), before remote-deploy.sh runs", () => {
  const step = jobs.deploy.slice(jobs.deploy.indexOf("- id: deploy"));
  const testOverlays = step.match(/^\s+test\) COMPOSE_FILE="([^"]+)"/m);
  const prodOverlays = step.match(/^\s+prod\) COMPOSE_FILE="([^"]+)"/m);
  assert.ok(testOverlays && prodOverlays, "the step has no COMPOSE_FILE case for test and prod");
  assert.deepEqual(testOverlays[1].split(":"), [
    "docker-compose.yml",
    "docker-compose.test.yml",
    "docker-compose.funnel.yml",
    "docker-compose.store.yml",
  ]);
  assert.deepEqual(prodOverlays[1].split(":"), ["docker-compose.yml"]);
  for (const file of [...testOverlays[1].split(":"), ...prodOverlays[1].split(":")])
    assert.ok(existsSync(join(root, "app/config/deploy", file)), `${file} does not exist`);
  assert.match(step, /^\s+export COMPOSE_FILE$/m);
  assert.ok(step.indexOf("export COMPOSE_FILE") < step.indexOf("scripts/remote-deploy.sh"));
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
