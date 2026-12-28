#!/usr/bin/env bash
# Deploy of one environment from the CI runner (TE-21, #2832, replaces deploy.sh; content tags TE-22, #2965). `docker compose`
# runs on the runner against the host's Docker daemon (DOCKER_HOST=ssh://deploy@<host>, set by the Deploy workflow). The host has
# no checkout, no script and no .env: the images come from GHCR (ghcr.io/pflanzendex/pflanzendex-<name>:<content tag>), the
# settings come from the environment of the run or from DEPLOY_ENV_FILE (compose-env.sh writes it; sourced here with set -a).
#
# Every image has its own content tag (TE-22, scripts/image-tags.sh): the Deploy workflow sets IMAGE_TAG_API, IMAGE_TAG_WEB,
# IMAGE_TAG_PROXY, IMAGE_TAG_PROXY_MAIL, IMAGE_TAG_KEYCLOAK, IMAGE_TAG_DB_INIT and IMAGE_TAG_TAILSCALE in the environment. Compose
# requires all seven, so every phase needs all seven. An image whose inputs did not change keeps its tag: the pull finds it on
# the host, and `up` recreates only the services whose image changed. The commit SHA is an argument for the display only.
#
# The phases are subcommands (#2855), one step each in the Deploy workflow, so the run page shows each phase, its duration
# and its result while it runs. The output goes live to the log (no redirect); a part of a phase is a `::group::` in GitHub
# Actions (a plain `== name ==` line elsewhere). A failed step turns the run red, and the step `rollback` (if: failure())
# starts the set of tags that ran before. The phases in the order of the workflow, in app/config/deploy on the runner:
#   scripts/remote-deploy.sh check-host                      (TE-23, #3219) the host, in its own job beside the build: needs DOCKER_HOST
#                                                            only; the engine version (25 or newer), the free space and the database
#                                                            volume in one container; changes nothing
#   scripts/remote-deploy.sh preflight <sha>                 the running set of tags (read before anything changes) and the
#                                                            keycloak container; prints and
#                                                            appends previous=<set> and keycloak-before=<container id>
#   scripts/remote-deploy.sh reset                           test only (reset-db): stop the api, drop and create the app database
#   scripts/remote-deploy.sh pull <sha>                      the database volume check, then the images of the tags: each one the
#                                                            host has is unchanged, the others are pulled; prints and appends
#                                                            host-<name>=pulled|unchanged for each GHCR image
#   scripts/remote-deploy.sh upgrade <sha>                   moves the data to a newer PostgreSQL major when the image has one (#3388,
#                                                            scripts/db-upgrade/run.sh); otherwise nothing to do
#   scripts/remote-deploy.sh up <sha>                        compose up -d --remove-orphans (the one-shot migrate runs inside)
#   scripts/remote-deploy.sh wait <sha>                      api and keycloak healthy, the realm pflanzendex answers 200
#   scripts/remote-deploy.sh jobs <sha>                      the three keycloak jobs (master realm #758, keycloak-mcp US-KI-07,
#                                                            realm settings US-QS-32) run when the keycloak container was
#                                                            recreated (KEYCLOAK_BEFORE from preflight) or the realm differs from
#                                                            pflanzendex-realm.json; otherwise "skipped: keycloak and realm unchanged"
#   scripts/remote-deploy.sh smoke <sha>                     the smoke test through the public names, then the realm settings read
#                                                            back in check mode (a difference fails; not when the jobs phase checked it unchanged, REALM_CHECKED); prints the version and
#                                                            appends version=<v> to GITHUB_OUTPUT when set
#   scripts/remote-deploy.sh prune <sha> [previous]          only after a green smoke test: keeps the tags of the environment and
#                                                            the previous set, retires the interim images of the first host; exit 1 when a removal fails although no container uses the image, or the kept set or the dangling prune fails (the deploy stays live: no rollback). The deploy ok line comes before it
#   scripts/remote-deploy.sh rollback <failed-sha> [previous] starts the previous set with the phases pull to smoke and prunes down to
#                                                            it: exit 0 when it is live again, exit 1 otherwise (the failed phase
#                                                            already failed the run). Before the data moved to a new PostgreSQL
#                                                            major it starts the previous containers again instead of `up`
# One process for a laptop or a recovery by hand (FR-QG-01):
#   scripts/remote-deploy.sh all <sha>                       (alias deploy) every phase above in order; a failed phase after the
#                                                            preflight rolls back and exits 1
#   scripts/remote-deploy.sh reset-db <sha>                  test only: all, with the reset after the preflight
#   scripts/remote-deploy.sh keycloak-mcp                    the MCP realm job on the running stack, nothing else
# Environment: the seven IMAGE_TAG_* tags, COMPOSE_FILE and DEPLOY_ENV (the Deploy workflow sets them), APP_URL, AUTH_URL, the other
# settings of .env.example. Optional: DEPLOY_ENV_FILE, MIN_FREE_MB (default 1536: free space on the host's Docker root, checked by check-host before a
# pull), DOCKER_ROOT_DIR (default /var/lib/docker on the host), KEYCLOAK_BEFORE (set by the workflow from preflight; unset: the
# keycloak jobs run). Test hooks: REMOTE_SMOKE_CMD (default scripts/smoke.sh), DB_UPGRADE_CMD (default scripts/db-upgrade/run.sh).
# The previous set: preflight reads it from the containers of the active compose files (stopped one-shots too): name=tag per image
# that ran before, an empty tag when its container runs an image that is no GHCR version of this stack, no entry when the image
# never ran. A rollback starts each name of the set with its tag and keeps the new tag of a name that did not run before; an
# empty tag fails the rollback (no GHCR version to go back to).
# Pruning: after a success or a successful rollback, every ghcr.io/pflanzendex/pflanzendex-* image whose reference is not kept
# is removed, then the dangling images (`image prune -f`, never `-a`). Kept: the references of the tags of the environment and of
# the previous set. Volumes and foreign images are never touched. After a green deploy (never before it), the interim local images
# pflanzendex-<name>:latest of the first host go too, by exact name and only when present (retire_interim_images).
# Exit 0 = done, 1 = failed (also after a rollback), 2 = usage error. Migrations stay forward-only: a rollback does not undo them.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

