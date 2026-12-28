#!/usr/bin/env bash
# Moves the data of the running stack to a newer PostgreSQL major (US-DEV-07, NFR-15, issue 3388). remote-deploy.sh calls it in
# the phase `upgrade`, after the images are pulled and before the stack starts; it works for every major from 18 on and names none.
# PostgreSQL keeps each major in a folder of its own in the volume (<major>/docker). The steps:
#   1. check: the container of the old version answers, and the volume has room for a second copy
#   2. stop api and keycloak, so nothing writes any more; the old server keeps running
#   3. back up both databases into the volume pflanzendex_backups (migration-backup.sh, size and sha256 checked)
#   4. start the new version beside the old one on the hidden folder .upgrade, copy everything and compare (copy.sh)
#   5. stop both, then rename .upgrade/data to <new>/docker: one rename is the whole switch
# The old folder is only read. A failure before the rename removes .upgrade and starts the old containers again, exit 1. A run
# that was killed leaves the old folder complete and in charge; the next run removes what is left and starts from step 1.
# Usage: run.sh <old major> <new major>. Environment: as remote-deploy.sh (COMPOSE_FILE and the settings, already loaded).
# Test hooks: DB_UPGRADE_BACKUP_CMD (default scripts/migration-backup.sh), DB_UPGRADE_COPY (default scripts/db-upgrade/copy.sh).
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 1

old_major="${1:-}"
new_major="${2:-}"
if ! [[ "$old_major" =~ ^[0-9]+$ && "$new_major" =~ ^[0-9]+$ ]] || [ "$old_major" -lt 18 ] || [ "$new_major" -le "$old_major" ]; then
  echo "usage: db-upgrade/run.sh <old major, 18 or newer> <newer major>" >&2
  exit 2
fi
project="${COMPOSE_PROJECT_NAME:-pflanzendex}"
volume="${project}_dbdata"
staging="$project-db-upgrade"
backup_cmd="${DB_UPGRADE_BACKUP_CMD:-./scripts/migration-backup.sh}"
copy_script="${DB_UPGRADE_COPY:-./scripts/db-upgrade/copy.sh}"
alpine_image="alpine:3.25.1@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e"
# Room beside the second copy, for the write-ahead log of the restore (starting value, assumption).
spare_mb=1024
runbook="docs/guides/operations/postgres-major-upgrade.md"
db=""
stopped=()
changed=no

error() { echo "ERROR: db-upgrade: $1" >&2; }

# The container of a compose service, running or not; empty when there is none.
container_of() {
  local ids
  ids="$(docker compose ps --all -q "$1")" || return 1
  printf '%s\n' "${ids%%$'\n'*}"
}

# Runs a script in the pinned alpine image with the data volume at /v, as the owner of the data (uid 70 of the postgres image).
in_volume() {
  local script="$1"
  shift
  docker run --rm -u 70:70 -v "$volume:/v" "$alpine_image" sh -c "$script" sh "$@"
}

# Waits until the server in a container answers over TCP: the entrypoint's setup server listens on the socket only.
wait_ready() {
  local container="$1"
  for _ in $(seq 1 90); do
    if docker exec "$container" sh -c 'pg_isready -q -h 127.0.0.1 -U "$POSTGRES_USER"' 2> /dev/null; then return 0; fi
    sleep 2
  done
  error "the PostgreSQL server in $container does not answer"
  return 1
}

remove_leftovers() {
  docker rm -f "$staging" > /dev/null 2>&1 || true
  in_volume 'rm -rf /v/.upgrade'
}

# Ends every run that did not reach the switch: the old version runs again with its untouched data.
give_up() {
  trap - EXIT INT TERM
  if [ "$changed" = no ]; then exit 1; fi
  echo "db-upgrade: starting PostgreSQL $old_major and the app again" >&2
  remove_leftovers || error "the unfinished copy (.upgrade in $volume) was not removed; the next run removes it"
  if docker start "$db" > /dev/null && wait_ready "$db" &&
    { [ "${#stopped[@]}" -eq 0 ] || docker start "${stopped[@]}" > /dev/null; }; then
    echo "db-upgrade: PostgreSQL $old_major runs again with its data; nothing was switched" >&2
  else
    error "the old version did not start again; its data is untouched in $old_major/docker of $volume ($runbook)"
  fi
  exit 1
}

