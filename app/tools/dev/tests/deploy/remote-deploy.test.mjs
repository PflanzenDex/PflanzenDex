// Tests for deploy/scripts/remote-deploy.sh (TE-21, #2832; the phases as subcommands, #2855): the deploy of one environment from
// the CI runner against the host's Docker daemon. A fake docker on the PATH logs every call as "IMAGE_TAG=<tag> <args>" and
// answers from FAKE_* variables; the smoke test is a stub (REMOTE_SMOKE_CMD); a sleep stub makes the waits run at once. No
// Docker and no network: the script runs as it is, only its tools are replaced.
// Covered: the free-space check before any pull, the database volume check (US-DEV-07), the rollback to the running version,
// the prune after a deploy and after a rollback, the running version that counts (a full SHA of a GHCR api image only), the
// first deploy without one (interim images of the first host), the interim images retired after a green deploy, the
// keycloak-mcp and reset-db tasks, the settings file (DEPLOY_ENV_FILE), and (#2855) every phase subcommand alone, the rollback
// subcommand, the workflow's chain of steps (preflight, pull, up, wait, jobs, smoke, prune) and the log groups of GitHub Actions.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

const deployDir = new URL("../../../../config/deploy/", import.meta.url).pathname;
const script = join(deployDir, "scripts/remote-deploy.sh");
const bin = tempDir("remote-deploy-bin-");

// The fake docker: `compose ps -q api` and `inspect` answer the running image; `run` answers the free-space probe (df) and the
// database volume state; `image` and `images` serve the prune. Each failure list is a space-separated set of tags.
writeFileSync(
  join(bin, "docker"),
  `#!/usr/bin/env bash
echo "IMAGE_TAG=$IMAGE_TAG $*" >> "$FAKE_LOG"
listed() { case " $2 " in *" $1 "*) return 0 ;; esac; return 1; }
case "$1" in
  compose)
    shift
    case "$1" in
      ps)
        if [ "$2" = -q ]; then [ -n "$FAKE_RUNNING" ] && echo cid-api; exit 0; fi
        if listed "$IMAGE_TAG" "$FAKE_UNHEALTHY"; then printf 'api starting\\nkeycloak healthy\\n'; exit 0; fi
        printf 'api healthy\\nkeycloak healthy\\n'; exit 0 ;;
      config) printf 'postgres:%s.6-alpine3.24@sha256:abc\\n' "$FAKE_PG_MAJOR"; exit 0 ;;
      pull) listed "$IMAGE_TAG" "$FAKE_FAIL_PULL" && exit 1; exit 0 ;;
      up) listed "$IMAGE_TAG" "$FAKE_FAIL_UP" && { echo "up failed" >&2; exit 1; }; exit 0 ;;
      run)
        case "$*" in
          *"keycloak-realm node /realm/job.mjs check"*) listed "$IMAGE_TAG" "$FAKE_FAIL_CHECK" && exit 1 ;;
          *keycloak-realm*) listed "$IMAGE_TAG" "$FAKE_FAIL_REALM" && exit 1 ;;
          *) listed "$IMAGE_TAG" "$FAKE_FAIL_MCP" && exit 1 ;;
        esac
        exit 0 ;;
      exec) exit \${FAKE_EXEC_FAIL:-0} ;;
      *) exit 0 ;;
    esac ;;
  inspect) echo "$FAKE_RUNNING"; exit 0 ;;
  volume) [ -n "$FAKE_VOLUME" ]; exit $? ;;
  run)
    case "$*" in
      *"df -Pk"*)
        [ -n "$FAKE_FREE_KB" ] || exit 1
        printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\nfake 7000000 1000000 %s 17%% /docker-root\\n' "$FAKE_FREE_KB"
        exit 0 ;;
      *) printf '%s\\n' "$FAKE_VOLUME_STATE"; exit 0 ;;
    esac ;;
  image)
    case "$2" in
      inspect)
        for ref; do :; done
        case "$ref" in ghcr.io/pflanzendex/pflanzendex-api:*) echo "version-\${ref##*:}"; exit 0 ;; esac
        grep -qxF -- "$ref" "$FAKE_IMAGES_FILE" && exit 0
        exit 1 ;;
      rm) listed "$3" "$FAKE_IN_USE" && exit 1; exit 0 ;;
      *) exit 0 ;;
    esac ;;
  images) cat "$FAKE_IMAGES_FILE"; exit 0 ;;
esac
exit 0
`,
);
chmodSync(join(bin, "docker"), 0o755);
// The smoke stub: logs its arguments, fails for the expected versions listed in FAKE_FAIL_SMOKE.
writeFileSync(
  join(bin, "smoke"),
  `#!/usr/bin/env bash
echo "SMOKE $1 $2 DETAILS=$SMOKE_DETAILS_CMD" >> "$FAKE_LOG"
case " $FAKE_FAIL_SMOKE " in *" $2 "*) exit 1 ;; esac
exit 0
`,
);
chmodSync(join(bin, "smoke"), 0o755);
// The sleep stub: the waits of the phases (every 2 s) run at once, so a failing wait takes a fraction of a second.
writeFileSync(join(bin, "sleep"), "#!/usr/bin/env bash\nexit 0\n");
chmodSync(join(bin, "sleep"), 0o755);