image_prefix="ghcr.io/pflanzendex/pflanzendex-"
min_free_mb="${MIN_FREE_MB:-1536}"
docker_root="${DOCKER_ROOT_DIR:-/var/lib/docker}"
# The pinned alpine image of the host-side checks (free space, database volume); the same digest as before (TE-03).
alpine_image="alpine:3.25.1@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e"
# Prints the state of the database volume at /v: `old <major>` (up to 16, data at the root), `new <highest major>` (from 18 on, data
# in <major>/docker) or `empty`. An unfinished upgrade lies in the hidden folder .upgrade, which the pattern does not match.
volume_state_sh='if [ -f /v/PG_VERSION ]; then echo "old $(cat /v/PG_VERSION)"
  elif ls /v/*/docker/PG_VERSION > /dev/null 2>&1; then echo "new $(cat /v/*/docker/PG_VERSION | sort -n | tail -n 1)"
  else echo empty; fi'
db_state=""
db_major=""
db_action=""
# The seven images of a deploy, in the order of scripts/image-tags.sh.
mapfile -t image_names < <(./scripts/image-tags.sh names)
[ "${#image_names[@]}" -eq 7 ] || { echo "ERROR: remote-deploy: scripts/image-tags.sh names must print seven images" >&2; exit 1; }
deployed_version=""
# The set of the running stack that preflight reads ("name=tag,…"): the rollback target of the same process (`all`).
previous_set=""
# The parsed set (name -> tag) of the last parse_set call.
declare -A set_tags=()

fail() {
  echo "ERROR: remote-deploy: $1" >&2
  exit 1
}

usage() {
  cat >&2 << 'EOF'
usage: remote-deploy.sh <task> [arguments]
  all <sha> | deploy <sha>                 every phase in one process; a failed phase rolls back, exit 1
  reset-db <sha>                           test only: all, with the app database emptied after the preflight
  check-host                               engine version, free space, database volume in one container; needs DOCKER_HOST only
  preflight <sha>                          running set and keycloak container; prints previous=<set>
  reset                                    test only: stop the api, drop and create the app database
  pull|upgrade|up|wait|jobs|smoke <sha>    one phase each (the Deploy workflow runs them as steps)
  prune <sha> [previous]                   keep these tags, retire the interim images; exit 1 on a failed removal
  rollback <failed-sha> [previous]         start the previous set with pull to smoke, prune down to it
  keycloak-mcp                             the MCP realm job on the running stack
EOF
  exit 2
}

# A full commit SHA (40 lowercase hex): the version a deploy is named after, displayed in the log and the summary.
check_sha() {
  if ! [[ "$1" =~ ^[0-9a-f]{40}$ ]]; then
    echo "remote-deploy: the version must be a full commit SHA (40 lowercase hex characters), got: ${1:0:64}" >&2
    exit 2
  fi
}

# A content tag as Docker accepts it (the same pattern as the Deploy workflow checks).
valid_tag() {
  [[ "$1" =~ ^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$ ]]
}

# The variable of an image: IMAGE_TAG_<NAME> (proxy-mail: IMAGE_TAG_PROXY_MAIL).
var_of() {
  local upper
  upper="$(printf '%s' "$1" | tr '[:lower:]' '[:upper:]')"
  printf 'IMAGE_TAG_%s\n' "${upper//-/_}"
}

# The repository of an image of this stack: the web image carries the environment in its name (pflanzendex-web-test).
repo_of() {
  case "$1" in
    web) printf '%sweb-%s\n' "$image_prefix" "$DEPLOY_ENV" ;;
    *) printf '%s%s\n' "$image_prefix" "$1" ;;
  esac
}

