// Tests for deploy/scripts/remote-deploy.sh (TE-21, #2832, the phases as subcommands #2855; one content tag per image, TE-22, #2965):
// the deploy of one environment from the CI runner against the host's Docker daemon. A fake docker on the PATH logs every call,
// keeps the state of the host in the run's folder (the containers of the stack, the images the host has, the seven tags each
// `up` and `run` started with) and answers from FAKE_* variables; the smoke test is a stub (REMOTE_SMOKE_CMD); a sleep stub makes
// the waits run at once. No Docker and no network: the script runs as it is, only its tools are replaced.
// Covered: the host checks of check-host before any pull (TE-23, #3219: the engine version, the free space and the database volume
// in one probe, US-DEV-07), every image with its own tag (IMAGE_TAG_*),
// the previous set read from the containers, the rollback to that set, the prune that keeps the new and the previous set (TE-23:
// an image in use is kept, a failed removal or prune turns the run red, the deploy is reported before the prune), the
// pull that skips the images the host has and reports host-<name>, the keycloak jobs that run only after a keycloak recreation or
// a changed realm (TE-23: the realm is read once when the jobs check it unchanged), the interim images of the first host,
// the keycloak-mcp and reset-db tasks, the settings file (DEPLOY_ENV_FILE), every phase subcommand alone, the workflow's chain of
// steps and the log groups of GitHub Actions.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

