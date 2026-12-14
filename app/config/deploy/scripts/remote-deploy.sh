#!/usr/bin/env bash
# Deploy of one environment from the CI runner (TE-21, #2832, replaces deploy.sh). `docker compose` runs on the runner
# against the host's Docker daemon (DOCKER_HOST=ssh://deploy@<host>, set by the Deploy workflow). The host has no checkout,
# no script and no .env: the images come from GHCR (ghcr.io/pflanzendex/pflanzendex-<name>:<full commit SHA>), the settings
# come from the environment of the run or from DEPLOY_ENV_FILE (compose-env.sh writes it; sourced here with set -a).
#
# The phases are subcommands (#2855), one step each in the Deploy workflow, so the run page shows each phase, its duration
# and its result while it runs. The output goes live to the log (no redirect); a part of a phase is a `::group::` in GitHub
# Actions (a plain `== name ==` line elsewhere). A failed step turns the run red, and the step `rollback` (if: failure())
# starts the version that ran before. The phases in the order of the workflow, in app/config/deploy on the runner:
#   scripts/remote-deploy.sh preflight <full-sha>            the running version (read before reset stops the api), the free
#                                                            space and the database volume; prints previous=<tag> and, with
#                                                            GITHUB_OUTPUT set, appends it there (empty when nothing runs)
#   scripts/remote-deploy.sh reset                           test only (reset-db): stop the api, drop and create the app database
#   scripts/remote-deploy.sh pull <full-sha>                 the database volume check, then the pull of the images of <sha>
#   scripts/remote-deploy.sh up <full-sha>                   compose up -d --remove-orphans (the one-shot migrate runs inside)
#   scripts/remote-deploy.sh wait <full-sha>                 api and keycloak healthy, the realm pflanzendex answers 200
#   scripts/remote-deploy.sh jobs <full-sha>                 the master realm job (brute-force protection, #758), the keycloak-mcp
#                                                            job, the realm settings of pflanzendex-realm.json (US-QS-32, #2881)
#   scripts/remote-deploy.sh smoke <full-sha>                the smoke test through the public names, then the realm settings read
#                                                            back in check mode (a difference fails); prints the version and
#                                                            appends version=<v> to GITHUB_OUTPUT when set
#   scripts/remote-deploy.sh prune <full-sha> [previous]     only after a green smoke test: keeps <sha> and previous, retires the
#                                                            interim images of the first host; never fails
#   scripts/remote-deploy.sh rollback <failed-sha> [previous] starts previous with pull to smoke and prunes down to it: exit 0 when
#                                                            it is live again, exit 1 otherwise (the failed phase already failed the run)
# One process for a laptop or a recovery by hand (FR-QG-01):
#   scripts/remote-deploy.sh all <full-sha>                  (alias deploy) every phase above in order; a failed phase after the
#                                                            preflight rolls back and exits 1
#   scripts/remote-deploy.sh reset-db <full-sha>             test only: all, with the reset after the preflight
#   scripts/remote-deploy.sh keycloak-mcp                    the MCP realm job on the running version, nothing else
# Environment: COMPOSE_FILE and DEPLOY_ENV (the Deploy workflow sets them), APP_URL, AUTH_URL, the other settings of
# .env.example. Optional: DEPLOY_ENV_FILE, MIN_FREE_MB (default 1536: free space on the host's Docker root before a pull),
# DOCKER_ROOT_DIR (default /var/lib/docker on the host), IMAGE_TAG (set per phase; reset takes it from the run). Test hooks:
# REMOTE_SMOKE_CMD (default scripts/smoke.sh).
# Pruning: after a success or a successful rollback, every ghcr.io/pflanzendex/pflanzendex-* image whose tag is not kept
# is removed, then the dangling images (`image prune -f`, never `-a`). Volumes and foreign images are never touched.
# After a green deploy (never before it), the interim local images pflanzendex-<name>:latest of the first host go too,
# by exact name and only when present (retire_interim_images).
# Exit 0 = done, 1 = failed (also after a rollback), 2 = usage error. Migrations stay forward-only: a rollback does not undo them.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