# The compose services that run an image: the api image runs in six services (the one-shots and the setup jobs too).
services_of() {
  case "$1" in
    api) echo "api migrate object-store-bucket keycloak-mcp keycloak-realm" ;;
    web) echo "web" ;;
    proxy) echo "proxy" ;;
    proxy-mail) echo "proxy-mail" ;;
    keycloak) echo "keycloak" ;;
    db-init) echo "keycloak-db db-roles" ;;
    tailscale) echo "ts-app ts-auth" ;;
    *) return 1 ;;
  esac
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

# Every image has its content tag in the environment: compose requires all seven variables for every command (${VAR:?}).
require_tags() {
  local name var value
  for name in "${image_names[@]}"; do
    var="$(var_of "$name")"
    value="${!var:-}"
    [ -n "$value" ] || fail "$var is missing (the Deploy workflow sets the content tags; scripts/image-tags.sh tags prints them)"
    valid_tag "$value" || fail "$var is not a valid tag: ${value:0:64}"
  done
}

# Parses a set "name=tag,name=tag" into set_tags. A name with an empty tag is kept with "" (it ran without a GHCR version).
# A name that is no image of this stack, a pair without "=" or a bad tag fails.
parse_set() {
  local list="$1" pair name tag
  local pairs=()
  set_tags=()
  [ -n "$list" ] || return 0
  IFS=',' read -r -a pairs <<< "$list"
  for pair in "${pairs[@]}"; do
    name="${pair%%=*}"
    tag="${pair#*=}"
    if [ "$name" = "$pair" ] || [[ " ${image_names[*]} " != *" $name "* ]]; then return 1; fi
    if [ -n "$tag" ] && ! valid_tag "$tag"; then return 1; fi
    set_tags[$name]="$tag"
  done
}

# Prints the set of the running stack: name=tag for each image that a container of the active compose files has (stopped
# one-shots too), in the order of image_names. An image of a container that is no GHCR version of this stack gets an empty tag.
running_set() {
  local name svc id ids image tag candidate out="" compose_services
  local svcs=()
  compose_services="$(docker compose config --services)" || return 1
  for name in "${image_names[@]}"; do
    id=""
    read -r -a svcs <<< "$(services_of "$name")"
    for svc in "${svcs[@]}"; do
      if ! grep -qx "$svc" <<< "$compose_services"; then continue; fi
      ids="$(docker compose ps --all -q "$svc")" || return 1
      id="${ids%%$'\n'*}"
      if [ -n "$id" ]; then break; fi
    done
    if [ -z "$id" ]; then continue; fi
    image="$(docker inspect -f '{{.Config.Image}}' "$id")" || return 1
    tag=""
    candidate="${image#"$(repo_of "$name"):"}"
    if [ "$candidate" != "$image" ] && valid_tag "$candidate"; then tag="$candidate"; fi
    out="$out$name=$tag,"
  done
  printf '%s\n' "${out%,}"
}

# Prints the references a deploy keeps: the tag of each image of the environment and the tag of each image of the set.
# The caller checks the status: an invalid set fails, and nothing is printed then.
kept_refs() {
  local name var
  parse_set "$1" || fail "the previous set is not name=tag pairs of this stack: ${1:0:80}"
  for name in "${image_names[@]}"; do
    var="$(var_of "$name")"
    printf '%s:%s\n' "$(repo_of "$name")" "${!var}"
    if [ -n "${set_tags[$name]:-}" ]; then printf '%s:%s\n' "$(repo_of "$name")" "${set_tags[$name]}"; fi
  done
}

# The image name of a GHCR reference of this stack (ghcr.io/pflanzendex/pflanzendex-api:<tag> → api), empty for any other image.
name_of_ref() {
  local repo="${1%:*}" name
  for name in "${image_names[@]}"; do
    if [ "$repo" = "$(repo_of "$name")" ]; then printf '%s\n' "$name"; return 0; fi
  done
  return 0
}

# Sets the seven tags from set_tags for a rollback. A name that is missing from the set did not run before and keeps the tag of
# the deploy; a name with an empty tag ran without a GHCR version: nothing is set then, the rollback refuses.
export_previous_tags() {
  local name var
  for name in "${image_names[@]}"; do
    if [ -z "${set_tags[$name]+x}" ]; then continue; fi
    if [ -z "${set_tags[$name]}" ]; then
      echo "ERROR: remote-deploy: no GHCR version of $name ran before (the previous set has no tag for it); nothing was rolled back" >&2
      return 1
    fi
  done
  for name in "${image_names[@]}"; do
    if [ -z "${set_tags[$name]+x}" ]; then continue; fi
    var="$(var_of "$name")"
    export "$var=${set_tags[$name]}"
  done
}