// The fake docker. The state folder is the folder of FAKE_LOG: `containers` (a line "service image" per container), `ids/<service>`
// (the container id of a service), `images` (the references the host has, FAKE_IMAGES_FILE), `up` and `run` (the seven tags of
// each `up` and each compose `run`, in the order api web proxy proxy-mail keycloak db-init tailscale). `compose up` recreates the
// services of FAKE_RECREATE (a new container id) and `docker pull` adds the reference to the host's images.
writeFileSync(
  join(bin, "docker"),
  `#!/usr/bin/env bash
state="$(dirname "$FAKE_LOG")"
echo "$*" >> "$FAKE_LOG"
listed() { case " $2 " in *" $1 "*) return 0 ;; esac; return 1; }
tags7() { printf '%s %s %s %s %s %s %s\\n' "$IMAGE_TAG_API" "$IMAGE_TAG_WEB" "$IMAGE_TAG_PROXY" "$IMAGE_TAG_PROXY_MAIL" "$IMAGE_TAG_KEYCLOAK" "$IMAGE_TAG_DB_INIT" "$IMAGE_TAG_TAILSCALE"; }
case "$1" in
  version)
    [ -z "$FAKE_ENGINE_FAIL" ] || exit 1
    echo "\${FAKE_ENGINE:-29.10.2}"
    exit 0 ;;
  compose)
    shift
    case "$1" in
      config)
        case "$2" in
          --services) printf 'db\\napi\\nmigrate\\nobject-store-bucket\\nkeycloak-mcp\\nkeycloak-realm\\nkeycloak\\nkeycloak-db\\ndb-roles\\nweb\\nproxy\\nproxy-mail\\nts-app\\nts-auth\\n'; exit 0 ;;
          --images)
            printf 'postgres:%s.6-alpine3.24@sha256:abc\\ncaddy:2.10-alpine@sha256:def\\n' "$FAKE_PG_MAJOR"
            printf 'ghcr.io/pflanzendex/pflanzendex-api:%s\\nghcr.io/pflanzendex/pflanzendex-web-%s:%s\\nghcr.io/pflanzendex/pflanzendex-proxy:%s\\nghcr.io/pflanzendex/pflanzendex-proxy-mail:%s\\nghcr.io/pflanzendex/pflanzendex-keycloak:%s\\nghcr.io/pflanzendex/pflanzendex-db-init:%s\\nghcr.io/pflanzendex/pflanzendex-tailscale:%s\\n' "$IMAGE_TAG_API" "$DEPLOY_ENV" "$IMAGE_TAG_WEB" "$IMAGE_TAG_PROXY" "$IMAGE_TAG_PROXY_MAIL" "$IMAGE_TAG_KEYCLOAK" "$IMAGE_TAG_DB_INIT" "$IMAGE_TAG_TAILSCALE"
            exit 0 ;;
          *) exit 0 ;;
        esac ;;
      ps)
        shift
        if [ "$1" = --all ]; then shift; fi
        if [ "$1" = -q ]; then if [ -f "$state/ids/$2" ]; then cat "$state/ids/$2"; fi; exit 0; fi
        if listed api "$FAKE_UNHEALTHY" && { [ -z "$FAKE_UNHEALTHY_TAG" ] || listed "$IMAGE_TAG_API" "$FAKE_UNHEALTHY_TAG"; }; then printf 'api starting\\nkeycloak healthy\\n'; else printf 'api healthy\\nkeycloak healthy\\n'; fi
        exit 0 ;;
      up)
        tags7 >> "$state/up"
        listed "$IMAGE_TAG_API" "$FAKE_FAIL_UP" && { echo "up failed" >&2; exit 1; }
        if [ -z "$FAKE_RECREATE_TAG" ] || listed "$IMAGE_TAG_API" "$FAKE_RECREATE_TAG"; then for svc in $FAKE_RECREATE; do echo "cid-$svc-$RANDOM" > "$state/ids/$svc"; done; fi
        exit 0 ;;
      run)
        tags7 >> "$state/run"
        case "$*" in
          *"keycloak-realm node /realm/job.mjs check"*) listed "$IMAGE_TAG_API" "$FAKE_FAIL_CHECK" && exit 1 ;;
          *keycloak-realm*) listed "$IMAGE_TAG_API" "$FAKE_FAIL_REALM" && exit 1 ;;
          *) listed "$IMAGE_TAG_API" "$FAKE_FAIL_MCP" && exit 1 ;;
        esac
        exit 0 ;;
      exec) exit \${FAKE_EXEC_FAIL:-0} ;;
      *) exit 0 ;;
    esac ;;
  inspect)
    id="$4"; svc=""
    for f in "$state"/ids/*; do
      [ -f "$f" ] || continue
      if [ "$(cat "$f")" = "$id" ]; then svc="$(basename "$f")"; fi
    done
    while read -r s img; do if [ "$s" = "$svc" ]; then echo "$img"; fi; done < "$state/containers"
    exit 0 ;;
  volume) [ -n "$FAKE_VOLUME" ]; exit $? ;;
  run)
    case "$*" in
      *"/docker-root"*"sh -c"*)
        # The check-host probe (TE-23): one container prints the free space and the state of the database volume.
        [ -n "$FAKE_FREE_KB" ] || exit 1
        echo "free $FAKE_FREE_KB"
        if [ -n "$FAKE_VOLUME" ]; then echo "state $FAKE_VOLUME_STATE"; else echo "state empty"; fi
        exit 0 ;;
      *"df -Pk"*)
        [ -n "$FAKE_FREE_KB" ] || exit 1
        printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\nfake 7000000 1000000 %s 17%% /docker-root\\n' "$FAKE_FREE_KB"
        exit 0 ;;
      *) if [ -f "$state/volume-state" ]; then cat "$state/volume-state"; else printf '%s\\n' "$FAKE_VOLUME_STATE"; fi; exit 0 ;;
    esac ;;
  image)
    case "$2" in
      inspect)
        if [ "$3" = -f ]; then fmt="$4"; ref="$5"; else fmt=""; ref="$3"; fi
        grep -qxF -- "$ref" "$FAKE_IMAGES_FILE" || exit 1
        case "$fmt" in *Labels*) printf 'version-%s\\n' "\${ref##*:}" ;; esac
        exit 0 ;;
      rm) if listed "$3" "$FAKE_IN_USE" || listed "$3" "$FAKE_RM_FAIL"; then exit 1; fi; exit 0 ;;
      prune) [ -z "$FAKE_PRUNE_FAIL" ] || exit 1; exit 0 ;;
      *) exit 0 ;;
    esac ;;
  pull)
    if [ -n "$FAKE_FAIL_PULL" ] && [ "\${2##*:}" = "$FAKE_FAIL_PULL" ]; then echo "pull denied: $2" >&2; exit 1; fi
    echo "$2" >> "$FAKE_IMAGES_FILE"
    exit 0 ;;
  ps)
    # docker ps -aq --filter ancestor=<ref> (prune, TE-23): the in-use images have a container.
    case "$*" in *"--filter ancestor="*) if listed "$(echo "$*" | sed 's/.*ancestor=//')" "$FAKE_IN_USE"; then echo "cid-in-use"; fi ;; esac
    exit 0 ;;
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
// The stub of db-upgrade/run.sh (DB_UPGRADE_CMD): logs its arguments; unless FAKE_FAIL_UPGRADE is set, the volume then holds the new major.
writeFileSync(
  join(bin, "db-upgrade"),
  `#!/usr/bin/env bash
echo "DB-UPGRADE $1 $2" >> "$FAKE_LOG"
[ -z "$FAKE_FAIL_UPGRADE" ] || exit 1
echo "new $2" > "$(dirname "$FAKE_LOG")/volume-state"
`,
);
chmodSync(join(bin, "db-upgrade"), 0o755);
// The sleep stub: the waits of the phases (every 2 s) run at once, so a failing wait takes a fraction of a second.
writeFileSync(join(bin, "sleep"), "#!/usr/bin/env bash\nexit 0\n");
chmodSync(join(bin, "sleep"), 0o755);

// The PostgreSQL major of docker-compose.yml: check-host reads the file itself, so its tests follow every new major.
const PINNED_MAJOR = Number(
  /^ *image: *postgres:(\d+)\./m.exec(
    readFileSync(join(deployDir, "docker-compose.yml"), "utf8"),
  )[1],
);
// The argument of a deploy is a full commit SHA (display only); the tags are content hashes of the form h-<20 hex>.
const SHA_NEW = "b".repeat(40);
const GHCR = "ghcr.io/pflanzendex/pflanzendex-";
const NEW = `h-${"b".repeat(20)}`;
const OLD = `h-${"a".repeat(20)}`;
const OLDER = `h-${"c".repeat(20)}`;
// The seven images in the order of scripts/image-tags.sh, their compose service and the variable of their tag.
const ORDER = ["api", "web", "proxy", "proxy-mail", "keycloak", "db-init", "tailscale"];
const SERVICE = {
  api: "api",
  web: "web",
  proxy: "proxy",
  "proxy-mail": "proxy-mail",
  keycloak: "keycloak",
  "db-init": "keycloak-db",
  tailscale: "ts-app",
};
const repoOf = (name) => (name === "web" ? `${GHCR}web-test` : `${GHCR}${name}`);
const refOf = (name, tag) => `${repoOf(name)}:${tag}`;
const tagsOf = (tag) => Object.fromEntries(ORDER.map((name) => [name, tag]));
const NEWTAGS = tagsOf(NEW);
const OLDTAGS = tagsOf(OLD);
const stackRefs = (tags) => ORDER.map((name) => refOf(name, tags[name]));
const containersOf = (tags) => ORDER.map((name) => [SERVICE[name], refOf(name, tags[name])]);
const OLD_RUN = containersOf(OLDTAGS);
const setOf = (tags) => ORDER.map((name) => `${name}=${tags[name]}`).join(",");
const tagLine = (tags) => ORDER.map((name) => tags[name]).join(" ");
const OLD_SET = setOf(OLDTAGS);
const envOf = (tags) =>
  Object.fromEntries(
    ORDER.map((name) => [`IMAGE_TAG_${name.toUpperCase().replace("-", "_")}`, tags[name]]),
  );

// A folder for one run or for a chain of runs: the call log, the host's images, the containers and the GITHUB_OUTPUT file.
function newRunDir() {
  const dir = tempDir("remote-deploy-run-");
  for (const file of ["calls", "images", "containers", "up", "run", "output"])
    writeFileSync(join(dir, file), "");
  mkdirSync(join(dir, "ids"));
  return dir;
}
// The containers of the stack: their references (containers file) and their container ids (ids folder).
function setContainers(dir, containers) {
  writeFileSync(
    join(dir, "containers"),
    containers.map(([svc, ref]) => `${svc} ${ref}\n`).join(""),
  );
  for (const [svc] of containers) writeFileSync(join(dir, "ids", svc), `cid-${svc}`);
}
const lines = (file) => readFileSync(file, "utf8").trim().split("\n").filter(Boolean);

// Runs remote-deploy.sh with the given arguments and environment. `images` replaces the host's image list, `containers` the
// stack's containers, when given; `dir` continues a chain of runs (the calls, the host and GITHUB_OUTPUT are shared, as the
// steps of the Deploy workflow share them). By default the environment carries the new tags of all seven images.
function run(args, { env = {}, images, containers, dir = newRunDir() } = {}) {
  if (images !== undefined)
    writeFileSync(join(dir, "images"), images.map((ref) => `${ref}\n`).join(""));
  if (containers !== undefined) setContainers(dir, containers);
  const output = join(dir, "output");
  const r = spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    cwd: deployDir,
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      COMPOSE_FILE: "docker-compose.yml:docker-compose.test.yml",
      DEPLOY_ENV: "test",
      APP_URL: "https://app.example.test",
      ...envOf(NEWTAGS),
      FAKE_LOG: join(dir, "calls"),
      FAKE_IMAGES_FILE: join(dir, "images"),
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
      FAKE_UNHEALTHY_TAG: "",
      FAKE_EXEC_FAIL: "",
      FAKE_IN_USE: "",
      FAKE_RECREATE: "",
      FAKE_RECREATE_TAG: "",
      REMOTE_SMOKE_CMD: join(bin, "smoke"),
      DB_UPGRADE_CMD: join(bin, "db-upgrade"),
      FAKE_FAIL_UPGRADE: "",
      MIN_FREE_MB: "",
      DEPLOY_ENV_FILE: "",
      GITHUB_ACTIONS: "",
      GITHUB_OUTPUT: output,
      ...env,
    },
  });
  return {
    ...r,
    calls: lines(join(dir, "calls")),
    // The seven tags each `up` and each compose `run` started with, one line each.
    ups: lines(join(dir, "up")),
    runs: lines(join(dir, "run")),
    githubOutput: readFileSync(output, "utf8"),
  };
}

// Position of the first call that contains the text, -1 when none does.
const at = (calls, text) => calls.findIndex((c) => c.includes(text));
const version = (tag) => `version-${tag}`;
const pullOf = (name, tag) => `pull ${refOf(name, tag)}`;

test("TE-23 deploy checks the host (check-host) first, then pulls, starts and smoke-tests the new set, and prints the version of its api image", () => {
  const r = run(["deploy", SHA_NEW], { containers: OLD_RUN });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`Deploy ok: ${version(NEW)} (${SHA_NEW})`), r.stdout);
  const probe = at(r.calls, "/docker-root");
  const pull = at(r.calls, pullOf("api", NEW));
  const up = at(r.calls, "compose up -d --remove-orphans");
  assert.ok(probe >= 0 && probe < pull && pull < up, r.calls.join("\n"));
  assert.ok(
    r.calls.includes(
      `SMOKE https://app.example.test ${version(NEW)} DETAILS=docker compose exec -T api wget -qO- http://127.0.0.1:3000/health/details`,
    ),
  );
});

test("TE-22 deploy starts the stack with the seven tags of the environment: each image its own tag, and the commit SHA is no tag", () => {
  const r = run(["deploy", SHA_NEW], { containers: OLD_RUN });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.ups, [tagLine(NEWTAGS)]);
  assert.ok(!r.ups.join("\n").includes(SHA_NEW), r.ups.join("\n"));
  assert.ok(!r.calls.some((c) => c.includes(SHA_NEW) && c.startsWith("pull ")), r.calls.join("\n"));
});

test("TE-21 deploy on a first host has no running version: no rollback target, and a failure just fails", () => {
  const r = run(["deploy", SHA_NEW], { env: { FAKE_FAIL_UP: NEW } });
  assert.equal(r.status, 1);
  assert.match(
    r.stderr,
    /no previous GHCR version; the interim local images are not restored, see runbook/,
  );
  assert.equal(r.ups.length, 1);
});