check() {
  local out used free server
  db="$(container_of db)" || { error "cannot read the containers of the stack"; return 1; }
  if [ -z "$db" ]; then
    error "the volume holds PostgreSQL $old_major data, but no container of that version is left to read it ($runbook)"
    return 1
  fi
  docker start "$db" > /dev/null || { error "the container of PostgreSQL $old_major does not start"; return 1; }
  wait_ready "$db" || return 1
  server="$(docker exec "$db" sh -c 'psql -X -tA -U "$POSTGRES_USER" -d postgres -c "show server_version_num"')" || return 1
  if [ "$((server / 10000))" -ne "$old_major" ]; then
    error "the running server is not PostgreSQL $old_major ($runbook)"
    return 1
  fi
  out="$(in_volume 'du -sk "/v/$1/docker" | cut -f 1; df -Pk /v | awk "NR == 2 { print \$4 }"' "$old_major")" || return 1
  { read -r used; read -r free; } <<< "$out"
  if ! [[ "$used" =~ ^[0-9]+$ && "$free" =~ ^[0-9]+$ ]]; then error "cannot read the size of the data"; return 1; fi
  if [ "$free" -lt $((used + spare_mb * 1024)) ]; then
    error "$((free / 1024)) MB free on the host, $((used / 1024 + spare_mb)) MB needed for the second copy; nothing was changed"
    return 1
  fi
}

stop_app() {
  local service id
  for service in api keycloak; do
    id="$(container_of "$service")" || return 1
    if [ -z "$id" ]; then continue; fi
    stopped+=("$id")
    docker stop -t 30 "$id" > /dev/null || { error "$service does not stop"; return 1; }
  done
}

# The new version runs with the settings of the compose service `db`: image, user, memory limit and command. `run` gives it no
# network alias `db`, so that name still leads to the old server.
copy() {
  docker compose run -d --no-deps --name "$staging" -e POSTGRES_DB=postgres -e PGDATA=/var/lib/postgresql/.upgrade/data db > /dev/null ||
    { error "PostgreSQL $new_major does not start"; return 1; }
  wait_ready "$staging" || { docker logs --tail 20 "$staging" >&2; return 1; }
  docker exec -i "$staging" sh -s < "$copy_script" || { error "the copy failed"; return 1; }
}

switch() {
  docker stop -t 120 "$staging" > /dev/null || return 1
  if [ "$(docker inspect -f '{{.State.ExitCode}}' "$staging")" != 0 ]; then error "PostgreSQL $new_major did not stop cleanly"; return 1; fi
  docker rm "$staging" > /dev/null || return 1
  docker stop -t 120 "$db" > /dev/null || { error "PostgreSQL $old_major does not stop"; return 1; }
  # The result is read back, not taken from the exit code: a lost connection can hide a rename that took place.
  in_volume '
    if [ -e "/v/$1/docker" ]; then rmdir "/v/$1/docker" || exit 1; fi
    mkdir -p "/v/$1" && sync && mv /v/.upgrade/data "/v/$1/docker" && rmdir /v/.upgrade && sync' "$new_major"
  for _ in 1 2 3 4 5; do
    case "$(in_volume 'cat "/v/$1/docker/PG_VERSION" 2> /dev/null || echo none' "$new_major")" in
      "$new_major") return 0 ;;
      none) error "the new data folder was not put in place"; return 1 ;;
    esac
    sleep 2
  done
  # Unknown state: starting the old version could split the data, so nothing is started.
  error "cannot read the volume after the switch; run the deploy again ($runbook)"
  trap - EXIT INT TERM
  exit 1
}

echo "db-upgrade: PostgreSQL $old_major -> $new_major"
trap give_up EXIT
trap 'exit 1' INT TERM
check || exit 1
remove_leftovers || { error "the leftovers of an earlier run cannot be removed"; exit 1; }
changed=yes
stop_app || exit 1
$backup_cmd || { error "the backup failed"; exit 1; }
copy || exit 1
switch || exit 1
trap - EXIT INT TERM
echo "db-upgrade: the data is on PostgreSQL $new_major; the $old_major folder stays in $volume until it is removed by hand ($runbook)"