# Phase check-host (TE-23, #3219): the host before anything else, in its own job beside the image build. It needs DOCKER_HOST only
# (no settings file, no tags) and changes nothing on the host. It checks the engine version (25 or newer: the api healthcheck uses
# start_interval), then the free space of the Docker root (MIN_FREE_MB, the test host is a Raspberry Pi with an SD card) and the
# database volume, both in ONE container of the pinned alpine image. The volume is mounted only when it exists, so a new host gets
# none. The postgres major comes from the image line of docker-compose.yml. A refusal needs no rollback. The pull phase keeps
# check_db_volume, because a rollback pulls too.
check_host_phase() {
  local volume="${COMPOSE_PROJECT_NAME:-pflanzendex}_dbdata" engine major out avail_kb state
  local mounts=()
  engine="$(docker version --format '{{.Server.Version}}' 2> /dev/null)" || engine=""
  case "${engine%%.*}" in
    '' | *[!0-9]*)
      echo "ERROR: check-host: cannot read the Docker engine version of the host; nothing was changed" >&2
      return 1
      ;;
  esac
  if [ "${engine%%.*}" -lt 25 ]; then
    echo "ERROR: check-host: the host runs Docker $engine; the api healthcheck needs 25 or newer (start_interval). Nothing was changed." >&2
    return 1
  fi
  major="$(sed -n 's/^ *image: *postgres:\([0-9]*\)[.-].*/\1/p' docker-compose.yml | head -n 1)"
  case "$major" in
    '' | *[!0-9]*)
      echo "ERROR: check-host: no postgres image in docker-compose.yml; nothing was changed" >&2
      return 1
      ;;
  esac
  if docker volume inspect "$volume" > /dev/null 2>&1; then mounts=(-v "$volume:/v:ro"); fi
  out="$(docker run --rm "${mounts[@]}" -v "$docker_root:/docker-root:ro" "$alpine_image" sh -c '
    echo "free $(df -Pk /docker-root | sed -n 2p | awk "{ print \$4 }")"
    printf "state "; '"$volume_state_sh")" || out=""
  avail_kb="$(sed -n 's/^free //p' <<< "$out")"
  state="$(sed -n 's/^state //p' <<< "$out")"
  case "$avail_kb" in
    '' | *[!0-9]*)
      echo "ERROR: check-host: cannot read the free space of $docker_root on the host; nothing was changed" >&2
      return 1
      ;;
  esac
  if [ -z "$state" ]; then
    echo "ERROR: check-host: cannot read the database volume $volume; nothing was changed" >&2
    return 1
  fi
  if [ "$avail_kb" -lt $((min_free_mb * 1024)) ]; then
    echo "ERROR: check-host: $((avail_kb / 1024)) MB free on the host ($docker_root), $min_free_mb MB needed before a pull; nothing was changed. Remove unused images or enlarge the disk." >&2
    return 1
  fi
  case "$(compare_db_state "$state" "$major")" in
    refuse)
      echo "ERROR: check-host: the database volume $volume holds $state data, but this deploy starts postgres:$major (new layout). Nothing was started; upgrade or roll back as described in docs/guides/operations/postgres-major-upgrade.md." >&2
      return 1
      ;;
    upgrade) echo "check-host: this deploy moves the data from PostgreSQL ${state#new } to $major" ;;
  esac
  echo "check-host: Docker $engine, $((avail_kb / 1024)) MB free on the host, $min_free_mb MB needed, database volume: $state"
}

# Compares the state of the database volume with the major of the image (US-DEV-07, P-10): `same` (also an empty volume),
# `upgrade` (an older major in the layout of today, from 18 on: the phase upgrade moves it) or `refuse` (a newer major, or the
# layout up to 16 with the data at the volume root). The official image refuses the old layout only: with any other difference it
# would start an empty cluster in its own folder and nothing would fail.
compare_db_state() {
  local state="$1" major="$2" number="${1#new }"
  if [ "$state" = empty ] || [ "$state" = "new $major" ]; then echo same; return 0; fi
  if [[ "$number" =~ ^[0-9]+$ ]] && [ "$number" -ge 18 ] && [ "$number" -lt "$major" ]; then echo upgrade; return 0; fi
  echo refuse
}

# Reads the database volume and the postgres image of the compose files. Sets db_state (`empty`, `new <major>`, `old <major>`),
# db_major (the major of the image) and db_action (compare_db_state). The active major is the highest one in the volume: an
# upgrade leaves the folder of the older one behind.
read_db_volume() {
  local volume="${COMPOSE_PROJECT_NAME:-pflanzendex}_dbdata"
  # The image is pinned as postgres:<major>.<minor>-alpine<x>@sha256:… (#761); the major ends at the first `.` or `-`.
  db_major="$(docker compose config --images | sed -n 's/^postgres:\([0-9]*\)[.-].*/\1/p' | head -n 1)"
  if [ -z "$db_major" ]; then echo "ERROR: no postgres image in the compose file" >&2; return 1; fi
  # A new host has no volume yet: nothing to protect.
  db_state=empty
  if docker volume inspect "$volume" > /dev/null 2>&1; then
    db_state="$(docker run --rm -v "$volume:/v:ro" "$alpine_image" sh -c "$volume_state_sh")" && [ -n "$db_state" ] ||
      { echo "ERROR: cannot read the database volume $volume" >&2; return 1; }
  fi
  db_action="$(compare_db_state "$db_state" "$db_major")"
}