test("TE-23 check-host: too little free space on the host stops the deploy before any pull (P-10)", () => {
  const r = run(["deploy", SHA_NEW], { containers: OLD_RUN, env: { FAKE_FREE_KB: "1000000" } });
  assert.equal(r.status, 1);
  assert.match(
    r.stderr,
    /check-host: \d+ MB free on the host .* 1536 MB needed before a pull; nothing was changed/,
  );
  assert.ok(
    r.stderr.includes("ERROR: deploy of " + SHA_NEW + " failed (phase check-host)"),
    r.stderr,
  );
  assert.equal(at(r.calls, "pull "), -1);
  assert.equal(at(r.calls, "compose up"), -1);
  assert.ok(!r.stderr.includes("ROLLBACK"), r.stderr);
});

test("TE-23 check-host: a free-space probe that cannot run stops the deploy before any pull (P-10)", () => {
  const r = run(["deploy", SHA_NEW], { containers: OLD_RUN, env: { FAKE_FREE_KB: "" } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cannot read the free space/);
  assert.equal(at(r.calls, "pull "), -1);
});

test("TE-23 check-host passes a new host and a database volume of the image's own layout, and changes nothing", () => {
  const fresh = run(["check-host"]);
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.ok(fresh.stdout.includes("database volume: empty"), fresh.stdout);
  assert.ok(at(fresh.calls, "volume inspect") >= 0, fresh.calls.join("\n"));
  assert.equal(fresh.githubOutput, "");
  const own = run(["check-host"], {
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: `new ${PINNED_MAJOR}` },
  });
  assert.equal(own.status, 0, own.stderr);
  assert.ok(own.stdout.includes(`database volume: new ${PINNED_MAJOR}`), own.stdout);
  // One container (one `run` call, which the call log splits over its lines) answers both the free space and the volume state,
  // and it mounts the volume only when it exists.
  assert.equal(own.calls.filter((c) => c.startsWith("run --rm ")).length, 1, own.calls.join("\n"));
  assert.equal(
    fresh.calls.filter((c) => c.startsWith("run --rm ")).length,
    1,
    fresh.calls.join("\n"),
  );
  assert.ok(
    !fresh.calls.some((c) => c.includes("pflanzendex_dbdata:/v:ro")),
    fresh.calls.join("\n"),
  );
  assert.ok(
    own.calls.some((c) => c.includes("pflanzendex_dbdata:/v:ro")),
    own.calls.join("\n"),
  );
  for (const change of ["pull ", "compose up", "compose stop", "image rm"]) {
    assert.equal(at(own.calls, change), -1, change);
  }
});

test("TE-23 check-host refuses a database volume of a newer major or of the old layout, and the engine checks run before the probe", () => {
  for (const state of ["old 16", "new 17", `new ${PINNED_MAJOR + 1}`]) {
    const r = run(["check-host"], { env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: state } });
    assert.equal(r.status, 1, state);
    assert.ok(
      r.stderr.includes(
        `holds ${state} data, but this deploy starts postgres:${PINNED_MAJOR} (new layout)`,
      ),
      r.stderr,
    );
    assert.equal(r.githubOutput, "", state);
  }
  const old = run(["check-host"], { env: { FAKE_ENGINE: "24.0.7" } });
  assert.equal(old.status, 1);
  assert.ok(
    old.stderr.includes("the host runs Docker 24.0.7; the api healthcheck needs 25 or newer"),
    old.stderr,
  );
  assert.equal(at(old.calls, "/docker-root"), -1, old.calls.join("\n"));
  const unreadable = run(["check-host"], { env: { FAKE_ENGINE_FAIL: "1" } });
  assert.equal(unreadable.status, 1);
  assert.match(unreadable.stderr, /cannot read the Docker engine version of the host/);
  assert.equal(at(unreadable.calls, "/docker-root"), -1, unreadable.calls.join("\n"));
  const minimum = run(["check-host"], { env: { FAKE_ENGINE: "25.0.0" } });
  assert.equal(minimum.status, 0, minimum.stderr);
});

test("TE-23 check-host reads no settings file and no compose variable, so its job runs beside the build without them", () => {
  const r = run(["check-host"], {
    env: { DEPLOY_ENV_FILE: "/nonexistent/settings.env", DEPLOY_ENV: "", COMPOSE_FILE: "" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("check-host: Docker"), r.stdout);
});

test("TE-21 MIN_FREE_MB sets the limit: the same host passes with a lower one", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_FREE_KB: "1000000", MIN_FREE_MB: "512" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /512 MB needed/);
});

test("TE-22 a failed start rolls back to the previous set: every image starts with its previous tag, and the run names it", () => {
  const r = run(["deploy", SHA_NEW], { containers: OLD_RUN, env: { FAKE_FAIL_UP: NEW } });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(`ROLLBACK ok: back to ${version(OLD)} (${OLD_SET})`), r.stderr);
  assert.deepEqual(r.ups, [tagLine(NEWTAGS), tagLine(OLDTAGS)]);
});

test("TE-22 a name that ran nothing before keeps its new tag in the rollback, the others go back to theirs", () => {
  const containers = OLD_RUN.filter(([svc]) => svc !== "ts-app");
  const r = run(["deploy", SHA_NEW], { containers, env: { FAKE_FAIL_UP: NEW } });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes("ROLLBACK ok"), r.stderr);
  assert.deepEqual(r.ups[1], tagLine({ ...OLDTAGS, tailscale: NEW }));
});

test("TE-22 a rollback to a set with an empty tag refuses: no GHCR version of that image ran, and nothing is started", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: [["api", "pflanzendex-api:latest"]],
    env: { FAKE_FAIL_UP: NEW },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no GHCR version of api ran before/);
  assert.equal(r.ups.length, 1, r.ups.join("\n"));
});

test("TE-21 a failed smoke test also rolls back, so the run turns red with the old set live", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_FAIL_SMOKE: version(NEW) },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ROLLBACK ok/);
  assert.ok(
    r.calls.includes(
      `SMOKE https://app.example.test ${version(OLD)} DETAILS=docker compose exec -T api wget -qO- http://127.0.0.1:3000/health/details`,
    ),
  );
});

test("TE-21 a failed rollback prints ROLLBACK FAILED, exits 1 and removes no image", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_FAIL_UP: `${NEW} ${OLD}` },
    images: [...stackRefs(NEWTAGS), ...stackRefs(OLDTAGS)],
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ROLLBACK FAILED/);
  assert.equal(at(r.calls, "image rm"), -1);
});

test("TE-22 a deploy keeps the new and the previous set and removes the other stack images, dangling ones too", () => {
  const images = [
    ...stackRefs(NEWTAGS),
    ...stackRefs(OLDTAGS),
    refOf("api", OLDER),
    refOf("web", OLDER),
    "postgres:18.6-alpine3.24@sha256:abc",
    `ghcr.io/other/app:${OLDER}`,
    "<none>:<none>",
  ];
  const r = run(["deploy", SHA_NEW], { containers: OLD_RUN, images });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.calls.includes(`image rm ${refOf("api", OLDER)}`));
  assert.ok(r.calls.includes(`image rm ${refOf("web", OLDER)}`));
  for (const kept of [
    ...stackRefs(NEWTAGS),
    ...stackRefs(OLDTAGS),
    "postgres:18.6-alpine3.24@sha256:abc",
    `ghcr.io/other/app:${OLDER}`,
  ]) {
    assert.ok(!r.calls.includes(`image rm ${kept}`), `removed ${kept}`);
  }
  assert.ok(r.calls.includes("image prune -f"));
  assert.equal(at(r.calls, "volume prune"), -1);
  assert.equal(at(r.calls, "image prune -a"), -1);
  assert.equal(at(r.calls, "system prune"), -1);
});

test("TE-23 an image in use is named and kept, and that is no failure: the prune does not fail the deploy", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_IN_USE: refOf("api", OLDER) },
    images: [refOf("api", OLDER)],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stderr.includes(`kept image ${refOf("api", OLDER)}`), r.stderr);
});

test("TE-22 a rollback prunes down to the previous set: the new images go, the previous set stays", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_FAIL_UP: NEW },
    images: [...stackRefs(NEWTAGS), ...stackRefs(OLDTAGS)],
  });
  assert.equal(r.status, 1);
  for (const ref of stackRefs(NEWTAGS)) assert.ok(r.calls.includes(`image rm ${ref}`), ref);
  for (const ref of stackRefs(OLDTAGS)) assert.ok(!r.calls.includes(`image rm ${ref}`), ref);
});