image_prefix="ghcr.io/pflanzendex/pflanzendex-"
min_free_mb="${MIN_FREE_MB:-1536}"
docker_root="${DOCKER_ROOT_DIR:-/var/lib/docker}"
# The pinned alpine image of the host-side checks (free space, database volume); the same digest as before (TE-03).
alpine_image="alpine:3.25.0@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc"
deployed_version=""
# The running version that preflight reads: the rollback target of the same process (`all`).
previous_tag=""

fail() {
  echo "ERROR: remote-deploy: $1" >&2
  exit 1
}

usage() {
  cat >&2 << 'EOF'
usage: remote-deploy.sh <task> [arguments]
  all <full-sha> | deploy <full-sha>       every phase in one process; a failed phase rolls back, exit 1
  reset-db <full-sha>                      test only: all, with the app database emptied after the preflight
  preflight <full-sha>                     running version, free space, database volume; prints previous=<tag>
  reset                                    test only: stop the api, drop and create the app database
  pull|up|wait|jobs|smoke <full-sha>       one phase each (the Deploy workflow runs them as steps)
  prune <full-sha> [previous]              keep these tags, retire the interim images; never fails
  rollback <failed-sha> [previous]         start previous with pull to smoke, prune down to it
  keycloak-mcp                             the MCP realm job on the running version
EOF
  exit 2
}

# A full commit SHA (40 lowercase hex): the tag of every image of a deploy.
check_sha() {
  if ! [[ "$1" =~ ^[0-9a-f]{40}$ ]]; then
    echo "remote-deploy: the version must be a full commit SHA (40 lowercase hex characters), got: ${1:0:64}" >&2
    exit 2
  fi
}

# The previous version of a rollback may be empty (no GHCR version ran before); when it is named, it is a full SHA too.
check_optional_sha() {
  if [ -n "$1" ]; then check_sha "$1"; fi
}

# The settings of the run: the file of DEPLOY_ENV_FILE (compose-env.sh) is sourced with set -a, so every value is exported.
load_env() {
  if [ -n "${DEPLOY_ENV_FILE:-}" ]; then
    [ -f "$DEPLOY_ENV_FILE" ] || fail "DEPLOY_ENV_FILE names no file: $DEPLOY_ENV_FILE"
    set -a
    # shellcheck source=/dev/null
    . "$DEPLOY_ENV_FILE" || { set +a; fail "DEPLOY_ENV_FILE cannot be read"; }
    set +a
  fi
  [ -n "${COMPOSE_FILE:-}" ] || fail "COMPOSE_FILE is missing (the Deploy workflow sets the overlays of the environment)"
  [ -n "${DEPLOY_ENV:-}" ] || fail "DEPLOY_ENV is missing (test or prod)"
  [ -n "${APP_URL:-}" ] || fail "APP_URL is missing (the public address of the app, the smoke test reads it)"
  [[ "$min_free_mb" =~ ^[0-9]+$ ]] || fail "MIN_FREE_MB must be a whole number of megabytes"
}

# Prints the tag of the api image that the running api container runs: a full commit SHA of a GHCR api image. Nothing on a
# first deploy. Any other image is no version this script can roll back to (the interim local pflanzendex-api:latest of the
# first host, a release tag, another registry): it is named on stderr, nothing is printed.
current_tag() {
  local id image tag
  id="$(docker compose ps -q api)" || return 1
  if [ -z "$id" ]; then return 0; fi
  image="$(docker inspect -f '{{.Config.Image}}' "$id")" || return 1
  tag="${image##*:}"
  if [[ "$image" == "${image_prefix}api:"* ]] && [[ "$tag" =~ ^[0-9a-f]{40}$ ]]; then
    printf '%s\n' "$tag"
    return 0
  fi
  echo "remote-deploy: the running api image is $image, not ${image_prefix}api:<full commit SHA>: no previous GHCR version to roll back to" >&2
}

