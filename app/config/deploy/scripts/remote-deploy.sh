#!/usr/bin/env bash
# Deploy of one environment from the CI runner (TE-21, #2832, replaces deploy.sh). `docker compose` runs on the runner
# against the host's Docker daemon (DOCKER_HOST=ssh://deploy@<host>, set by the Deploy workflow). The host has no checkout,
# no script and no .env: the images come from GHCR (ghcr.io/pflanzendex/pflanzendex-<name>:<full commit SHA>), the settings
# come from the environment of the run or from DEPLOY_ENV_FILE (compose-env.sh writes it; sourced here with set -a).
# Usage, in app/config/deploy on the runner:
#   scripts/remote-deploy.sh deploy <full-sha>     pull and start the images of <sha>; a failed start rolls back to the
#                                                  version the api runs now (no previous GHCR version: just fail)
#   scripts/remote-deploy.sh keycloak-mcp          the MCP realm job (keycloak-mcp) on the running version, nothing else
#   scripts/remote-deploy.sh reset-db <full-sha>   test only: stop the api, drop and create the app database, then deploy
# Environment: COMPOSE_FILE and DEPLOY_ENV (the Deploy workflow sets them), APP_URL, AUTH_URL, the other settings of
# .env.example. Optional: DEPLOY_ENV_FILE, MIN_FREE_MB (default 1536: free space on the host's Docker root before a pull),
# DOCKER_ROOT_DIR (default /var/lib/docker on the host). Test hooks: REMOTE_SMOKE_CMD (default scripts/smoke.sh).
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
alpine_image="alpine:3.24.3@sha256:be2656061b536c1883c4034790e21d0a09c5aaaf51968b89368a3c0371ea2c9a"
deployed_version=""

fail() {
  echo "ERROR: remote-deploy: $1" >&2
  exit 1
}

usage() {
  echo "usage: remote-deploy.sh deploy <full-sha> | keycloak-mcp | reset-db <full-sha>" >&2
  exit 2
}