const SHA_OLD = "a".repeat(40);
const SHA_NEW = "b".repeat(40);
const SHA_OLDER = "c".repeat(40);
const GHCR = "ghcr.io/pflanzendex/pflanzendex-";

// A folder for one run or for a chain of runs: the call log, the list `docker images` prints and the GITHUB_OUTPUT file.
function newRunDir(images = []) {
  const dir = tempDir("remote-deploy-run-");
  writeFileSync(join(dir, "calls"), "");
  writeFileSync(join(dir, "images"), images.map((ref) => `${ref}\n`).join(""));
  writeFileSync(join(dir, "output"), "");
  return dir;
}

// Runs remote-deploy.sh with the given arguments and environment; `images` is the list `docker images` prints. `dir` continues a
// chain of runs: the calls and the GITHUB_OUTPUT file are shared, as the steps of the Deploy workflow share them.
function run(args, { env = {}, images = [], dir = newRunDir(images) } = {}) {
  const log = join(dir, "calls");
  const output = join(dir, "output");
  const r = spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    cwd: deployDir,
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      COMPOSE_FILE: "docker-compose.yml:docker-compose.test.yml",
      DEPLOY_ENV: "test",
      APP_URL: "https://app.example.test",
      FAKE_LOG: log,
      FAKE_IMAGES_FILE: join(dir, "images"),
      FAKE_RUNNING: "",
      FAKE_VOLUME: "",
      FAKE_VOLUME_STATE: "empty",
      FAKE_PG_MAJOR: "18",
      FAKE_FREE_KB: "5000000",
      FAKE_FAIL_PULL: "",
      FAKE_FAIL_UP: "",
      FAKE_FAIL_MCP: "",
      FAKE_FAIL_REALM: "",
      FAKE_FAIL_CHECK: "",
      FAKE_FAIL_SMOKE: "",
      FAKE_UNHEALTHY: "",
      FAKE_EXEC_FAIL: "",
      FAKE_IN_USE: "",
      REMOTE_SMOKE_CMD: join(bin, "smoke"),
      MIN_FREE_MB: "",
      DEPLOY_ENV_FILE: "",
      GITHUB_ACTIONS: "",
      GITHUB_OUTPUT: output,
      ...env,
    },
  });
  return {
    ...r,
    calls: readFileSync(log, "utf8").trim().split("\n").filter(Boolean),
    githubOutput: readFileSync(output, "utf8"),
  };
}

// Position of the first call that contains the text, -1 when none does.
const at = (calls, text) => calls.findIndex((c) => c.includes(text));
const running = (tag) => `${GHCR}api:${tag}`;

test("TE-21 deploy checks the free space, then pulls, starts and smoke-tests the new tag, and prints its version", () => {
  const r = run(["deploy", SHA_NEW], { env: { FAKE_RUNNING: running(SHA_OLD) } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`Deploy ok: version-${SHA_NEW} (${SHA_NEW})`), r.stdout);
  const probe = at(r.calls, "df -Pk");
  const pull = at(r.calls, `IMAGE_TAG=${SHA_NEW} compose pull`);
  const up = at(r.calls, `IMAGE_TAG=${SHA_NEW} compose up -d --remove-orphans`);
  assert.ok(probe >= 0 && probe < pull && pull < up, r.calls.join("\n"));
  assert.ok(
    r.calls.includes(
      `SMOKE https://app.example.test version-${SHA_NEW} DETAILS=docker compose exec -T api wget -qO- http://127.0.0.1:3000/health/details`,
    ),
  );
});

test("TE-21 deploy on a first host has no running version: no rollback target, and a failure just fails", () => {
  const r = run(["deploy", SHA_NEW], { env: { FAKE_FAIL_UP: SHA_NEW } });
  assert.equal(r.status, 1);
  assert.match(
    r.stderr,
    /no previous GHCR version; the interim local images are not restored, see runbook/,
  );
  assert.equal(r.calls.filter((c) => c.includes("compose up")).length, 1);
});

test("TE-21 too little free space on the host stops the deploy before any pull (P-10)", () => {
  const r = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FREE_KB: "1000000" },
  });
  assert.equal(r.status, 1);
  assert.match(
    r.stderr,
    /MB free on the host .* 1536 MB needed before a pull; nothing was changed/,
  );
  assert.equal(at(r.calls, "compose pull"), -1);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-21 a free-space probe that cannot run stops the deploy before any pull (P-10)", () => {
  const r = run(["deploy", SHA_NEW], { env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FREE_KB: "" } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cannot read the free space/);
  assert.equal(at(r.calls, "compose pull"), -1);
});

test("TE-21 MIN_FREE_MB sets the limit: the same host passes with a lower one", () => {
  const env = { FAKE_RUNNING: running(SHA_OLD), FAKE_FREE_KB: "1000000", MIN_FREE_MB: "512" };
  const r = run(["deploy", SHA_NEW], { env });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /512 MB needed/);
});

test("TE-21 a failed start rolls back to the running version, names it and exits 1", () => {
  const r = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FAIL_UP: SHA_NEW },
  });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(`ROLLBACK ok: back to version-${SHA_OLD} (${SHA_OLD})`), r.stderr);
  assert.ok(
    at(r.calls, `IMAGE_TAG=${SHA_OLD} compose up`) > at(r.calls, `IMAGE_TAG=${SHA_NEW} compose up`),
  );
});