# Refuses a pull when the host has less than MIN_FREE_MB free (the test host is a Raspberry Pi with an SD card). It runs in the
# preflight, before anything changes on the host, so a refusal needs no rollback. The check is a container of the pinned alpine image.
check_free_space() {
  local avail_kb
  avail_kb="$(docker run --rm -v "$docker_root:/docker-root:ro" "$alpine_image" df -Pk /docker-root 2> /dev/null | awk 'NR == 2 { print $4 }')" || avail_kb=""
  case "$avail_kb" in
    '' | *[!0-9]*)
      echo "ERROR: remote-deploy: cannot read the free space of $docker_root on the host; nothing was changed" >&2
      return 1
      ;;
  esac
  if [ "$avail_kb" -lt $((min_free_mb * 1024)) ]; then
    echo "ERROR: remote-deploy: $((avail_kb / 1024)) MB free on the host ($docker_root), $min_free_mb MB needed before a pull; nothing was changed. Remove unused images or enlarge the disk." >&2
    return 1
  fi
  echo "remote-deploy: $((avail_kb / 1024)) MB free on the host, $min_free_mb MB needed"
}

# Refuses to start a PostgreSQL image on a data volume of another major or layout (US-DEV-07, P-10). The official image only
# refuses the old layout (PG_VERSION at the volume root); a 16 image on an 18 volume would start an empty cluster in its own
# data folder and nothing would fail. Layout: up to 16 the data sits at the volume root, from 18 on in <major>/docker.
# Runs before every pull (the pull phase, also for a rollback), and reads the postgres image of the compose files.
check_db_volume() {
  local volume="${COMPOSE_PROJECT_NAME:-pflanzendex}_dbdata" major layout state
  # A new host has no volume yet: nothing to protect.
  docker volume inspect "$volume" > /dev/null 2>&1 || return 0
  # The image is pinned as postgres:<major>.<minor>-alpine<x>@sha256:… (#761); the major ends at the first `.` or `-`.
  major="$(docker compose config --images | sed -n 's/^postgres:\([0-9]*\)[.-].*/\1/p' | head -n 1)"
  if [ -z "$major" ]; then echo "ERROR: no postgres image in the compose file" >&2; return 1; fi
  state="$(docker run --rm -v "$volume:/v:ro" "$alpine_image" sh -c '
    if [ -f /v/PG_VERSION ]; then echo "old $(cat /v/PG_VERSION)"
    elif ls /v/*/docker/PG_VERSION > /dev/null 2>&1; then echo "new $(cat /v/*/docker/PG_VERSION)"
    else echo empty; fi')" || { echo "ERROR: cannot read the database volume $volume" >&2; return 1; }
  layout=old
  if [ "$major" -ge 18 ]; then layout=new; fi
  if [ "$state" = empty ] || [ "$state" = "$layout $major" ]; then return 0; fi
  echo "ERROR: the database volume $volume holds $state data, but this deploy starts postgres:$major ($layout layout). Nothing was started; upgrade or roll back as described in docs/guides/operations/postgres-major-upgrade.md." >&2
  return 1
}

# Runs one part of a phase in a log group: `::group::name` in GitHub Actions, a plain `== name ==` line elsewhere. The part
# keeps its exit status.
part() {
  local name="$1" status
  shift
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::group::$name"; else echo "== $name =="; fi
  "$@"
  status=$?
  if [ "${GITHUB_ACTIONS:-}" = true ]; then echo "::endgroup::"; fi
  return "$status"
}

# Waits until a service reports healthy (every 2 seconds, at most <tries> times).
wait_healthy() {
  local service="$1" tries="$2"
  for _ in $(seq 1 "$tries"); do
    if [ "$(docker compose ps --format '{{.Service}} {{.Health}}' | grep -c "^$service healthy")" = 1 ]; then return 0; fi
    sleep 2
  done
  echo "wait: $service did not become healthy; logs: docker compose logs $service" >&2
  return 1
}