# Refuses a database volume that this deploy can neither start nor upgrade. Runs before every pull, also for a rollback.
check_db_volume() {
  read_db_volume || return 1
  if [ "$db_action" != refuse ]; then return 0; fi
  echo "ERROR: the database volume holds $db_state data, but this deploy starts postgres:$db_major (new layout). Nothing was started; upgrade or roll back as described in docs/guides/operations/postgres-major-upgrade.md." >&2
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

# The version label of the api image that the stack runs: the version the image was built with, which the smoke test expects.
image_version() {
  docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "$(repo_of api):$IMAGE_TAG_API"
}

# The smoke test through the public names, from the runner (the host's 127.0.0.1 is not the runner's). The expected version is
# the one the api image was built with (its OCI version label); /health/details is read inside the api container, the proxy
# does not serve it (#759). Sets deployed_version.
smoke() {
  local expected
  expected="$(image_version)" || return 1
  if [ -z "$expected" ]; then echo "ERROR: the api image of $IMAGE_TAG_API has no version label" >&2; return 1; fi
  SMOKE_DETAILS_CMD="docker compose exec -T api wget -qO- http://127.0.0.1:3000/health/details" \
    ${REMOTE_SMOKE_CMD:-./scripts/smoke.sh} "$APP_URL" "$expected" || return 1
  deployed_version="$expected"
}

# Removes the GHCR images of this stack that are not kept: every ghcr.io/pflanzendex/pflanzendex-* reference that is not a line
# of the argument (newline-separated references). Then the dangling images. An image in use (a stopped container) is named and
# kept. Never volumes, never `-a`.
# Removes one image that is not kept. A removal that fails because a container uses the image is kept, and that is no failure
# (TE-23, #3219): the next prune takes it once the container is gone. Any other failed removal is a failure, printed and counted;
# so is a listing or a dangling prune that fails. Returns 1 when a failure was counted.
prune_images() {
  local keep="$1" ref listing failures=0
  if ! listing="$(docker images --format '{{.Repository}}:{{.Tag}}')"; then
    echo "ERROR: prune: cannot list the images on the host; nothing was removed" >&2
    return 1
  fi
  while IFS= read -r ref; do
    case "$ref" in "$image_prefix"*) ;; *) continue ;; esac
    if grep -qxF "$ref" <<< "$keep"; then continue; fi
    if docker image rm "$ref" > /dev/null 2>&1; then
      echo "remote-deploy: removed image $ref"
    elif [ -n "$(docker ps -aq --filter "ancestor=$ref")" ]; then
      echo "remote-deploy: kept image $ref (a container uses it)" >&2
    else
      echo "ERROR: prune: image $ref could not be removed and no container uses it" >&2
      failures=$((failures + 1))
    fi
  done <<< "$listing"
  if docker image prune -f > /dev/null 2>&1; then
    echo "remote-deploy: dangling images pruned"
  else
    echo "ERROR: prune: the dangling images were not pruned" >&2
    failures=$((failures + 1))
  fi
  [ "$failures" -eq 0 ]
}

# Removes the interim local images of the first host (built there before the GHCR images existed): the exact names with the
# tag latest, and only those present. Called after a green deploy only. A name still in use (a stopped container) is kept.
retire_interim_images() {
  local name failures=0
  for name in pflanzendex-api pflanzendex-migrate pflanzendex-object-store-bucket pflanzendex-proxy pflanzendex-web; do
    if ! docker image inspect "$name:latest" > /dev/null 2>&1; then continue; fi
    if docker image rm "$name:latest" > /dev/null 2>&1; then
      echo "remote-deploy: removed interim image $name:latest"
    elif [ -n "$(docker ps -aq --filter "ancestor=$name:latest")" ]; then
      echo "remote-deploy: kept interim image $name:latest (a container uses it)" >&2
    else
      echo "ERROR: prune: interim image $name:latest could not be removed and no container uses it" >&2
      failures=$((failures + 1))
    fi
  done
  [ "$failures" -eq 0 ]
}

# Phase preflight: the running set and the keycloak container, read before anything changes. Changes nothing on the host; the host
# checks (free space, database volume, engine) are check-host (TE-23, #3219), in their own job. Sets previous_set; prints
# previous=<set> and keycloak-before=<id>, and appends both to GITHUB_OUTPUT when
# that is set (an empty set on a first host; an empty container id when keycloak does not run).
preflight_phase() {
  local keycloak_id
  if ! previous_set="$(running_set)"; then
    echo "ERROR: preflight: cannot read the running set (docker compose ps or inspect failed); nothing was changed" >&2
    return 1
  fi
  if ! keycloak_id="$(docker compose ps -q keycloak)"; then
    echo "ERROR: preflight: cannot read the keycloak container; nothing was changed" >&2
    return 1
  fi
  # The jobs phase of this process compares the keycloak container with this one (an empty id: keycloak did not run).
  KEYCLOAK_BEFORE="$keycloak_id"
  export KEYCLOAK_BEFORE
  echo "previous=$previous_set"
  echo "keycloak-before=$keycloak_id"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    echo "previous=$previous_set" >> "$GITHUB_OUTPUT"
    echo "keycloak-before=$keycloak_id" >> "$GITHUB_OUTPUT"
  fi
}