test("TE-21 a failed smoke test also rolls back, so the run turns red with the old version live", () => {
  const r = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FAIL_SMOKE: `version-${SHA_NEW}` },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ROLLBACK ok/);
  assert.ok(
    r.calls.includes(
      `SMOKE https://app.example.test version-${SHA_OLD} DETAILS=docker compose exec -T api wget -qO- http://127.0.0.1:3000/health/details`,
    ),
  );
});

test("TE-21 a failed rollback prints ROLLBACK FAILED, exits 1 and removes no image", () => {
  const r = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FAIL_UP: `${SHA_NEW} ${SHA_OLD}` },
    images: [running(SHA_OLD), running(SHA_NEW), running(SHA_OLDER)],
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ROLLBACK FAILED/);
  assert.equal(at(r.calls, "image rm"), -1);
});

test("TE-21 a deploy keeps the new and the previous tag and removes the other stack images, dangling ones too", () => {
  const images = [
    running(SHA_NEW),
    running(SHA_OLD),
    running(SHA_OLDER),
    `${GHCR}web-test:${SHA_OLDER}`,
    "postgres:18.7-alpine3.24",
    "ghcr.io/other/app:" + SHA_OLDER,
    "<none>:<none>",
  ];
  const r = run(["deploy", SHA_NEW], { env: { FAKE_RUNNING: running(SHA_OLD) }, images });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.calls.some((c) => c.endsWith(` image rm ${running(SHA_OLDER)}`)));
  assert.ok(r.calls.some((c) => c.endsWith(` image rm ${GHCR}web-test:${SHA_OLDER}`)));
  for (const kept of [
    running(SHA_NEW),
    running(SHA_OLD),
    "postgres:18.7-alpine3.24",
    "ghcr.io/other/app:" + SHA_OLDER,
  ]) {
    assert.ok(!r.calls.some((c) => c.endsWith(` image rm ${kept}`)), `removed ${kept}`);
  }
  assert.ok(r.calls.some((c) => c.endsWith(" image prune -f")));
  assert.equal(at(r.calls, "volume prune"), -1);
  assert.equal(at(r.calls, "image prune -a"), -1);
  assert.equal(at(r.calls, "system prune"), -1);
});

test("TE-21 an image in use is named and kept; the prune does not fail the deploy", () => {
  const r = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_IN_USE: running(SHA_OLDER) },
    images: [running(SHA_OLDER)],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stderr.includes(`kept image ${running(SHA_OLDER)}`), r.stderr);
});

test("TE-21 a rollback prunes down to the running version: the failed image goes", () => {
  const r = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FAIL_UP: SHA_NEW },
    images: [running(SHA_NEW), running(SHA_OLD)],
  });
  assert.equal(r.status, 1);
  assert.ok(r.calls.some((c) => c.endsWith(` image rm ${running(SHA_NEW)}`)));
  assert.ok(!r.calls.some((c) => c.endsWith(` image rm ${running(SHA_OLD)}`)));
});

test("TE-21 a running api of another image is named and gives no rollback target", () => {
  const r = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: "ghcr.io/other/app:" + SHA_OLD, FAKE_FAIL_UP: SHA_NEW },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /not ghcr\.io\/pflanzendex\/pflanzendex-api:<full commit SHA>/);
  assert.match(r.stderr, /no previous GHCR version to roll back to/);
  assert.match(r.stderr, /no previous GHCR version; the interim local images/);
});

test("TE-21 the database volume of PostgreSQL 16 is refused by the 18 image before any pull (US-DEV-07, P-10)", () => {
  const r = run(["deploy", SHA_NEW], {
    env: {
      FAKE_RUNNING: running(SHA_OLD),
      FAKE_VOLUME: "present",
      FAKE_VOLUME_STATE: "old 16",
      FAKE_PG_MAJOR: "18",
    },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /holds old 16 data, but this deploy starts postgres:18/);
  assert.equal(at(r.calls, "compose pull"), -1);
});

test("TE-21 the database volume passes when its layout and major fit the image", () => {
  for (const [state, major] of [
    ["new 18", "18"],
    ["old 16", "16"],
    ["empty", "18"],
  ]) {
    const r = run(["deploy", SHA_NEW], {
      env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: state, FAKE_PG_MAJOR: major },
    });
    assert.equal(r.status, 0, `${state} with ${major}: ${r.stderr}`);
  }
  const refused = run(["deploy", SHA_NEW], {
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "new 18", FAKE_PG_MAJOR: "16" },
  });
  assert.equal(refused.status, 1);
});

test("TE-21 keycloak-mcp runs the one-shot on the running version and nothing else", () => {
  const r = run(["keycloak-mcp"], { env: { FAKE_RUNNING: running(SHA_OLD) } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`keycloak-mcp ok on ${SHA_OLD}`), r.stdout);
  assert.ok(r.calls.includes(`IMAGE_TAG=${SHA_OLD} compose run --rm keycloak-mcp`));
  assert.equal(at(r.calls, "compose pull"), -1);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-21 keycloak-mcp without a running version fails and runs nothing", () => {
  const r = run(["keycloak-mcp"]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no version is running/);
  assert.equal(at(r.calls, "compose run"), -1);
});