# Waits until the discovery document of the realm answers 200 inside the keycloak container (every 2 seconds, at most <tries>
# times; TE-03, #1002). Keycloak reports healthy about 20 s before the import of a first start has ended, and until then every
# realm URL answers 503. The image has bash, and the probe is bash's /dev/tcp; `timeout` bounds the whole exec.
wait_realm() {
  local realm="$1" tries="$2" path
  path="/realms/$realm/.well-known/openid-configuration"
  for _ in $(seq 1 "$tries"); do
    if timeout 20 docker compose exec -T keycloak bash -c '
      exec 3<>/dev/tcp/127.0.0.1/8080 || exit 1
      printf "GET %s HTTP/1.0\r\nHost: localhost\r\n\r\n" "$1" >&3
      IFS=" " read -r -t 5 _ code _ <&3 || exit 1
      [ "$code" = 200 ]' realm-wait "$path"; then return 0; fi
    sleep 2
  done
  echo "wait: realm $realm did not answer 200 inside keycloak after $tries tries (a first start that failed to import the realm is in its log); logs: docker compose logs keycloak" >&2
  return 1
}

# The version label of the api image of <tag>: the version the image was built with, which the smoke test expects.
image_version() {
  docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "${image_prefix}api:$1"
}

# The smoke test through the public names, from the runner (the host's 127.0.0.1 is not the runner's). The expected version is
# the one the api image was built with (its OCI version label); /health/details is read inside the api container, the proxy
# does not serve it (#759). Sets deployed_version.
smoke() {
  local tag="$1" expected
  expected="$(image_version "$tag")" || return 1
  if [ -z "$expected" ]; then echo "ERROR: the api image of $tag has no version label" >&2; return 1; fi
  SMOKE_DETAILS_CMD="docker compose exec -T api wget -qO- http://127.0.0.1:3000/health/details" \
    ${REMOTE_SMOKE_CMD:-./scripts/smoke.sh} "$APP_URL" "$expected" || return 1
  deployed_version="$expected"
}

# Removes the images of this stack that are not kept: every ghcr.io/pflanzendex/pflanzendex-* tag outside the list of
# arguments (an empty argument keeps nothing), then the dangling images. An image in use (a stopped container) is named and
# kept. Never volumes, never `-a`.
prune() {
  local keep=" " ref tag k
  for k in "$@"; do
    if [ -n "$k" ]; then keep="$keep$k "; fi
  done
  while IFS= read -r ref; do
    case "$ref" in "$image_prefix"* | "") ;; *) continue ;; esac
    [ -n "$ref" ] || continue
    tag="${ref##*:}"
    if [ "$tag" = "<none>" ] || [[ "$keep" == *" $tag "* ]]; then continue; fi
    if docker image rm "$ref" > /dev/null 2>&1; then
      echo "remote-deploy: removed image $ref"
    else
      echo "remote-deploy: kept image $ref (in use or not removable)" >&2
    fi
  done < <(docker images --format '{{.Repository}}:{{.Tag}}')
  if docker image prune -f > /dev/null 2>&1; then echo "remote-deploy: dangling images pruned"; else echo "remote-deploy: dangling images not pruned" >&2; fi
}

# Removes the interim local images of the first host (built there before the GHCR images existed): the exact names with the
# tag latest, and only those present. Called after a green deploy only. A name still in use (a stopped container) is kept.
retire_interim_images() {
  local name
  for name in pflanzendex-api pflanzendex-migrate pflanzendex-object-store-bucket pflanzendex-proxy pflanzendex-web; do
    if ! docker image inspect "$name:latest" > /dev/null 2>&1; then continue; fi
    if docker image rm "$name:latest" > /dev/null 2>&1; then
      echo "remote-deploy: removed interim image $name:latest"
    else
      echo "remote-deploy: kept interim image $name:latest (in use or not removable)" >&2
    fi
  done
  return 0
}

# Phase preflight: the running version, the free space and the database volume of the new tag. Changes nothing on the host.
# Sets previous_tag; prints previous=<tag> and appends it to GITHUB_OUTPUT when that is set (an empty value on a first host).
preflight_phase() {
  local sha="$1"
  export IMAGE_TAG="$sha"
  if ! previous_tag="$(current_tag)"; then
    echo "ERROR: preflight: cannot read the running version (docker compose ps or inspect failed); nothing was changed" >&2
    return 1
  fi
  part "free space" check_free_space || return 1
  part "database volume" check_db_volume || return 1
  echo "previous=$previous_tag"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "previous=$previous_tag" >> "$GITHUB_OUTPUT"; fi
}