# Phase reset (reset-db, test only; issue 2519): the api stops, the app database is dropped and created again. No pull.
reset_phase() {
  docker compose stop api || { echo "ERROR: reset: stopping the api failed" >&2; return 1; }
  docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -c "drop database \"$POSTGRES_DB\" with (force)" -c "create database \"$POSTGRES_DB\""' \
    || { echo "ERROR: reset: dropping and creating the app database failed; nothing was deployed" >&2; return 1; }
}

# The seven tags of the environment as one line (name=tag,…) for the log.
tags_line() {
  local name var out=""
  for name in "${image_names[@]}"; do
    var="$(var_of "$name")"
    out="$out$name=${!var},"
  done
  printf '%s\n' "${out%,}"
}

# Phase pull: the database volume check (before any pull), then every image of the active compose files. A GHCR image of this
# stack that the host already has is unchanged (its tag is a content hash: the same tag is the same image); any other image is
# pulled, as compose pull did. Prints and appends host-<name>=pulled|unchanged for each GHCR image of this stack.
pull_phase() {
  local ref name state refs_text
  local refs=()
  echo "remote-deploy: starting the images of $(tags_line)"
  check_db_volume || return 1
  refs_text="$(docker compose config --images)" || { echo "ERROR: pull: cannot list the images of the compose files" >&2; return 1; }
  mapfile -t refs < <(sort -u <<< "$refs_text")
  for ref in "${refs[@]}"; do
    [ -n "$ref" ] || continue
    name="$(name_of_ref "$ref")"
    if [ -n "$name" ] && docker image inspect "$ref" > /dev/null 2>&1; then
      state=unchanged
    else
      docker pull "$ref" || { echo "ERROR: pull: docker pull $ref failed" >&2; return 1; }
      state=pulled
    fi
    if [ -n "$name" ]; then
      echo "host-$name=$state"
      if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "host-$name=$state" >> "$GITHUB_OUTPUT"; fi
    fi
  done
}

# Phase upgrade (US-DEV-07, #3388): moves the data to the PostgreSQL major of the image when the volume holds an older one, with a
# verified backup before it. A failure leaves the old version running with its data. Otherwise the phase does nothing.
upgrade_phase() {
  check_db_volume || return 1
  if [ "$db_action" = same ]; then
    echo "upgrade: nothing to do, the database volume fits PostgreSQL $db_major ($db_state)"
    return 0
  fi
  part "PostgreSQL ${db_state#new } -> $db_major" ${DB_UPGRADE_CMD:-./scripts/db-upgrade/run.sh} "${db_state#new }" "$db_major" ||
    { echo "ERROR: upgrade: the data was not moved to PostgreSQL $db_major" >&2; return 1; }
}

# Phase up: the stack starts. The one-shot migrate runs inside; a failing migration fails the phase. It never starts PostgreSQL
# beside the data of an older major: the image would create an empty cluster.
up_phase() {
  check_db_volume || return 1
  if [ "$db_action" != same ]; then
    echo "ERROR: up: the database volume holds $db_state data, the image is PostgreSQL $db_major: the phase upgrade must run first; nothing was started" >&2
    return 1
  fi
  docker compose up -d --remove-orphans || { echo "ERROR: up: compose up failed (build, migration or start); logs: docker compose logs migrate" >&2; return 1; }
}