test("TE-22 a running api of another image or of an interim local image gives no rollback target for its name", () => {
  const others = [
    ["api", "pflanzendex-api:latest"],
    ["api", `ghcr.io/other/app:${OLD}`],
    ["api", `ghcr.io/pflanzendex/pflanzendex-web-test:${OLD}`],
    ["api", `registry.example.test/pflanzendex-api:${OLD}`],
  ];
  for (const container of others) {
    const r = run(["deploy", SHA_NEW], { containers: [container], env: { FAKE_FAIL_UP: NEW } });
    assert.equal(r.status, 1, container[1]);
    assert.match(r.stderr, /no GHCR version of api ran before/, container[1]);
    assert.equal(r.ups.length, 1, container[1]);
  }
});

test("TE-21 the database volume of PostgreSQL 16 (old layout) is refused before any pull (US-DEV-07, P-10)", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "old 16" },
  });
  assert.equal(r.status, 1);
  assert.ok(
    r.stderr.includes(`holds old 16 data, but this deploy starts postgres:${PINNED_MAJOR}`),
    r.stderr,
  );
  assert.equal(at(r.calls, "pull "), -1);
});

test("TE-23 pull alone still checks the database volume before it pulls (a rollback pulls too): a volume of another major is refused, its own layout passes", () => {
  const refused = run(["pull", SHA_NEW], {
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "old 16", FAKE_PG_MAJOR: "18" },
  });
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /holds old 16 data, but this deploy starts postgres:18/);
  assert.equal(at(refused.calls, "pull "), -1, refused.calls.join("\n"));
  const own = run(["pull", SHA_NEW], {
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "new 18", FAKE_PG_MAJOR: "18" },
  });
  assert.equal(own.status, 0, own.stderr);
});

test("TE-22 keycloak-mcp runs the one-shot with the tags of the running set: each name keeps its tag, names without a container the api tag", () => {
  const r = run(["keycloak-mcp"], {
    containers: [
      ["api", refOf("api", OLD)],
      ["web", refOf("web", NEW)],
    ],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`keycloak-mcp ok on ${OLD}`), r.stdout);
  assert.deepEqual(r.runs, [tagLine({ ...OLDTAGS, web: NEW })]);
  assert.ok(r.calls.includes("compose run --rm keycloak-mcp"));
  assert.equal(at(r.calls, "pull "), -1);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-21 keycloak-mcp without a running api fails and runs nothing", () => {
  const r = run(["keycloak-mcp"]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no GHCR api version is running/);
  assert.equal(at(r.calls, "compose run"), -1);
});

test("TE-21 reset-db checks the free space, stops the api, drops and creates the database, then deploys", () => {
  const r = run(["reset-db", SHA_NEW], { containers: OLD_RUN });
  assert.equal(r.status, 0, r.stderr);
  const probe = at(r.calls, "df -Pk");
  const stop = at(r.calls, "compose stop api");
  const drop = at(r.calls, "compose exec -T db");
  const pull = at(r.calls, pullOf("api", NEW));
  assert.ok(probe >= 0 && probe < stop && stop < drop && drop < pull, r.calls.join("\n"));
});

test("TE-21 reset-db on a host without room changes nothing", () => {
  const r = run(["reset-db", SHA_NEW], { containers: OLD_RUN, env: { FAKE_FREE_KB: "1000" } });
  assert.equal(r.status, 1);
  assert.equal(at(r.calls, "compose stop api"), -1);
  assert.equal(at(r.calls, "compose exec -T db"), -1);
});

test("TE-21 task parsing: an unknown task or a malformed SHA is a usage error (exit 2) and changes nothing", () => {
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
    const r = run(args, { containers: OLD_RUN });
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.deepEqual(r.calls, [], JSON.stringify(args));
  }
});

test("TE-22 a missing or malformed content tag of any of the seven images stops the run before any docker call", () => {
  const cases = [
    [{ IMAGE_TAG_WEB: "" }, /IMAGE_TAG_WEB is missing/],
    [{ IMAGE_TAG_PROXY_MAIL: "" }, /IMAGE_TAG_PROXY_MAIL is missing/],
    [{ IMAGE_TAG_API: "has space" }, /IMAGE_TAG_API is not a valid tag/],
    [{ IMAGE_TAG_TAILSCALE: "-leading" }, /IMAGE_TAG_TAILSCALE is not a valid tag/],
    [{ IMAGE_TAG_DB_INIT: "x".repeat(129) }, /IMAGE_TAG_DB_INIT is not a valid tag/],
  ];
  for (const [env, message] of cases) {
    const r = run(["deploy", SHA_NEW], { containers: OLD_RUN, env });
    assert.equal(r.status, 1, JSON.stringify(env));
    assert.match(r.stderr, message, JSON.stringify(env));
    assert.deepEqual(r.calls, [], JSON.stringify(env));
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
    containers: OLD_RUN,
    env: { COMPOSE_FILE: "", DEPLOY_ENV: "", APP_URL: "", DEPLOY_ENV_FILE: file },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Deploy ok/);
});

test("TE-21 the interim local image pflanzendex-api:latest is no version to roll back to: a failed first GHCR deploy fails red and rolls back to nothing", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: [["api", "pflanzendex-api:latest"]],
    env: { FAKE_FAIL_UP: NEW },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no GHCR version of api ran before/);
  assert.equal(r.calls.filter((c) => c.startsWith(`pull ${GHCR}`)).length, 7, r.calls.join("\n"));
  assert.equal(r.ups.length, 1, r.ups.join("\n"));
});

test("TE-21 a failed deploy removes no interim image, and its prune comes only after the rollback target is up (P-10)", () => {
  const images = ["pflanzendex-api:latest", "pflanzendex-migrate:latest", refOf("api", OLDER)];
  const failures = [
    { FAKE_FAIL_PULL: NEW },
    { FAKE_FAIL_UP: NEW },
    { FAKE_FAIL_MCP: NEW, FAKE_RECREATE: "keycloak" },
    { FAKE_FAIL_SMOKE: version(NEW) },
  ];
  for (const env of failures) {
    const r = run(["deploy", SHA_NEW], { containers: OLD_RUN, env, images });
    assert.equal(r.status, 1, JSON.stringify(env));
    const removed = r.calls.filter((c) => c.startsWith("image rm "));
    assert.ok(
      removed.every((c) => c.startsWith(`image rm ${GHCR}`)),
      `${JSON.stringify(env)}: ${removed.join("\n")}`,
    );
    const ups = r.calls.flatMap((c, i) => (c.startsWith("compose up") ? [i] : []));
    const firstPrune = r.calls.findIndex(
      (c) => c.startsWith("image rm ") || c === "image prune -f",
    );
    assert.ok(firstPrune > ups.at(-1), `${JSON.stringify(env)}: ${r.calls.join("\n")}`);
  }
});

test("TE-21 after a green first deploy the interim images go by exact name, only those present, and never a look-alike", () => {
  const images = [
    "pflanzendex-api:latest",
    "pflanzendex-migrate:latest",
    "pflanzendex-object-store-bucket:latest",
    "registry.example.test/pflanzendex-api:latest",
    "pflanzendex-api:latest-old",
    ...stackRefs(NEWTAGS),
  ];
  const r = run(["deploy", SHA_NEW], { images });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /removed interim image pflanzendex-api:latest/);
  for (const gone of [
    "pflanzendex-api:latest",
    "pflanzendex-migrate:latest",
    "pflanzendex-object-store-bucket:latest",
  ]) {
    assert.ok(r.calls.includes(`image rm ${gone}`), `not removed: ${gone}`);
  }
  // Absent names are not attempted; look-alikes stay.
  assert.ok(!r.calls.includes("image rm pflanzendex-proxy:latest"));
  assert.ok(!r.calls.includes("image rm pflanzendex-web:latest"));
  assert.ok(!r.calls.some((c) => c.includes("registry.example.test/pflanzendex-api")));
  assert.ok(!r.calls.includes("image rm pflanzendex-api:latest-old"));
  // The interim removal comes after the prune of the stack images, so a green deploy is the only trigger.
  assert.ok(
    at(r.calls, "image prune -f") < at(r.calls, "image rm pflanzendex-api:latest"),
    r.calls.join("\n"),
  );
});

// TE-22 #2965: the previous set is read from the containers, the pull skips what the host has, the keycloak jobs follow the
// keycloak container and the realm, and the seven tags go to every phase. Each phase runs alone, then the chain of steps.