# Phase reset (reset-db, test only; issue 2519): the api stops, the app database is dropped and created again. No pull.
reset_phase() {
  docker compose stop api || { echo "ERROR: reset: stopping the api failed" >&2; return 1; }
  docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -c "drop database \"$POSTGRES_DB\" with (force)" -c "create database \"$POSTGRES_DB\""' \
    || { echo "ERROR: reset: dropping and creating the app database failed; nothing was deployed" >&2; return 1; }
}

# Phase pull: the database volume check (before any pull), then the pull of the images of <sha>.
pull_phase() {
  local sha="$1"
  export IMAGE_TAG="$sha"
  echo "remote-deploy: starting $sha"
  check_db_volume || return 1
  docker compose pull || { echo "ERROR: pull: docker compose pull failed for $sha" >&2; return 1; }
}

# Phase up: the stack starts. The one-shot migrate runs inside; a failing migration fails the phase.
up_phase() {
  export IMAGE_TAG="$1"
  docker compose up -d --remove-orphans || { echo "ERROR: up: compose up failed (build, migration or start); logs: docker compose logs migrate" >&2; return 1; }
}

# Phase wait: api, keycloak and the realm pflanzendex answer, one log group each.
wait_phase() {
  export IMAGE_TAG="$1"
  part "api healthy" wait_healthy api 30 || return 1
  # The sign-in service starts slowly on a small host (the first start imports the realm), hence the longer wait.
  part "keycloak healthy" wait_healthy keycloak 90 || return 1
  # The import of a first start ends about 20 s after keycloak is healthy (TE-03, #1002): the realm wait comes before the jobs.
  part "realm pflanzendex answers 200" wait_realm pflanzendex 60 || return 1
}

# The MCP realm job of the running stack (US-KI-07; idempotent). The script is the one of the image that runs.
run_keycloak_mcp() {
  docker compose run --rm keycloak-mcp || { echo "ERROR: keycloak-mcp failed; see its output above" >&2; return 1; }
}

# The realm settings job of the running stack (US-QS-32, #2881): applies pflanzendex-realm.json to the realm; idempotent.
run_realm_settings() {
  docker compose run --rm keycloak-realm || { echo "ERROR: realm settings failed; see its output above" >&2; return 1; }
}

# The read back of the realm settings after the smoke test (US-QS-32, #2881): the check mode of the same job; any difference fails.
check_realm_settings() {
  docker compose run --rm keycloak-realm node /realm/job.mjs check || {
    echo "ERROR: realm settings differ from pflanzendex-realm.json; see the output above" >&2
    return 1
  }
}

# Phase jobs: the master realm job (brute-force protection, #758; idempotent after the admin handover), the MCP job, then the
# realm settings job (US-QS-32, #2881).
jobs_phase() {
  export IMAGE_TAG="$1"
  part "master realm (brute-force protection, #758)" ./keycloak/master-realm.sh || return 1
  part "keycloak-mcp (MCP readiness, US-KI-07)" run_keycloak_mcp || return 1
  part "realm settings (pflanzendex-realm.json, US-QS-32, #2881)" run_realm_settings || return 1
}

# Phase smoke: the smoke test through the public names, then the read back of the realm settings (US-QS-32, #2881). Prints the
# version it checked and appends version=<v> to GITHUB_OUTPUT.
smoke_phase() {
  export IMAGE_TAG="$1"
  if ! smoke "$1"; then
    echo "ERROR: smoke: the smoke test of $1 failed" >&2
    return 1
  fi
  part "realm settings read back (US-QS-32, #2881)" check_realm_settings || return 1
  echo "Smoke ok: $deployed_version"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "version=$deployed_version" >> "$GITHUB_OUTPUT"; fi
}