test("TE-21 reset-db checks the free space, stops the api, drops and creates the database, then deploys", () => {
  const r = run(["reset-db", SHA_NEW], { env: { FAKE_RUNNING: running(SHA_OLD) } });
  assert.equal(r.status, 0, r.stderr);
  const probe = at(r.calls, "df -Pk");
  const stop = at(r.calls, "compose stop api");
  const drop = at(r.calls, "compose exec -T db");
  const pull = at(r.calls, `IMAGE_TAG=${SHA_NEW} compose pull`);
  assert.ok(probe >= 0 && probe < stop && stop < drop && drop < pull, r.calls.join("\n"));
});

test("TE-21 reset-db on a host without room changes nothing", () => {
  const r = run(["reset-db", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FREE_KB: "1000" },
  });
  assert.equal(r.status, 1);
  assert.equal(at(r.calls, "compose stop api"), -1);
  assert.equal(at(r.calls, "compose exec -T db"), -1);
});

test("TE-21 task parsing: an unknown task or a malformed version is a usage error (exit 2) and changes nothing", () => {
  const cases = [
    [],
    ["bogus"],
    ["deploy"],
    ["deploy", "abc"],
    ["deploy", SHA_NEW.toUpperCase()],
    ["deploy", SHA_NEW, "extra"],
    ["keycloak-mcp", "extra"],
    ["reset-db"],
  ];
  for (const args of cases) {
    const r = run(args, { env: { FAKE_RUNNING: running(SHA_OLD) } });
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.deepEqual(r.calls, [], JSON.stringify(args));
  }
});

test("TE-21 a missing COMPOSE_FILE or APP_URL stops the run before any docker call", () => {
  const noFiles = run(["deploy", SHA_NEW], { env: { COMPOSE_FILE: "" } });
  assert.equal(noFiles.status, 1);
  assert.match(noFiles.stderr, /COMPOSE_FILE is missing/);
  const noUrl = run(["deploy", SHA_NEW], { env: { APP_URL: "" } });
  assert.equal(noUrl.status, 1);
  assert.match(noUrl.stderr, /APP_URL is missing/);
  assert.deepEqual(noUrl.calls, []);
});

test("TE-21 the settings file of DEPLOY_ENV_FILE is sourced with set -a: its values reach the run", () => {
  const dir = tempDir("remote-deploy-env-");
  const file = join(dir, "deploy.env");
  writeFileSync(
    file,
    "COMPOSE_FILE=docker-compose.yml\nDEPLOY_ENV=test\nAPP_URL=https://app.example.test\nMAIL_UI_HASH='$2a$14$x y'\n",
  );
  const r = run(["deploy", SHA_NEW], {
    env: { COMPOSE_FILE: "", DEPLOY_ENV: "", APP_URL: "", DEPLOY_ENV_FILE: file },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Deploy ok/);
});

test("TE-21 the interim local image pflanzendex-api:latest is no version to roll back to: a failed first GHCR deploy fails red and rolls back to nothing", () => {
  const r = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: "pflanzendex-api:latest", FAKE_FAIL_UP: SHA_NEW },
  });
  assert.equal(r.status, 1);
  assert.match(
    r.stderr,
    /no previous GHCR version; the interim local images are not restored, see runbook/,
  );
  assert.equal(r.calls.filter((c) => c.includes("compose pull")).length, 1, r.calls.join("\n"));
  assert.equal(r.calls.filter((c) => c.includes("compose up")).length, 1, r.calls.join("\n"));
});

test("TE-21 only a full commit SHA of a GHCR api image is a version: every other running image gives no rollback target", () => {
  const others = [
    running("v1.2.3"),
    running("A".repeat(40)),
    running("a".repeat(39)),
    running("a".repeat(41)),
    `ghcr.io/pflanzendex/pflanzendex-web-test:${SHA_OLD}`,
    `registry.example.test/pflanzendex-api:${SHA_OLD}`,
  ];
  for (const image of others) {
    const r = run(["deploy", SHA_NEW], { env: { FAKE_RUNNING: image, FAKE_FAIL_UP: SHA_NEW } });
    assert.equal(r.status, 1, image);
    assert.match(r.stderr, /no previous GHCR version/, image);
    assert.equal(r.calls.filter((c) => c.includes("compose up")).length, 1, image);
  }
  // The control: a full SHA of a GHCR api image is rolled back to.
  const control = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FAIL_UP: SHA_NEW },
  });
  assert.match(control.stderr, /ROLLBACK ok/);
});

test("TE-21 nothing is pruned and no interim image is removed before the deploy is green (P-10)", () => {
  const images = ["pflanzendex-api:latest", "pflanzendex-migrate:latest", running(SHA_OLDER)];
  const failures = [
    { FAKE_FAIL_PULL: SHA_NEW },
    { FAKE_FAIL_UP: SHA_NEW },
    { FAKE_FAIL_MCP: SHA_NEW },
    { FAKE_FAIL_SMOKE: `version-${SHA_NEW}` },
  ];
  for (const env of failures) {
    const r = run(["deploy", SHA_NEW], { env, images });
    assert.equal(r.status, 1, JSON.stringify(env));
    assert.equal(at(r.calls, "image rm"), -1, `${JSON.stringify(env)}: ${r.calls.join("\n")}`);
    assert.equal(at(r.calls, "image prune"), -1, JSON.stringify(env));
  }
});