test("TE-22 preflight prints the running set as previous, name=tag for each image that runs, with the keycloak container, and changes nothing", () => {
  const r = run(["preflight", SHA_NEW], { containers: OLD_RUN });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.githubOutput, `previous=${OLD_SET}\nkeycloak-before=cid-keycloak\n`);
  assert.ok(r.stdout.includes(`previous=${OLD_SET}`), r.stdout);
  // The host probe is check-host's (TE-23, #3219): preflight runs no probe, so its job needs no more than the running set.
  assert.equal(at(r.calls, "/docker-root"), -1, r.calls.join("\n"));
  for (const change of ["pull ", "compose up", "compose stop", "image rm"]) {
    assert.equal(at(r.calls, change), -1, change);
  }
});

test("TE-22 preflight gives an empty tag to a name whose container runs an interim or foreign image, and no entry to a name that never ran", () => {
  const r = run(["preflight", SHA_NEW], {
    containers: [
      ["api", "pflanzendex-api:latest"],
      ["web", refOf("web", OLD)],
    ],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.githubOutput, `previous=api=,web=${OLD}\nkeycloak-before=\n`);
});

test("TE-21 preflight on a first host writes an empty previous and an empty keycloak-before, because nothing runs", () => {
  const r = run(["preflight", SHA_NEW]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.githubOutput, "previous=\nkeycloak-before=\n");
  assert.match(r.stdout, /^previous=$/m);
});

test("TE-23 preflight does not check the host: a host with too little free space still reads the running set (check-host refuses it)", () => {
  const r = run(["preflight", SHA_NEW], { containers: OLD_RUN, env: { FAKE_FREE_KB: "1000000" } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.githubOutput, `previous=${OLD_SET}\nkeycloak-before=cid-keycloak\n`);
  assert.equal(at(r.calls, "/docker-root"), -1, r.calls.join("\n"));
  assert.equal(at(r.calls, "volume inspect"), -1, r.calls.join("\n"));
});

test("TE-23 check-host refused by the database volume of another major writes nothing to GITHUB_OUTPUT and starts nothing (US-DEV-07)", () => {
  const r = run(["check-host"], {
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "old 16" },
  });
  assert.equal(r.status, 1);
  assert.ok(
    r.stderr.includes(`holds old 16 data, but this deploy starts postgres:${PINNED_MAJOR}`),
    r.stderr,
  );
  assert.equal(r.githubOutput, "");
  assert.equal(at(r.calls, "pull "), -1);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-22 pull alone checks the database volume first, pulls the stack images the host lacks, and starts nothing", () => {
  const r = run(["pull", SHA_NEW], {
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "new 18", FAKE_PG_MAJOR: "18" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(
    r.stdout.includes(
      `remote-deploy: starting the images of ${ORDER.map((n) => `${n}=${NEW}`).join(",")}`,
    ),
    r.stdout,
  );
  const check = at(r.calls, "run --rm -v pflanzendex_dbdata:/v:ro");
  const pull = at(r.calls, pullOf("api", NEW));
  assert.ok(check >= 0 && check < pull, r.calls.join("\n"));
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-22 pull skips the stack image the host has and reports host-<name> for each stack image; other images are pulled as before", () => {
  const r = run(["pull", SHA_NEW], { images: [refOf("api", NEW)] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(at(r.calls, pullOf("api", NEW)), -1, r.calls.join("\n"));
  assert.ok(r.calls.includes(pullOf("web", NEW)), r.calls.join("\n"));
  assert.ok(r.calls.includes("pull caddy:2.10-alpine@sha256:def"), r.calls.join("\n"));
  assert.match(r.githubOutput, /^host-api=unchanged$/m);
  assert.match(r.githubOutput, /^host-web=pulled$/m);
  assert.match(r.githubOutput, /^host-db-init=pulled$/m);
  assert.match(r.githubOutput, /^host-tailscale=pulled$/m);
  assert.doesNotMatch(r.githubOutput, /caddy/);
  assert.ok(r.stdout.includes("host-api=unchanged"), r.stdout);
});

test("TE-22 pull of a host that has all seven images pulls none of them and reports all unchanged", () => {
  const r = run(["pull", SHA_NEW], { images: stackRefs(NEWTAGS) });
  assert.equal(r.status, 0, r.stderr);
  for (const name of ORDER) {
    assert.equal(at(r.calls, `pull ${refOf(name, NEW)}`), -1, name);
    assert.ok(r.githubOutput.split("\n").includes(`host-${name}=unchanged`), name);
  }
});

test("TE-21 #2855 pull alone refusing the database volume pulls nothing", () => {
  const r = run(["pull", SHA_NEW], {
    env: { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "old 16", FAKE_PG_MAJOR: "18" },
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /holds old 16 data/);
  assert.equal(at(r.calls, "pull "), -1);
});

test("TE-21 #2855 pull alone that fails names the phase and starts nothing", () => {
  const r = run(["pull", SHA_NEW], { env: { FAKE_FAIL_PULL: NEW } });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes("ERROR: pull: docker pull"), r.stderr);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-21 #2855 up alone starts the stack of the seven tags with --remove-orphans and pulls nothing", () => {
  const r = run(["up", SHA_NEW]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.calls.includes("compose up -d --remove-orphans"), r.calls.join("\n"));
  assert.deepEqual(r.ups, [tagLine(NEWTAGS)]);
  assert.equal(at(r.calls, "pull "), -1);
  assert.equal(at(r.calls, "df -Pk"), -1);
});

test("TE-21 #2855 up alone that fails names the phase", () => {
  const r = run(["up", SHA_NEW], { env: { FAKE_FAIL_UP: NEW } });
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
  const r = run(["wait", SHA_NEW], { env: { FAKE_UNHEALTHY: "api" } });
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

test("TE-22 jobs without KEYCLOAK_BEFORE run the master realm job, the keycloak-mcp job and the realm settings job, with the seven tags", () => {
  const r = run(["jobs", SHA_NEW]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("== master realm (brute-force protection, #758) =="), r.stdout);
  assert.ok(r.stdout.includes("== keycloak-mcp (MCP readiness, US-KI-07) =="), r.stdout);
  assert.ok(
    r.stdout.includes("== realm settings (pflanzendex-realm.json, US-QS-32, #2881) =="),
    r.stdout,
  );
  assert.ok(r.calls.includes("compose run --rm keycloak-mcp"), r.calls.join("\n"));
  assert.ok(r.calls.includes("compose run --rm keycloak-realm"), r.calls.join("\n"));
  assert.equal(r.runs[0], tagLine(NEWTAGS));
  assert.equal(at(r.calls, "compose pull"), -1);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-22 jobs skip the three keycloak jobs when the keycloak container is the one before and the realm is unchanged", () => {
  const r = run(["jobs", SHA_NEW], {
    containers: OLD_RUN,
    env: { KEYCLOAK_BEFORE: "cid-keycloak" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("jobs: skipped: keycloak and realm unchanged"), r.stdout);
  assert.ok(
    r.calls.includes("compose run --rm keycloak-realm node /realm/job.mjs check"),
    r.calls.join("\n"),
  );
  assert.equal(at(r.calls, "compose run --rm keycloak-mcp"), -1);
  assert.ok(!r.calls.includes("compose run --rm keycloak-realm"), r.calls.join("\n"));
});

test("TE-22 jobs run when the keycloak container differs from the one before (it was recreated)", () => {
  const r = run(["jobs", SHA_NEW], {
    containers: OLD_RUN,
    env: { KEYCLOAK_BEFORE: "cid-keycloak-previous" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes("skipped"), r.stdout);
  assert.ok(r.calls.includes("compose run --rm keycloak-mcp"), r.calls.join("\n"));
  assert.ok(r.calls.includes("compose run --rm keycloak-realm"), r.calls.join("\n"));
});

test("TE-22 jobs run when the realm differs from pflanzendex-realm.json, even if keycloak is the same container", () => {
  const r = run(["jobs", SHA_NEW], {
    containers: OLD_RUN,
    env: { KEYCLOAK_BEFORE: "cid-keycloak", FAKE_FAIL_CHECK: NEW },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(
    r.stdout.includes("the realm differs from pflanzendex-realm.json: the keycloak jobs run"),
    r.stdout,
  );
  assert.ok(r.calls.includes("compose run --rm keycloak-mcp"), r.calls.join("\n"));
});

test("TE-22 a deploy that does not recreate keycloak skips the keycloak jobs; a deploy that recreates it runs them", () => {
  const skipped = run(["deploy", SHA_NEW], { containers: OLD_RUN });
  assert.equal(skipped.status, 0, skipped.stderr);
  assert.ok(skipped.stdout.includes("jobs: skipped: keycloak and realm unchanged"), skipped.stdout);
  assert.equal(at(skipped.calls, "compose run --rm keycloak-mcp"), -1);

  const recreated = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_RECREATE: "keycloak" },
  });
  assert.equal(recreated.status, 0, recreated.stderr);
  assert.ok(!recreated.stdout.includes("skipped"), recreated.stdout);
  assert.ok(recreated.calls.includes("compose run --rm keycloak-mcp"), recreated.calls.join("\n"));
});

const REALM_CHECK = "compose run --rm keycloak-realm node /realm/job.mjs check";

test("TE-23 a deploy that finds the keycloak and the realm unchanged reads the realm once: the jobs check, the smoke phase does not read it back", () => {
  const r = run(["deploy", SHA_NEW], { containers: OLD_RUN });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.calls.filter((c) => c === REALM_CHECK).length, 1, r.calls.join("\n"));
  assert.ok(
    r.stdout.includes(
      "realm settings: checked unchanged by the jobs phase, no second read back (TE-23, #3219)",
    ),
    r.stdout,
  );
  assert.ok(!r.stdout.includes("== realm settings read back"), r.stdout);
});

test("TE-23 a keycloak recreated by the deploy runs the jobs, and the smoke phase reads the realm back (the read back is not skipped)", () => {
  const r = run(["deploy", SHA_NEW], { containers: OLD_RUN, env: { FAKE_RECREATE: "keycloak" } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.calls.includes("compose run --rm keycloak-mcp"), r.calls.join("\n"));
  assert.equal(r.calls.filter((c) => c === REALM_CHECK).length, 1, r.calls.join("\n"));
  assert.ok(r.stdout.includes("== realm settings read back (US-QS-32, #2881) =="), r.stdout);
  assert.ok(!r.stdout.includes("no second read back"), r.stdout);
});

test("TE-23 jobs writes realm-checked=yes only when it skips, so the smoke step reads the realm back after a changed realm", () => {
  const skipped = run(["jobs", SHA_NEW], {
    containers: OLD_RUN,
    env: { KEYCLOAK_BEFORE: "cid-keycloak" },
  });
  assert.equal(skipped.status, 0, skipped.stderr);
  assert.equal(skipped.githubOutput, "realm-checked=yes\n");
  const changed = run(["jobs", SHA_NEW], {
    containers: OLD_RUN,
    env: { KEYCLOAK_BEFORE: "cid-keycloak", FAKE_FAIL_CHECK: NEW },
  });
  assert.equal(changed.status, 0, changed.stderr);
  assert.ok(
    changed.stdout.includes(
      "jobs: the realm differs from pflanzendex-realm.json: the keycloak jobs run",
    ),
    changed.stdout,
  );
  assert.equal(changed.githubOutput, "");
});

test("TE-23 smoke with REALM_CHECKED=yes (passed by the workflow after a skipped jobs phase) checks the api and skips the realm read back; without it the read back runs", () => {
  const skipped = run(["smoke", SHA_NEW], {
    images: stackRefs(NEWTAGS),
    env: { REALM_CHECKED: "yes" },
  });
  assert.equal(skipped.status, 0, skipped.stderr);
  assert.ok(skipped.stdout.includes(`Smoke ok: ${version(NEW)}`), skipped.stdout);
  assert.equal(skipped.calls.includes(REALM_CHECK), false, skipped.calls.join("\n"));
  const read = run(["smoke", SHA_NEW], { images: stackRefs(NEWTAGS), env: { REALM_CHECKED: "" } });
  assert.equal(read.status, 0, read.stderr);
  assert.ok(read.calls.includes(REALM_CHECK), read.calls.join("\n"));
});

test("TE-23 a rollback in the same process whose jobs phase recreates keycloak reads the realm back: the flag of the first pass does not skip it", () => {
  // The first pass finds keycloak and the realm unchanged (the flag is set), its smoke fails, the rollback recreates keycloak.
  const r = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_FAIL_SMOKE: version(NEW), FAKE_RECREATE: "keycloak", FAKE_RECREATE_TAG: OLD },
  });
  assert.equal(r.status, 1, r.stderr);
  assert.ok(r.stderr.includes("ROLLBACK ok"), r.stderr);
  assert.equal(r.calls.filter((c) => c === REALM_CHECK).length, 2, r.calls.join("\n"));
  assert.ok(r.stdout.includes("== realm settings read back (US-QS-32, #2881) =="), r.stdout);
  assert.ok(!r.stdout.includes("no second read back"), r.stdout);
});

test("TE-21 #2855 jobs alone whose keycloak-mcp job fails names the job and exits 1", () => {
  const r = run(["jobs", SHA_NEW], { env: { FAKE_FAIL_MCP: NEW } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERROR: keycloak-mcp failed/);
});

test("US-QS-32, #2881 jobs alone whose realm settings job fails names it and exits 1", () => {
  const r = run(["jobs", SHA_NEW], { env: { FAKE_FAIL_REALM: NEW } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERROR: realm settings failed/);
});

test("TE-21 #2855 smoke alone prints the version it checked and writes version to GITHUB_OUTPUT", () => {
  const r = run(["smoke", SHA_NEW], { images: stackRefs(NEWTAGS) });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`Smoke ok: ${version(NEW)}`), r.stdout);
  assert.equal(r.githubOutput, `version=${version(NEW)}\n`);
  assert.equal(at(r.calls, "compose pull"), -1);
});

test("US-QS-32, #2881 smoke alone reads the realm settings back in check mode after the smoke test", () => {
  const r = run(["smoke", SHA_NEW], { images: stackRefs(NEWTAGS) });
  assert.equal(r.status, 0, r.stderr);
  const check = "compose run --rm keycloak-realm node /realm/job.mjs check";
  assert.ok(r.calls.includes(check), r.calls.join("\n"));
  assert.ok(at(r.calls, "SMOKE ") < r.calls.indexOf(check), r.calls.join("\n"));
  assert.ok(r.stdout.includes("== realm settings read back (US-QS-32, #2881) =="), r.stdout);
});

test("TE-21 #2855 smoke alone that fails names the phase and writes no version", () => {
  const r = run(["smoke", SHA_NEW], {
    images: stackRefs(NEWTAGS),
    env: { FAKE_FAIL_SMOKE: version(NEW) },
  });
  assert.equal(r.status, 1);
  assert.ok(
    r.stderr.includes(`ERROR: smoke: the smoke test of the api image ${NEW} failed`),
    r.stderr,
  );
  assert.equal(r.githubOutput, "");
});

test("US-QS-32, #2881 smoke alone whose realm read-back differs fails and writes no version (P-10)", () => {
  const r = run(["smoke", SHA_NEW], { images: stackRefs(NEWTAGS), env: { FAKE_FAIL_CHECK: NEW } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERROR: realm settings differ from pflanzendex-realm\.json/);
  assert.ok(!r.stdout.includes("Smoke ok"), r.stdout);
  assert.equal(r.githubOutput, "");
});

test("TE-22 prune alone keeps the new and the previous set, retires the interim images and reports the deploy ok", () => {
  const images = [
    ...stackRefs(NEWTAGS),
    ...stackRefs(OLDTAGS),
    refOf("api", OLDER),
    "pflanzendex-api:latest",
  ];
  const r = run(["prune", SHA_NEW, OLD_SET], { images });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`Deploy ok: ${version(NEW)} (${SHA_NEW})`), r.stdout);
  assert.ok(r.calls.includes(`image rm ${refOf("api", OLDER)}`));
  assert.ok(r.calls.includes("image rm pflanzendex-api:latest"));
  for (const kept of [...stackRefs(NEWTAGS), ...stackRefs(OLDTAGS)]) {
    assert.ok(!r.calls.includes(`image rm ${kept}`), `removed ${kept}`);
  }
  assert.equal(at(r.calls, "compose pull"), -1);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("TE-22 prune with an empty previous set keeps only the new set", () => {
  const r = run(["prune", SHA_NEW, ""], { images: [...stackRefs(NEWTAGS), ...stackRefs(OLDTAGS)] });
  assert.equal(r.status, 0, r.stderr);
  for (const ref of stackRefs(OLDTAGS)) assert.ok(r.calls.includes(`image rm ${ref}`), ref);
  for (const ref of stackRefs(NEWTAGS)) assert.ok(!r.calls.includes(`image rm ${ref}`), ref);
});

test("TE-23 #2855 prune alone keeps an image in use, names it and still exits 0", () => {
  const r = run(["prune", SHA_NEW, OLD_SET], {
    env: { FAKE_IN_USE: refOf("api", OLDER) },
    images: [refOf("api", NEW), refOf("api", OLDER)],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stderr.includes(`kept image ${refOf("api", OLDER)}`), r.stderr);
});

test("TE-23 prune: an image that cannot be removed while no container uses it turns the run red, and the deploy is still reported first", () => {
  const r = run(["prune", SHA_NEW, OLD_SET], {
    env: { FAKE_RM_FAIL: refOf("api", OLDER) },
    images: [refOf("api", NEW), refOf("api", OLDER)],
  });
  assert.equal(r.status, 1);
  assert.ok(
    r.stderr.includes(
      `ERROR: prune: image ${refOf("api", OLDER)} could not be removed and no container uses it`,
    ),
    r.stderr,
  );
  assert.ok(r.stdout.includes(`Deploy ok: ${version(NEW)} (${SHA_NEW})`), r.stdout);
  assert.ok(!r.stderr.includes("ROLLBACK"), r.stderr);
});

test("TE-23 prune: the dangling images that cannot be pruned turn the run red, and the deploy is still reported first", () => {
  const r = run(["prune", SHA_NEW, OLD_SET], {
    env: { FAKE_PRUNE_FAIL: "1" },
    images: [refOf("api", NEW)],
  });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes("ERROR: prune: the dangling images were not pruned"), r.stderr);
  assert.ok(r.stdout.includes(`Deploy ok: ${version(NEW)} (${SHA_NEW})`), r.stdout);
});

test("TE-23 prune: an image removed without trouble and a clean prune exit 0 and print no error", () => {
  const r = run(["prune", SHA_NEW, OLD_SET], { images: [refOf("api", NEW), refOf("api", OLDER)] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "");
  assert.ok(r.calls.includes(`image rm ${refOf("api", OLDER)}`), r.calls.join("\n"));
});

test("TE-22 rollback alone starts the previous set to smoke, prunes down to it and exits 0", () => {
  const r = run(["rollback", SHA_NEW, OLD_SET], {
    images: [...stackRefs(NEWTAGS), ...stackRefs(OLDTAGS)],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stderr.includes(`ROLLBACK ok: back to ${version(OLD)} (${OLD_SET})`), r.stderr);
  assert.deepEqual(r.ups, [tagLine(OLDTAGS)]);
  for (const ref of stackRefs(NEWTAGS)) assert.ok(r.calls.includes(`image rm ${ref}`), ref);
  for (const ref of stackRefs(OLDTAGS)) assert.ok(!r.calls.includes(`image rm ${ref}`), ref);
});

test("TE-21 #2855 rollback without a previous set fails and touches nothing", () => {
  const r = run(["rollback", SHA_NEW], { images: stackRefs(NEWTAGS) });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no previous GHCR version; the interim local images are not restored/);
  assert.equal(at(r.calls, "pull "), -1);
  assert.equal(at(r.calls, "image rm"), -1);
});

test("TE-21 #2855 rollback alone whose old set does not come up prints ROLLBACK FAILED, exits 1 and removes no image", () => {
  const r = run(["rollback", SHA_NEW, OLD_SET], {
    env: { FAKE_FAIL_UP: OLD },
    images: [...stackRefs(NEWTAGS), ...stackRefs(OLDTAGS)],
  });
  assert.equal(r.status, 1);
  assert.ok(
    r.stderr.includes(`ROLLBACK FAILED: back to ${OLD_SET} did not come up (phase up)`),
    r.stderr,
  );
  assert.equal(at(r.calls, "image rm"), -1);
});

test("TE-22 rollback refuses a previous set that names no image of this stack, or a pair without a tag, before any change", () => {
  for (const set of ["api", "unknown=h-x", "api=bad tag"]) {
    const r = run(["rollback", SHA_NEW, set], { images: stackRefs(NEWTAGS) });
    assert.equal(r.status, 2, set);
    assert.deepEqual(r.calls, [], set);
  }
});

test("TE-22 the steps of the workflow in order, all green, end with the prune that reports the deploy ok and the outputs of each step", () => {
  const images = [...stackRefs(NEWTAGS), ...stackRefs(OLDTAGS), refOf("api", OLDER)];
  const dir = newRunDir();
  const env = { FAKE_RECREATE: "keycloak" };
  const pre = run(["preflight", SHA_NEW], { env, dir, containers: OLD_RUN, images });
  assert.equal(pre.status, 0, pre.stderr);
  const keycloakBefore = /^keycloak-before=(.*)$/m.exec(pre.githubOutput)[1];
  assert.equal(keycloakBefore, "cid-keycloak");
  for (const args of [
    ["pull", SHA_NEW],
    ["up", SHA_NEW],
    ["wait", SHA_NEW],
  ]) {
    const r = run(args, { env, dir });
    assert.equal(r.status, 0, `${args[0]}: ${r.stderr}`);
  }
  const jobs = run(["jobs", SHA_NEW], { env: { ...env, KEYCLOAK_BEFORE: keycloakBefore }, dir });
  assert.equal(jobs.status, 0, jobs.stderr);
  const smoke = run(["smoke", SHA_NEW], { env, dir });
  assert.equal(smoke.status, 0, smoke.stderr);
  const last = run(["prune", SHA_NEW, OLD_SET], { env, dir });
  assert.equal(last.status, 0, last.stderr);
  assert.ok(last.stdout.includes(`Deploy ok: ${version(NEW)} (${SHA_NEW})`), last.stdout);
  assert.match(last.githubOutput, /^previous=api=/m);
  assert.match(last.githubOutput, /^keycloak-before=cid-keycloak$/m);
  assert.match(last.githubOutput, /^host-api=unchanged$/m);
  assert.ok(last.githubOutput.split("\n").includes(`version=${version(NEW)}`));
  assert.ok(last.calls.includes(`image rm ${refOf("api", OLDER)}`));
});

test("TE-22 the steps of a run whose up fails: the rollback takes the previous set from preflight, and nothing is pruned before it", () => {
  const dir = newRunDir();
  const env = { FAKE_FAIL_UP: NEW };
  const pre = run(["preflight", SHA_NEW], {
    env,
    dir,
    containers: OLD_RUN,
    images: stackRefs(NEWTAGS),
  });
  assert.equal(pre.status, 0, pre.stderr);
  const previous = /^previous=(.*)$/m.exec(pre.githubOutput)[1];
  assert.equal(previous, OLD_SET);
  assert.equal(run(["pull", SHA_NEW], { env, dir }).status, 0);
  const up = run(["up", SHA_NEW], { env, dir });
  assert.equal(up.status, 1);
  assert.equal(at(up.calls, "image rm"), -1, up.calls.join("\n"));
  assert.equal(at(up.calls, "image prune"), -1, up.calls.join("\n"));
  const rollback = run(["rollback", SHA_NEW, previous], { env, dir });
  assert.equal(rollback.status, 0, rollback.stderr);
  assert.ok(
    rollback.stderr.includes(`ROLLBACK ok: back to ${version(OLD)} (${OLD_SET})`),
    rollback.stderr,
  );
});

test("TE-21 #2855 a failed step of deploy names its phase and rolls back: pull, up, wait, jobs and smoke", () => {
  const failures = {
    pull: { FAKE_FAIL_PULL: NEW },
    up: { FAKE_FAIL_UP: NEW },
    wait: { FAKE_UNHEALTHY: "api", FAKE_UNHEALTHY_TAG: NEW },
    jobs: { FAKE_FAIL_MCP: NEW, FAKE_RECREATE: "keycloak" },
    smoke: { FAKE_FAIL_SMOKE: version(NEW) },
  };
  for (const [phase, failure] of Object.entries(failures)) {
    const r = run(["deploy", SHA_NEW], { containers: OLD_RUN, env: failure });
    assert.equal(r.status, 1, phase);
    assert.ok(
      r.stderr.includes(`ERROR: deploy of ${SHA_NEW} failed (phase ${phase})`),
      `${phase}: ${r.stderr}`,
    );
    assert.ok(r.stderr.includes("ROLLBACK ok"), `${phase}: ${r.stderr}`);
  }
});

// The move to a newer PostgreSQL major (US-DEV-07, issue 3388). The move itself runs against real servers in
// app/config/deploy/scripts/restore/upgrade-test.sh; here a stub stands for it.
const OLDER_DATA = { FAKE_VOLUME: "present", FAKE_VOLUME_STATE: "new 18", FAKE_PG_MAJOR: "20" };
const WITH_DB = [...OLD_RUN, ["db", "postgres:18.6-alpine3.24@sha256:abc"]];

test("US-DEV-07 #3388 a deploy with a newer PostgreSQL major moves the data after the pull and before the start", () => {
  const r = run(["deploy", SHA_NEW], { containers: WITH_DB, env: OLDER_DATA });
  assert.equal(r.status, 0, r.stderr);
  const upgrade = r.calls.indexOf("DB-UPGRADE 18 20");
  assert.ok(upgrade > at(r.calls, pullOf("api", NEW)), r.calls.join("\n"));
  assert.ok(upgrade < at(r.calls, "compose up"), r.calls.join("\n"));
});

test("US-DEV-07 #3388 the upgrade phase does nothing for a new host and for data of the same major, and refuses a downgrade", () => {
  for (const state of ["empty", "new 20"]) {
    const r = run(["upgrade", SHA_NEW], { env: { ...OLDER_DATA, FAKE_VOLUME_STATE: state } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /upgrade: nothing to do/);
    assert.equal(at(r.calls, "DB-UPGRADE"), -1, state);
  }
  const newer = run(["upgrade", SHA_NEW], { env: { ...OLDER_DATA, FAKE_VOLUME_STATE: "new 21" } });
  assert.equal(newer.status, 1);
  assert.match(newer.stderr, /holds new 21 data, but this deploy starts postgres:20/);
  assert.equal(at(newer.calls, "DB-UPGRADE"), -1);
});

test("US-DEV-07 #3388 up never starts a newer PostgreSQL beside older data (P-10)", () => {
  const r = run(["up", SHA_NEW], { containers: WITH_DB, env: OLDER_DATA });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the phase upgrade must run first; nothing was started/);
  assert.equal(at(r.calls, "compose up"), -1);
});

test("US-DEV-07 #3388 a failure before the data moved starts the previous containers again and never runs compose up", () => {
  const failures = { pull: { FAKE_FAIL_PULL: NEW }, upgrade: { FAKE_FAIL_UPGRADE: "1" } };
  for (const [phase, failure] of Object.entries(failures)) {
    const r = run(["deploy", SHA_NEW], {
      containers: WITH_DB,
      images: stackRefs(OLDTAGS),
      env: { ...OLDER_DATA, ...failure },
    });
    assert.equal(r.status, 1, phase);
    assert.ok(r.stderr.includes(`failed (phase ${phase})`), r.stderr);
    assert.ok(r.stderr.includes(`ROLLBACK ok: back to ${version(OLD)}`), r.stderr);
    assert.deepEqual(
      r.calls.filter((c) => c.startsWith("start ")),
      ["start cid-db", "start cid-keycloak", "start cid-api"],
      phase,
    );
    // `compose run` could replace the old PostgreSQL too.
    for (const change of ["compose up", "compose run"])
      assert.equal(at(r.calls, change), -1, `${phase}: ${change}`);
  }
});

test("US-DEV-07 #3388 a failure after the data moved rolls back to the previous images on the new PostgreSQL", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: WITH_DB,
    env: { ...OLDER_DATA, FAKE_FAIL_UP: NEW },
  });
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes(`ROLLBACK ok: back to ${version(OLD)}`), r.stderr);
  assert.equal(r.calls.filter((c) => c.startsWith("DB-UPGRADE")).length, 1);
  assert.equal(r.ups.at(-1), tagLine(OLDTAGS));
});

test("TE-23 #2855 a failed check-host in deploy names its phase, changes nothing and rolls back to nothing", () => {
  const r = run(["deploy", SHA_NEW], { containers: OLD_RUN, env: { FAKE_FREE_KB: "1000" } });
  assert.equal(r.status, 1);
  assert.ok(
    r.stderr.includes(`ERROR: deploy of ${SHA_NEW} failed (phase check-host); nothing was changed`),
    r.stderr,
  );
  assert.equal(at(r.calls, "compose up"), -1);
  assert.equal(at(r.calls, "image rm"), -1);
  assert.ok(!r.stderr.includes("ROLLBACK"), r.stderr);
});

test("TE-23 a failed prune in deploy turns the run red, prints the deploy as live first, and starts no rollback", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_PRUNE_FAIL: "1" },
  });
  assert.equal(r.status, 1);
  assert.ok(r.stdout.includes(`Deploy ok: ${version(NEW)} (${SHA_NEW})`), r.stdout);
  assert.ok(
    r.stderr.includes(
      `ERROR: prune of ${SHA_NEW} failed (see above). The deploy is live; no rollback was started.`,
    ),
    r.stderr,
  );
  assert.equal(r.ups.length, 1, r.ups.join("\n"));
  assert.ok(!r.stderr.includes("ROLLBACK"), r.stderr);
  assert.ok(at(r.calls, "SMOKE ") >= 0, r.calls.join("\n"));
});

test("TE-23 a deploy whose prune only meets an image in use exits 0, because an image in use is no failure", () => {
  const r = run(["deploy", SHA_NEW], {
    containers: OLD_RUN,
    env: { FAKE_IN_USE: refOf("api", OLDER) },
    images: [refOf("api", OLDER)],
  });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`Deploy ok: ${version(NEW)} (${SHA_NEW})`), r.stdout);
});