# Phase prune: only after a green smoke test. Keeps <sha> and the previous tag, retires the interim images, prints the result.
# It never fails.
prune_phase() {
  local sha="$1" previous="${2:-}" version
  prune "$sha" "$previous"
  retire_interim_images
  version="$(image_version "$sha" 2> /dev/null)" || version=""
  echo "Deploy ok: ${version:-unknown} ($sha)"
  return 0
}

# The rollback: starts the version that ran before with the phases pull to smoke, then prunes down to it. Returns 0 when it is
# live again. Nothing is removed unless it is.
rollback_to() {
  local sha="$1" previous="$2" step
  if [ -z "$previous" ]; then
    echo "ERROR: no previous GHCR version; the interim local images are not restored, see runbook (docs/guides/operations/release-and-rollback.md). The stack is left as it is." >&2
    return 1
  fi
  echo "remote-deploy: rolling back to $previous" >&2
  for step in pull up wait jobs smoke; do
    if ! "${step}_phase" "$previous"; then
      echo "ROLLBACK FAILED: back to $previous did not come up (phase $step); manual intervention required (docs/guides/operations/release-and-rollback.md)." >&2
      return 1
    fi
  done
  # After the rollback the running version is the only one the host needs: the failed image goes too.
  prune "$previous"
  echo "ROLLBACK ok: back to $deployed_version ($previous). The deploy of $sha is NOT live. Migrations are not rolled back." >&2
  return 0
}

# Every phase in one process (deploy, all, reset-db). The preflight failing changes nothing, so it needs no rollback. A later
# failing phase names itself, rolls back to the running version and exits 1 whatever the rollback result.
deploy_all() {
  local sha="$1" with_reset="$2" step
  local steps=(pull up wait jobs smoke)
  if ! preflight_phase "$sha"; then
    echo "ERROR: deploy of $sha failed (phase preflight); nothing was changed" >&2
    exit 1
  fi
  if [ "$with_reset" = yes ]; then steps=(reset "${steps[@]}"); fi
  for step in "${steps[@]}"; do
    if ! "${step}_phase" "$sha"; then
      echo "ERROR: deploy of $sha failed (phase $step)" >&2
      rollback_to "$sha" "$previous_tag"
      exit 1
    fi
  done
  prune_phase "$sha" "$previous_tag"
  exit 0
}

# Task keycloak-mcp: the realm job on the version the host runs now, nothing else.
keycloak_mcp_task() {
  local running
  if ! running="$(current_tag)"; then fail "cannot read the running version"; fi
  [ -n "$running" ] || fail "no version is running on this host: nothing to run the MCP job on"
  export IMAGE_TAG="$running"
  run_keycloak_mcp || exit 1
  echo "keycloak-mcp ok on $running"
}

main() {
  local cmd="${1:-}" count="$#"
  case "$cmd" in
    preflight | pull | up | wait | jobs | smoke)
      [ "$count" -eq 2 ] || usage
      check_sha "$2"
      load_env
      "${cmd}_phase" "$2" || exit 1
      ;;
    reset)
      [ "$count" -eq 1 ] || usage
      load_env
      reset_phase || exit 1
      ;;
    prune)
      [ "$count" -eq 2 ] || [ "$count" -eq 3 ] || usage
      check_sha "$2"
      check_optional_sha "${3:-}"
      load_env
      prune_phase "$2" "${3:-}"
      ;;
    rollback)
      [ "$count" -eq 2 ] || [ "$count" -eq 3 ] || usage
      check_sha "$2"
      check_optional_sha "${3:-}"
      load_env
      rollback_to "$2" "${3:-}" || exit 1
      ;;
    deploy | all | reset-db)
      [ "$count" -eq 2 ] || usage
      check_sha "$2"
      load_env
      if [ "$cmd" = reset-db ]; then deploy_all "$2" yes; else deploy_all "$2" no; fi
      ;;
    keycloak-mcp)
      [ "$count" -eq 1 ] || usage
      load_env
      keycloak_mcp_task
      ;;
    *) usage ;;
  esac
}

main "$@"
