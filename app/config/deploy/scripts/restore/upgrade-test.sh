#!/usr/bin/env bash
# Upgrade test (US-DEV-07, NFR-15, issue 3388): a throwaway stack with the last image of the previous PostgreSQL major gets test
# data and moves to the image of docker-compose.yml with db-upgrade/run.sh. Three runs: a copy that fails (the old version must
# run again with all data), a run after an aborted one (leftovers in the volume), and the check that the old folder is unchanged.
# Requires Docker. Usage: make upgrade-test. A new major: set OLD_IMAGE to the image that docker-compose.yml had before.
set -euo pipefail
cd "$(dirname "$0")/../.."

OLD_IMAGE="${OLD_IMAGE:-postgres:18.7-alpine3.25@sha256:160c9d77c84f677c94b26bd4756374f9e5a482a2d225b727776e4d8ad864bf58}"
new_image="$(sed -n 's/^ *image: *\(postgres:.*\)$/\1/p' docker-compose.yml)"
major_of() { sed 's/^postgres:\([0-9]*\).*/\1/' <<< "$1"; }
old="$(major_of "$OLD_IMAGE")"
new="$(major_of "$new_image")"

export COMPOSE_PROJECT_NAME="pdx-upgrade-test-$$" COMPOSE_FILE="scripts/restore/upgrade-test.compose.yml"
export POSTGRES_USER=pdxtest POSTGRES_DB=pdx_app KEYCLOAK_DB_NAME=pdx_keycloak DEPLOY_ENV_FILE=""
POSTGRES_PASSWORD="$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
export POSTGRES_PASSWORD BACKUP_VOLUME="${COMPOSE_PROJECT_NAME}_backups"
# Compose reads the whole docker-compose.yml for the service `db` and wants every required setting of it, used or not.
while IFS= read -r name; do
  if [ -z "${!name:-}" ]; then export "$name=unused"; fi
done < <(grep -o '\${[A-Z_]*:?' docker-compose.yml | tr -d '${:?' | sort -u)
volume="${COMPOSE_PROJECT_NAME}_dbdata"
workdir="$(mktemp -d)"
cleanup() {
  docker rm -f "$COMPOSE_PROJECT_NAME-db-upgrade" > /dev/null 2>&1 || true
  docker compose down -v --timeout 2 > /dev/null 2>&1 || true
  docker volume rm "$BACKUP_VOLUME" > /dev/null 2>&1 || true
  rm -rf "$workdir"
}
trap cleanup EXIT

fail() { echo "ERROR: upgrade test: $1" >&2; exit 1; }
sql() { docker compose exec -T db psql -X -q -U pdxtest -d "$1" -v ON_ERROR_STOP=1 -tAc "$2"; }
content() {
  sql pdx_app "select count(*) || ':' || md5(string_agg(name || note, ',' order by id)) from specimen"
  sql pdx_app "select nextval('specimen_id_seq') > 500, (select tableowner from pg_tables where tablename = 'specimen'), (select count(*) from pg_policies)"
  sql pdx_keycloak "select count(*) || ':' || md5(string_agg(username, ',' order by id)) from user_entity"
}
# The checksum of every file of the old folder, read while no server runs on it.
folder_sum() {
  docker run --rm -v "$volume:/v:ro" alpine:3.25.1 sh -c 'cd "/v/$1/docker" && find . -type f ! -name postmaster.opts -exec sha256sum {} + | sort | sha256sum' sh "$old"
}
running() { docker compose ps --status running --services | sort | tr '\n' ' '; }

export UPGRADE_TEST_IMAGE="$OLD_IMAGE"
docker compose up -d --wait --quiet-pull
sql postgres "create role pdxowner login password 'owner-test'"
sql postgres "create role pdxapp nologin"
sql postgres "grant pdxapp to pdxowner"
sql postgres "alter database pdx_app owner to pdxowner"
sql postgres "create database pdx_keycloak"
sql pdx_app "create table specimen (id serial primary key, name text not null, note text not null)"
sql pdx_app "insert into specimen (name, note) select 'Plant ' || g, repeat('ä', g) from generate_series(1, 500) g"
sql pdx_app "alter table specimen owner to pdxowner"
sql pdx_app "alter table specimen enable row level security"
sql pdx_app "create policy own_rows on specimen to pdxapp using (id > 0)"
sql pdx_keycloak "create table user_entity (id serial primary key, username text not null)"
sql pdx_keycloak "insert into user_entity (username) select 'user' || g from generate_series(1, 50) g"
expected="$(content)"

# From here on the compose file names the new image, as in a deploy.
export UPGRADE_TEST_IMAGE="$new_image"
echo "== a copy that fails =="
{ sed '/^main </d' scripts/db-upgrade/copy.sh; echo 'main < /dev/null; echo "test: fails after the copy" >&2; exit 1'; } > "$workdir/copy.sh"
if DB_UPGRADE_COPY="$workdir/copy.sh" ./scripts/db-upgrade/run.sh "$old" "$new"; then fail "a failed copy ended green"; fi
[ "$(running)" = "api db keycloak " ] || fail "after a failed copy these services run: $(running)"
[ "$(sql postgres 'show server_version_num' | cut -c 1-2)" = "$old" ] || fail "the old version does not run after a failed copy"
[ "$(content)" = "$expected" ] || fail "the data changed in a failed upgrade"

echo "== a run after an aborted one =="
docker run --rm -u 70:70 -v "$volume:/v" alpine:3.25.1 sh -c 'mkdir -p /v/.upgrade/data && echo half > /v/.upgrade/data/PG_VERSION'
docker compose stop api keycloak db > /dev/null 2>&1
./scripts/db-upgrade/run.sh "$old" "$new"
before="$(folder_sum)"
docker compose up -d --wait --quiet-pull
[ "$(sql postgres 'show server_version_num' | cut -c 1-2)" = "$new" ] || fail "the new version does not run"
[ "$(content)" = "$expected" ] || fail "the data differs after the upgrade"
docker compose exec -T -e PGPASSWORD=owner-test db psql -X -h db -U pdxowner -d pdx_app -tAc "select 1" > /dev/null ||
  fail "a role cannot sign in with its password after the upgrade"
[ "$(folder_sum)" = "$before" ] || fail "the new version changed the folder of the old one"
echo "OK: upgrade test passed (PostgreSQL $old -> $new)"