test("TE-21 #2855 reset alone stops the api and drops and creates the app database, without a free-space check or a pull", () => {
  const r = run(["reset"]);
  assert.equal(r.status, 0, r.stderr);
  const stop = at(r.calls, "compose stop api");
  const drop = at(r.calls, "compose exec -T db");
  assert.ok(stop >= 0 && stop < drop, r.calls.join("\n"));
  assert.equal(at(r.calls, "df -Pk"), -1);
  assert.equal(at(r.calls, "pull "), -1);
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
    ["prune", SHA_NEW, OLD_SET, "extra"],
    ["rollback"],
    ["rollback", SHA_NEW, "abc"],
    ["reset", SHA_NEW],
  ];
  for (const args of cases) {
    const r = run(args, { containers: OLD_RUN });
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.deepEqual(r.calls, [], JSON.stringify(args));
  }
});

test("TE-21 #2855 in GitHub Actions each part of a phase is a log group that closes even when it fails; elsewhere it is a plain line", () => {
  const actions = run(["check-host"], { env: { GITHUB_ACTIONS: "true" } });
  assert.equal(actions.status, 0, actions.stderr);
  assert.ok(
    actions.stdout.includes("::group::check-host (engine, free space, database volume)"),
    actions.stdout,
  );
  assert.equal(actions.stdout.split("::endgroup::").length - 1, 1, actions.stdout);
  assert.ok(!actions.stdout.includes("== check-host"), actions.stdout);
  const failing = run(["wait", SHA_NEW], {
    env: { GITHUB_ACTIONS: "true", FAKE_UNHEALTHY: "api" },
  });
  assert.equal(failing.status, 1);
  assert.ok(failing.stdout.includes("::group::api healthy"), failing.stdout);
  assert.ok(failing.stdout.includes("::endgroup::"), failing.stdout);
  const plain = run(["check-host"]);
  assert.ok(
    plain.stdout.includes("== check-host (engine, free space, database volume) =="),
    plain.stdout,
  );
  assert.ok(!plain.stdout.includes("::group::"), plain.stdout);
  assert.ok(!plain.stdout.includes("::endgroup::"), plain.stdout);
});