test("TE-21 after a green first deploy the interim images go by exact name, only those present, and never a look-alike", () => {
  const images = [
    "pflanzendex-api:latest",
    "pflanzendex-migrate:latest",
    "pflanzendex-object-store-bucket:latest",
    "registry.example.test/pflanzendex-api:latest",
    "pflanzendex-api:latest-old",
    running(SHA_NEW),
  ];
  const r = run(["deploy", SHA_NEW], { images });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /removed interim image pflanzendex-api:latest/);
  for (const gone of [
    "pflanzendex-api:latest",
    "pflanzendex-migrate:latest",
    "pflanzendex-object-store-bucket:latest",
  ]) {
    assert.ok(
      r.calls.some((c) => c.endsWith(` image rm ${gone}`)),
      `not removed: ${gone}`,
    );
  }
  // Absent names are not attempted; look-alikes stay.
  assert.ok(!r.calls.some((c) => c.endsWith(" image rm pflanzendex-proxy:latest")));
  assert.ok(!r.calls.some((c) => c.endsWith(" image rm pflanzendex-web:latest")));
  assert.ok(!r.calls.some((c) => c.includes("registry.example.test/pflanzendex-api")));
  assert.ok(!r.calls.some((c) => c.endsWith(" image rm pflanzendex-api:latest-old")));
  // The interim removal comes after the prune of the stack images, so a green deploy is the only trigger.
  assert.ok(
    at(r.calls, "image prune -f") < at(r.calls, "image rm pflanzendex-api:latest"),
    r.calls.join("\n"),
  );
});

// TE-21 #2855: the phases are subcommands. The Deploy workflow runs each one as a step; here each runs alone, then the chain of
// the steps (preflight, pull, up, wait, jobs, smoke, prune, and rollback after a failed step) runs in one shared folder.

test("TE-21 #2855 preflight alone prints the running version as previous, writes it to GITHUB_OUTPUT and changes nothing on the host", () => {
  const r = run(["preflight", SHA_NEW], { env: { FAKE_RUNNING: running(SHA_OLD) } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`previous=${SHA_OLD}`), r.stdout);
  assert.equal(r.githubOutput, `previous=${SHA_OLD}\n`);
  assert.ok(at(r.calls, "df -Pk") >= 0, r.calls.join("\n"));
  for (const change of ["compose pull", "compose up", "compose stop", "image rm"]) {
    assert.equal(at(r.calls, change), -1, change);
  }
});

test("TE-21 #2855 preflight on a first host writes an empty previous, because no version runs", () => {
  const r = run(["preflight", SHA_NEW]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.githubOutput, "previous=\n");
  assert.match(r.stdout, /^previous=$/m);
});

test("TE-21 #2855 preflight refusing the free space writes no previous and changes nothing", () => {
  const r = run(["preflight", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FREE_KB: "1000000" },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /nothing was changed/);
  assert.equal(r.githubOutput, "");
  assert.doesNotMatch(r.stdout, /previous=/);
  assert.equal(at(r.calls, "compose pull"), -1);
});