# Phase wait: api, keycloak and the realm pflanzendex answer, one log group each.
wait_phase() {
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

# The check mode of the realm settings job: exit 0 when the realm equals pflanzendex-realm.json, else non-zero (TE-22: decides
# whether the keycloak jobs run after a deploy that did not recreate keycloak).
realm_unchanged() {
  docker compose run --rm keycloak-realm node /realm/job.mjs check
}

# The read back of the realm settings after the smoke test (US-QS-32, #2881): the check mode of the same job; any difference fails.
check_realm_settings() {
  realm_unchanged || {
    echo "ERROR: realm settings differ from pflanzendex-realm.json; see the output above" >&2
    return 1
  }
}

# Phase jobs (TE-22, #2965): the three keycloak jobs run when the keycloak container was recreated by this deploy (its id differs
# from KEYCLOAK_BEFORE, read by preflight; without KEYCLOAK_BEFORE they run), or when the realm differs from
# pflanzendex-realm.json. Otherwise they are skipped: keycloak and the realm are unchanged. The master realm job (brute-force
# protection, #758; idempotent after the admin handover), the MCP job, then the realm settings job (US-QS-32, #2881).
jobs_phase() {
  local after recreated=yes
  # A flag from an earlier jobs run of this process (the rollback of `all` runs this phase again) must not skip the realm
  # read back of smoke: this run decides it again (TE-23, #3219).
  unset REALM_CHECKED
  if [ -n "${KEYCLOAK_BEFORE+x}" ]; then
    after="$(docker compose ps -q keycloak)" || return 1
    if [ "$after" = "${KEYCLOAK_BEFORE}" ]; then recreated=no; fi
  fi
  if [ "$recreated" = no ]; then
    if part "realm settings check (pflanzendex-realm.json)" realm_unchanged; then
      echo "jobs: skipped: keycloak and realm unchanged"
      # The realm was just checked and is unchanged, so the smoke phase does not check it a second time (TE-23, #3219).
      REALM_CHECKED=yes
      export REALM_CHECKED
      if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "realm-checked=yes" >> "$GITHUB_OUTPUT"; fi
      return 0
    fi
    echo "jobs: the realm differs from pflanzendex-realm.json: the keycloak jobs run"
  elif [ -z "${KEYCLOAK_BEFORE:-}" ] && [ -n "${KEYCLOAK_BEFORE+x}" ]; then
    echo "jobs: keycloak was not running before this deploy: the keycloak jobs run"
  fi
  part "master realm (brute-force protection, #758)" ./keycloak/master-realm.sh || return 1
  part "keycloak-mcp (MCP readiness, US-KI-07)" run_keycloak_mcp || return 1
  part "realm settings (pflanzendex-realm.json, US-QS-32, #2881)" run_realm_settings || return 1
}

# Phase smoke: the smoke test through the public names, then the read back of the realm settings (US-QS-32, #2881). Prints the
# version it checked and appends version=<v> to GITHUB_OUTPUT.
smoke_phase() {
  if ! smoke; then
    echo "ERROR: smoke: the smoke test of the api image $IMAGE_TAG_API failed" >&2
    return 1
  fi
  # REALM_CHECKED=yes (set by the jobs phase, or passed by the workflow) means the realm was checked unchanged after the last
  # keycloak change: no second read back. After a real change, or when unsure, the read back runs (US-QS-32, #2881).
  if [ "${REALM_CHECKED:-}" = yes ]; then
    echo "realm settings: checked unchanged by the jobs phase, no second read back (TE-23, #3219)"
  else
    part "realm settings read back (US-QS-32, #2881)" check_realm_settings || return 1
  fi
  echo "Smoke ok: $deployed_version"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "version=$deployed_version" >> "$GITHUB_OUTPUT"; fi
}

# The line that reports a live deploy (TE-23, #3219). It is printed before the prune, so a failing prune cannot hide the result.
report_deploy_ok() {
  local sha="$1" version
  version="$(image_version 2> /dev/null)" || version=""
  echo "Deploy ok: ${version:-unknown} ($sha)"
}

# Phase prune: only after a green smoke test; the deploy is live by then. Keeps the tags of the environment and of the previous
# set, retires the interim images. Fails (exit 1) when the kept set cannot be read (an invalid previous set), when an image or
# an interim image cannot be removed although no container uses it, or when the dangling images are not pruned. Nothing is rolled
# back here: a failed prune leaves the healthy version running (the rollback runs only after a failed smoke test).
prune_phase() {
  local sha="$1" previous="${2:-}" keep rc=0
  if ! keep="$(kept_refs "$previous")"; then
    echo "ERROR: prune: the kept set of $sha cannot be read; nothing was removed. The deploy is live." >&2
    return 1
  fi
  prune_images "$keep" || rc=1
  retire_interim_images || rc=1
  if [ "$rc" -ne 0 ]; then echo "ERROR: prune of $sha failed (see above). The deploy is live; no rollback was started." >&2; fi
  return "$rc"
}

# Starts the existing containers of the database, the sign-in service and the api, and waits for them (rollback before the data
# moved, #3388). Starting a running container changes nothing.
restart_previous_phase() {
  local service ids
  for service in db keycloak api; do
    ids="$(docker compose ps --all -q "$service")" || return 1
    [ -n "$ids" ] || { echo "ERROR: rollback: no container of $service is left" >&2; return 1; }
    docker start "${ids%%$'\n'*}" > /dev/null || { echo "ERROR: rollback: $service does not start" >&2; return 1; }
  done
  wait_phase
}

# The smoke test without the realm read back: its `compose run` could replace the old PostgreSQL that the realm depends on.
smoke_only_phase() {
  smoke
}

# The rollback: starts the set that ran before with the phases pull to smoke, then prunes down to it. Returns 0 when it is live
# again. Nothing is removed unless it is.
rollback_to() {
  local sha="$1" previous="$2" step keep
  local steps=(pull up wait jobs smoke)
  if [ -z "$previous" ]; then
    echo "ERROR: no previous GHCR version; the interim local images are not restored, see runbook (docs/guides/operations/release-and-rollback.md). The stack is left as it is." >&2
    return 1
  fi
  parse_set "$previous" || { echo "ERROR: rollback: the previous set is not name=tag pairs of this stack; nothing was rolled back" >&2; return 1; }
  export_previous_tags || return 1
  echo "remote-deploy: rolling back to $previous" >&2
  # A deploy that failed before its data moved to a new PostgreSQL major never reached `up`: the previous containers still exist.
  # They are started as they are; `up` would replace the old PostgreSQL. After the move, the previous tags run on the new one.
  read_db_volume || return 1
  if [ "$db_action" = upgrade ]; then steps=(restart_previous smoke_only); fi
  for step in "${steps[@]}"; do
    if ! "${step}_phase"; then
      echo "ROLLBACK FAILED: back to $previous did not come up (phase $step); manual intervention required (docs/guides/operations/release-and-rollback.md)." >&2
      return 1
    fi
  done
  # After the rollback the running set is the only one the host needs: the failed images go too.
  keep="$(kept_refs "$previous")" || return 1
  prune_images "$keep" || echo "ERROR: prune after the rollback failed (see above); the rolled back version is live" >&2
  echo "ROLLBACK ok: back to $deployed_version ($previous). The deploy of $sha is NOT live. Migrations are not rolled back." >&2
  return 0
}

# Every phase in one process (deploy, all, reset-db). The preflight failing changes nothing, so it needs no rollback. A later
# failing phase names itself, rolls back to the running set and exits 1 whatever the rollback result.
deploy_all() {
  local sha="$1" with_reset="$2" step
  local steps=(pull upgrade up wait jobs smoke)
  if ! part "check-host (engine, free space, database volume)" check_host_phase; then
    echo "ERROR: deploy of $sha failed (phase check-host); nothing was changed" >&2
    exit 1
  fi
  if ! preflight_phase; then
    echo "ERROR: deploy of $sha failed (phase preflight); nothing was changed" >&2
    exit 1
  fi
  if [ "$with_reset" = yes ]; then steps=(reset "${steps[@]}"); fi
  for step in "${steps[@]}"; do
    if ! "${step}_phase" "$sha"; then
      echo "ERROR: deploy of $sha failed (phase $step)" >&2
      rollback_to "$sha" "$previous_set"
      exit 1
    fi
  done
  report_deploy_ok "$sha"
  # A failed prune turns the run red, but the deploy is live: no rollback follows it (TE-23, #3219).
  if ! prune_phase "$sha" "$previous_set"; then exit 1; fi
  exit 0
}

# Task keycloak-mcp: the realm job on the stack that runs now, nothing else. Every image keeps the tag it runs; an image that runs
# nothing takes the api tag, because compose needs a value and no service of that image is started by this job.
keycloak_mcp_task() {
  local running name var api_tag tag
  # Placeholder tags for the read-only queries: compose checks all seven variables before it reads anything.
  for name in "${image_names[@]}"; do export "$(var_of "$name")=probe"; done
  if ! running="$(running_set)"; then fail "cannot read the running set"; fi
  parse_set "$running" || fail "the running set is not name=tag pairs: ${running:0:80}"
  api_tag="${set_tags[api]:-}"
  [ -n "$api_tag" ] || fail "no GHCR api version is running on this host: nothing to run the MCP job on"
  for name in "${image_names[@]}"; do
    tag="${set_tags[$name]:-}"
    if [ -z "$tag" ]; then tag="$api_tag"; fi
    var="$(var_of "$name")"
    export "$var=$tag"
  done
  run_keycloak_mcp || exit 1
  echo "keycloak-mcp ok on $api_tag"
}

main() {
  local cmd="${1:-}" count="$#"
  case "$cmd" in
    preflight | pull | upgrade | up | wait | jobs | smoke)
      [ "$count" -eq 2 ] || usage
      check_sha "$2"
      load_env
      require_tags
      echo "remote-deploy: $cmd of $2"
      "${cmd}_phase" || exit 1
      ;;
    check-host)
      [ "$count" -eq 1 ] || usage
      part "check-host (engine, free space, database volume)" check_host_phase || exit 1
      ;;
    reset)
      [ "$count" -eq 1 ] || usage
      load_env
      require_tags
      reset_phase || exit 1
      ;;
    prune)
      [ "$count" -eq 2 ] || [ "$count" -eq 3 ] || usage
      check_sha "$2"
      if [ -n "${3:-}" ] && ! parse_set "$3"; then usage; fi
      load_env
      require_tags
      # The prune runs only after a green smoke test (the workflow's step order): the deploy is live, so it is reported first.
      report_deploy_ok "$2"
      prune_phase "$2" "${3:-}" || exit 1
      ;;
    rollback)
      [ "$count" -eq 2 ] || [ "$count" -eq 3 ] || usage
      check_sha "$2"
      if [ -n "${3:-}" ] && ! parse_set "$3"; then usage; fi
      load_env
      require_tags
      rollback_to "$2" "${3:-}" || exit 1
      ;;
    deploy | all | reset-db)
      [ "$count" -eq 2 ] || usage
      check_sha "$2"
      load_env
      require_tags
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