# A full commit SHA (40 lowercase hex): the tag of every image of a deploy.
check_sha() {
  if ! [[ "$1" =~ ^[0-9a-f]{40}$ ]]; then
    echo "remote-deploy: the version must be a full commit SHA (40 lowercase hex characters), got: ${1:0:64}" >&2
    exit 2
  fi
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

# Refuses a pull when the host has less than MIN_FREE_MB free (the test host is a Raspberry Pi with an SD card). It runs first,
# before anything changes on the host, so a refusal needs no rollback. The check is a container of the pinned alpine image.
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
# Runs before every pull and start, also for a rollback, and reads the postgres image of the compose files.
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

# Waits until a service reports healthy (every 2 seconds, at most <tries> times).
wait_healthy() {
  local service="$1" tries="$2"
  for _ in $(seq 1 "$tries"); do
    if [ "$(docker compose ps --format '{{.Service}} {{.Health}}' | grep -c "^$service healthy")" = 1 ]; then return 0; fi
    sleep 2
  done
  echo "$service did not become healthy; logs: docker compose logs $service" >&2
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
  echo "realm $realm did not answer 200 inside keycloak after $tries tries (a first start that failed to import the realm is in its log); logs: docker compose logs keycloak" >&2
  return 1
}

# The smoke test through the public names, from the runner (the host's 127.0.0.1 is not the runner's). The expected version is
# the one the api image was built with (its OCI version label); /health/details is read inside the api container, the proxy
# does not serve it (#759). Sets deployed_version.
smoke() {
  local tag="$1" expected
  expected="$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "${image_prefix}api:$tag")" || return 1
  if [ -z "$expected" ]; then echo "ERROR: the api image of $tag has no version label" >&2; return 1; fi
  SMOKE_DETAILS_CMD="docker compose exec -T api wget -qO- http://127.0.0.1:3000/health/details" \
    ${REMOTE_SMOKE_CMD:-./scripts/smoke.sh} "$APP_URL" "$expected" || return 1
  deployed_version="$expected"
}

# Starts the stack with the images of one tag: check the volume, pull, up (the one-shot migrate runs inside up; a failing
# migration fails it), then the waits, the realm job, the MCP job and the smoke test. Returns non-zero on any failure.
start_tag() {
  local tag="$1"
  export IMAGE_TAG="$tag"
  echo "remote-deploy: starting $tag"
  check_db_volume || return 1
  docker compose pull || { echo "ERROR: docker compose pull failed for $tag" >&2; return 1; }
  docker compose up -d --remove-orphans || { echo "ERROR: compose up failed (build, migration or start); logs: docker compose logs migrate" >&2; return 1; }
  wait_healthy api 30 || return 1
  # The sign-in service starts slowly on a small host (the first start imports the realm), hence the longer wait.
  wait_healthy keycloak 90 || return 1
  # The import of a first start ends about 20 s after keycloak is healthy (TE-03, #1002): the realm wait comes before the jobs.
  wait_realm pflanzendex 60 || return 1
  # Brute-force protection in the master realm (#758); idempotent, a no-op after the admin handover.
  ./keycloak/master-realm.sh || return 1
  # MCP readiness of the app realm (US-KI-07); idempotent. The script is the one of the image that runs.
  docker compose run --rm keycloak-mcp || { echo "ERROR: keycloak-mcp failed; see its output above" >&2; return 1; }
  smoke "$tag" || return 1
}

# Removes the images of this stack that are not kept: every ghcr.io/pflanzendex/pflanzendex-* tag outside the list of
# arguments, then the dangling images. An image in use (a stopped container) is named and kept. Never volumes, never `-a`.
prune() {
  local keep=" $* " ref tag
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
}

# The deploy of <sha> with the rollback to the running version. Exits; prints ROLLBACK ok or ROLLBACK FAILED.
deploy_sha() {
  local sha="$1" previous
  if ! previous="$(current_tag)"; then fail "cannot read the running version (docker compose ps or inspect failed); nothing was changed"; fi
  check_free_space || exit 1
  if start_tag "$sha"; then
    prune "$sha" "$previous"
    retire_interim_images
    echo "Deploy ok: $deployed_version ($sha)"
    exit 0
  fi
  echo "ERROR: deploy of $sha failed" >&2
  if [ -z "$previous" ]; then
    echo "ERROR: no previous GHCR version; the interim local images are not restored, see runbook (docs/guides/operations/release-and-rollback.md). The stack is left as it is." >&2
    exit 1
  fi
  echo "remote-deploy: rolling back to $previous" >&2
  if start_tag "$previous"; then
    # After the rollback the running version is the only one the host needs: the failed image goes too.
    prune "$previous"
    echo "ROLLBACK ok: back to $deployed_version ($previous). The deploy of $sha is NOT live. Migrations are not rolled back." >&2
    exit 1
  fi
  echo "ROLLBACK FAILED: back to $previous did not come up; manual intervention required (docs/guides/operations/release-and-rollback.md)." >&2
  exit 1
}

main() {
  case "${1:-}" in
    deploy)
      [ "$#" -eq 2 ] || usage
      check_sha "$2"
      load_env
      deploy_sha "$2"
      ;;
    reset-db)
      [ "$#" -eq 2 ] || usage
      check_sha "$2"
      load_env
      # Test only (issue 2519): the same steps as before, after the free-space check, which is the first thing that may stop it.
      check_free_space || exit 1
      docker compose stop api || fail "stopping the api failed"
      docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -c "drop database \"$POSTGRES_DB\" with (force)" -c "create database \"$POSTGRES_DB\""' \
        || fail "dropping and creating the app database failed; nothing was deployed"
      deploy_sha "$2"
      ;;
    keycloak-mcp)
      [ "$#" -eq 1 ] || usage
      load_env
      local running
      if ! running="$(current_tag)"; then fail "cannot read the running version"; fi
      [ -n "$running" ] || fail "no version is running on this host: nothing to run the MCP job on"
      export IMAGE_TAG="$running"
      docker compose run --rm keycloak-mcp || fail "keycloak-mcp failed; see its output above"
      echo "keycloak-mcp ok on $running"
      ;;
    *) usage ;;
  esac
}

main "$@"