test("TE-21 #2855 preflight refusing the database volume of another major writes no previous and changes nothing (US-DEV-07)", () => {
  const r = run(["preflight", SHA_NEW], {
    env: {
      FAKE_RUNNING: running(SHA_OLD),
      FAKE_VOLUME: "present",
      FAKE_VOLUME_STATE: "old 16",
      FAKE_PG_MAJOR: "18",
    },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /holds old 16 data, but this deploy starts postgres:18/);
  assert.equal(r.githubOutput, "");
  assert.equal(at(r.calls, "compose pull"), -1);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-21 #2855 pull alone checks the database volume first, then pulls the tag and starts nothing", () => {
  const r = run(["pull", SHA_NEW], {
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "new 18", FAKE_PG_MAJOR: "18" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`remote-deploy: starting ${SHA_NEW}`), r.stdout);
  const check = at(r.calls, "run --rm -v pflanzendex_dbdata:/v:ro");
  const pull = at(r.calls, `IMAGE_TAG=${SHA_NEW} compose pull`);
  assert.ok(check >= 0 && check < pull, r.calls.join("\n"));
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-21 #2855 pull alone refusing the database volume pulls nothing", () => {
  const r = run(["pull", SHA_NEW], {
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "old 16", FAKE_PG_MAJOR: "18" },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /holds old 16 data/);
  assert.equal(at(r.calls, "compose pull"), -1);
});

test("TE-21 #2855 pull alone that fails names the phase and starts nothing", () => {
  const r = run(["pull", SHA_NEW], { env: { FAKE_FAIL_PULL: SHA_NEW } });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(`ERROR: pull: docker compose pull failed for ${SHA_NEW}`), r.stderr);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-21 #2855 up alone starts the stack of the tag with --remove-orphans and pulls nothing", () => {
  const r = run(["up", SHA_NEW]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(
    r.calls.includes(`IMAGE_TAG=${SHA_NEW} compose up -d --remove-orphans`),
    r.calls.join("\n"),
  );
  assert.equal(at(r.calls, "compose pull"), -1);
  assert.equal(at(r.calls, "df -Pk"), -1);
});

test("TE-21 #2855 up alone that fails names the phase", () => {
  const r = run(["up", SHA_NEW], { env: { FAKE_FAIL_UP: SHA_NEW } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERROR: up: compose up failed/);
});

test("TE-21 #2855 wait alone passes when api, keycloak and the realm pflanzendex answer, one part each", () => {
  const r = run(["wait", SHA_NEW]);
  assert.equal(r.status, 0, r.stderr);
  for (const part of ["api healthy", "keycloak healthy", "realm pflanzendex answers 200"]) {
    assert.ok(r.stdout.includes(`== ${part} ==`), `${part}: ${r.stdout}`);
  }
  assert.ok(at(r.calls, "compose exec -T keycloak") >= 0, r.calls.join("\n"));
});

test("TE-21 #2855 wait alone that finds api unhealthy fails and does not reach the realm check", () => {
  const r = run(["wait", SHA_NEW], { env: { FAKE_UNHEALTHY: SHA_NEW } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /wait: api did not become healthy/);
  assert.ok(!r.stdout.includes("== keycloak healthy =="), r.stdout);
  assert.equal(at(r.calls, "compose exec -T keycloak"), -1);
});

test("TE-21 #2855 wait alone that finds the realm unanswered names the realm after its tries", () => {
  const r = run(["wait", SHA_NEW], { env: { FAKE_EXEC_FAIL: "1" } });
  assert.equal(r.status, 1);
  assert.match(
    r.stderr,
    /wait: realm pflanzendex did not answer 200 inside keycloak after 60 tries/,
  );
});

test("TE-21 #2855 jobs alone runs the master realm job, the keycloak-mcp job and the realm settings job on the tag, and nothing else", () => {
  const r = run(["jobs", SHA_NEW]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("== master realm (brute-force protection, #758) =="), r.stdout);
  assert.ok(r.stdout.includes("== keycloak-mcp (MCP readiness, US-KI-07) =="), r.stdout);
  assert.ok(
    r.stdout.includes("== realm settings (pflanzendex-realm.json, US-QS-32, #2881) =="),
    r.stdout,
  );
  assert.ok(
    r.calls.includes(`IMAGE_TAG=${SHA_NEW} compose run --rm keycloak-mcp`),
    r.calls.join("\n"),
  );
  assert.ok(
    r.calls.includes(`IMAGE_TAG=${SHA_NEW} compose run --rm keycloak-realm`),
    r.calls.join("\n"),
  );
  assert.equal(at(r.calls, "compose pull"), -1);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-21 #2855 jobs alone whose keycloak-mcp job fails names the job and exits 1", () => {
  const r = run(["jobs", SHA_NEW], { env: { FAKE_FAIL_MCP: SHA_NEW } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERROR: keycloak-mcp failed/);
});

test("US-QS-32, #2881 jobs alone whose realm settings job fails names it and exits 1", () => {
  const r = run(["jobs", SHA_NEW], { env: { FAKE_FAIL_REALM: SHA_NEW } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERROR: realm settings failed/);
});

test("TE-21 #2855 smoke alone prints the version it checked and writes version to GITHUB_OUTPUT", () => {
  const r = run(["smoke", SHA_NEW]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`Smoke ok: version-${SHA_NEW}`), r.stdout);
  assert.equal(r.githubOutput, `version=version-${SHA_NEW}\n`);
  assert.equal(at(r.calls, "compose pull"), -1);
});

test("US-QS-32, #2881 smoke alone reads the realm settings back in check mode after the smoke test", () => {
  const r = run(["smoke", SHA_NEW]);
  assert.equal(r.status, 0, r.stderr);
  const check = `IMAGE_TAG=${SHA_NEW} compose run --rm keycloak-realm node /realm/job.mjs check`;
  assert.ok(r.calls.includes(check), r.calls.join("\n"));
  assert.ok(at(r.calls, "SMOKE ") < r.calls.indexOf(check), r.calls.join("\n"));
  assert.ok(r.stdout.includes("== realm settings read back (US-QS-32, #2881) =="), r.stdout);
  assert.ok(r.stdout.includes(`Smoke ok: version-${SHA_NEW}`), r.stdout);
});

test("TE-21 #2855 smoke alone that fails names the phase and writes no version", () => {
  const r = run(["smoke", SHA_NEW], { env: { FAKE_FAIL_SMOKE: `version-${SHA_NEW}` } });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(`ERROR: smoke: the smoke test of ${SHA_NEW} failed`), r.stderr);
  assert.equal(r.githubOutput, "");
});

test("US-QS-32, #2881 smoke alone whose realm read-back differs fails and writes no version (P-10)", () => {
  const r = run(["smoke", SHA_NEW], { env: { FAKE_FAIL_CHECK: SHA_NEW } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERROR: realm settings differ from pflanzendex-realm\.json/);
  assert.ok(!r.stdout.includes("Smoke ok"), r.stdout);
  assert.equal(r.githubOutput, "");
});

test("TE-21 #2855 prune alone keeps the new and the previous tag, retires the interim images and reports the deploy ok", () => {
  const images = [running(SHA_NEW), running(SHA_OLD), running(SHA_OLDER), "pflanzendex-api:latest"];
  const r = run(["prune", SHA_NEW, SHA_OLD], { images });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`Deploy ok: version-${SHA_NEW} (${SHA_NEW})`), r.stdout);
  assert.ok(r.calls.some((c) => c.endsWith(` image rm ${running(SHA_OLDER)}`)));
  assert.ok(r.calls.some((c) => c.endsWith(" image rm pflanzendex-api:latest")));
  for (const kept of [running(SHA_NEW), running(SHA_OLD)]) {
    assert.ok(!r.calls.some((c) => c.endsWith(` image rm ${kept}`)), `removed ${kept}`);
  }
  assert.equal(at(r.calls, "compose pull"), -1);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-21 #2855 prune with an empty previous keeps only the new tag", () => {
  const r = run(["prune", SHA_NEW, ""], { images: [running(SHA_NEW), running(SHA_OLD)] });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.calls.some((c) => c.endsWith(` image rm ${running(SHA_OLD)}`)));
  assert.ok(!r.calls.some((c) => c.endsWith(` image rm ${running(SHA_NEW)}`)));
});

test("TE-21 #2855 prune alone keeps an image in use, names it and still exits 0", () => {
  const r = run(["prune", SHA_NEW], {
    env: { FAKE_IN_USE: running(SHA_OLD) },
    images: [running(SHA_NEW), running(SHA_OLD)],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stderr.includes(`kept image ${running(SHA_OLD)}`), r.stderr);
});

test("TE-21 #2855 rollback alone starts the previous tag to smoke, prunes down to it and exits 0", () => {
  const r = run(["rollback", SHA_NEW, SHA_OLD], {
    images: [running(SHA_NEW), running(SHA_OLD)],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stderr.includes(`ROLLBACK ok: back to version-${SHA_OLD} (${SHA_OLD})`), r.stderr);
  assert.ok(r.calls.includes(`IMAGE_TAG=${SHA_OLD} compose up -d --remove-orphans`));
  assert.equal(at(r.calls, `IMAGE_TAG=${SHA_NEW} compose up`), -1);
  assert.ok(r.calls.some((c) => c.endsWith(` image rm ${running(SHA_NEW)}`)));
  assert.ok(!r.calls.some((c) => c.endsWith(` image rm ${running(SHA_OLD)}`)));
});

test("TE-21 #2855 rollback without a previous version fails and touches nothing", () => {
  const r = run(["rollback", SHA_NEW], { images: [running(SHA_NEW)] });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no previous GHCR version; the interim local images are not restored/);
  assert.equal(at(r.calls, "compose pull"), -1);
  assert.equal(at(r.calls, "image rm"), -1);
});

test("TE-21 #2855 rollback alone whose old version does not come up prints ROLLBACK FAILED, exits 1 and removes no image", () => {
  const r = run(["rollback", SHA_NEW, SHA_OLD], {
    env: { FAKE_FAIL_UP: SHA_OLD },
    images: [running(SHA_NEW), running(SHA_OLD)],
  });
  assert.equal(r.status, 1);
  assert.ok(
    r.stderr.includes(`ROLLBACK FAILED: back to ${SHA_OLD} did not come up (phase up)`),
    r.stderr,
  );
  assert.equal(at(r.calls, "image rm"), -1);
});

test("TE-21 #2855 the steps of the workflow in order, all green, end with the prune that reports the deploy ok", () => {
  const images = [running(SHA_NEW), running(SHA_OLD), running(SHA_OLDER)];
  const dir = newRunDir(images);
  const env = { FAKE_RUNNING: running(SHA_OLD) };
  for (const args of [
    ["preflight", SHA_NEW],
    ["pull", SHA_NEW],
    ["up", SHA_NEW],
    ["wait", SHA_NEW],
    ["jobs", SHA_NEW],
    ["smoke", SHA_NEW],
  ]) {
    const r = run(args, { env, dir });
    assert.equal(r.status, 0, `${args[0]}: ${r.stderr}`);
  }
  const last = run(["prune", SHA_NEW, SHA_OLD], { env, dir });
  assert.equal(last.status, 0, last.stderr);
  assert.ok(last.stdout.includes(`Deploy ok: version-${SHA_NEW} (${SHA_NEW})`), last.stdout);
  assert.equal(last.githubOutput, `previous=${SHA_OLD}\nversion=version-${SHA_NEW}\n`);
  assert.ok(last.calls.some((c) => c.endsWith(` image rm ${running(SHA_OLDER)}`)));
});

test("TE-21 #2855 the steps of a workflow run whose up fails: the rollback takes previous from preflight, and nothing is pruned before it", () => {
  const dir = newRunDir([running(SHA_NEW), running(SHA_OLD)]);
  const env = { FAKE_RUNNING: running(SHA_OLD), FAKE_FAIL_UP: SHA_NEW };
  const pre = run(["preflight", SHA_NEW], { env, dir });
  assert.equal(pre.status, 0, pre.stderr);
  const previous = /^previous=(.*)$/m.exec(pre.githubOutput)[1];
  assert.equal(previous, SHA_OLD);
  assert.equal(run(["pull", SHA_NEW], { env, dir }).status, 0);
  const up = run(["up", SHA_NEW], { env, dir });
  assert.equal(up.status, 1);
  assert.equal(at(up.calls, "image rm"), -1, up.calls.join("\n"));
  assert.equal(at(up.calls, "image prune"), -1, up.calls.join("\n"));
  const rollback = run(["rollback", SHA_NEW, previous], { env, dir });
  assert.equal(rollback.status, 0, rollback.stderr);
  assert.ok(
    rollback.stderr.includes(`ROLLBACK ok: back to version-${SHA_OLD} (${SHA_OLD})`),
    rollback.stderr,
  );
});

test("TE-21 #2855 a failed step of deploy names its phase and rolls back: pull, up, wait, jobs and smoke", () => {
  const failures = {
    pull: { FAKE_FAIL_PULL: SHA_NEW },
    up: { FAKE_FAIL_UP: SHA_NEW },
    wait: { FAKE_UNHEALTHY: SHA_NEW },
    jobs: { FAKE_FAIL_MCP: SHA_NEW },
    smoke: { FAKE_FAIL_SMOKE: `version-${SHA_NEW}` },
  };
  for (const [phase, failure] of Object.entries(failures)) {
    const r = run(["deploy", SHA_NEW], { env: { FAKE_RUNNING: running(SHA_OLD), ...failure } });
    assert.equal(r.status, 1, phase);
    assert.ok(
      r.stderr.includes(`ERROR: deploy of ${SHA_NEW} failed (phase ${phase})`),
      `${phase}: ${r.stderr}`,
    );
    assert.ok(r.stderr.includes("ROLLBACK ok"), `${phase}: ${r.stderr}`);
  }
});

test("TE-21 #2855 a failed preflight in deploy names its phase, changes nothing and rolls back to nothing", () => {
  const r = run(["deploy", SHA_NEW], {
    env: { FAKE_RUNNING: running(SHA_OLD), FAKE_FREE_KB: "1000" },
  });
  assert.equal(r.status, 1);
  assert.ok(
    r.stderr.includes(`ERROR: deploy of ${SHA_NEW} failed (phase preflight); nothing was changed`),
    r.stderr,
  );
  assert.equal(at(r.calls, "compose up"), -1);
  assert.equal(at(r.calls, "image rm"), -1);
  assert.ok(!r.stderr.includes("ROLLBACK"), r.stderr);
});

test("TE-21 #2855 reset alone stops the api and drops and creates the app database, without a free-space check or a pull", () => {
  const r = run(["reset"]);
  assert.equal(r.status, 0, r.stderr);
  const stop = at(r.calls, "compose stop api");
  const drop = at(r.calls, "compose exec -T db");
  assert.ok(stop >= 0 && stop < drop, r.calls.join("\n"));
  assert.equal(at(r.calls, "df -Pk"), -1);
  assert.equal(at(r.calls, "compose pull"), -1);
});

test("TE-21 #2855 reset alone whose drop fails names the phase", () => {
  const r = run(["reset"], { env: { FAKE_EXEC_FAIL: "1" } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERROR: reset: dropping and creating the app database failed/);
});

test("TE-21 #2855 the phase subcommands take exactly their arguments: a usage error (exit 2) changes nothing", () => {
  const cases = [
    ["preflight"],
    ["preflight", SHA_NEW, "extra"],
    ["pull", "abc"],
    ["up"],
    ["wait", SHA_NEW.toUpperCase()],
    ["jobs", SHA_NEW, "extra"],
    ["smoke"],
    ["prune"],
    ["prune", "abc"],
    ["prune", SHA_NEW, "abc"],
    ["prune", SHA_NEW, SHA_OLD, "extra"],
    ["rollback"],
    ["rollback", SHA_NEW, "abc"],
    ["reset", SHA_NEW],
  ];
  for (const args of cases) {
    const r = run(args, { env: { FAKE_RUNNING: running(SHA_OLD) } });
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.deepEqual(r.calls, [], JSON.stringify(args));
  }
});

test("TE-21 #2855 in GitHub Actions each part of a phase is a log group that closes even when it fails; elsewhere it is a plain line", () => {
  const actions = run(["preflight", SHA_NEW], { env: { GITHUB_ACTIONS: "true" } });
  assert.equal(actions.status, 0, actions.stderr);
  assert.ok(actions.stdout.includes("::group::free space"), actions.stdout);
  assert.ok(actions.stdout.includes("::group::database volume"), actions.stdout);
  assert.equal(actions.stdout.split("::endgroup::").length - 1, 2, actions.stdout);
  assert.ok(!actions.stdout.includes("== free space =="), actions.stdout);
  const failing = run(["wait", SHA_NEW], {
    env: { GITHUB_ACTIONS: "true", FAKE_UNHEALTHY: SHA_NEW },
  });
  assert.equal(failing.status, 1);
  assert.ok(failing.stdout.includes("::group::api healthy"), failing.stdout);
  assert.ok(failing.stdout.includes("::endgroup::"), failing.stdout);
  const plain = run(["preflight", SHA_NEW]);
  assert.ok(plain.stdout.includes("== free space =="), plain.stdout);
  assert.ok(!plain.stdout.includes("::group::"), plain.stdout);
  assert.ok(!plain.stdout.includes("::endgroup::"), plain.stdout);
});
