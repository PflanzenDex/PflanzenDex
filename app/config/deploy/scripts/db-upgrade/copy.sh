#!/bin/sh
# Copies every role and database of the running PostgreSQL server `db` into the new, empty server of this container and compares
# both (US-DEV-07, issue 3388). run.sh sends this file to `sh -s` in the container of the new version, so the newer pg_dump reads
# the older server, as PostgreSQL recommends. No version number appears here.
# The log of a deploy is public: it names tables that differ, never a row count, a role or a password.
# Environment (from the compose service `db`): POSTGRES_USER, POSTGRES_PASSWORD. OLD_HOST: the old server (default db).
set -eu
# shellcheck disable=SC3040 # busybox ash knows pipefail
set -o pipefail

old_host="${OLD_HOST:-db}"
export PGPASSWORD="$POSTGRES_PASSWORD" PGCONNECT_TIMEOUT=10
work="$(mktemp -d)"

old() { psql -X -q -tA -v ON_ERROR_STOP=1 -h "$old_host" -U "$POSTGRES_USER" "$@"; }
new() { psql -X -q -tA -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$@"; }

databases_sql="select datname from pg_database where not datistemplate order by datname"
roles_sql="select rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls,
    rolconnlimit, rolvaliduntil, md5(coalesce(rolpassword, '')),
    (select string_agg(pg_get_userbyid(m.roleid)::text, ',' order by pg_get_userbyid(m.roleid)::text) from pg_auth_members m where m.member = r.oid)
  from pg_authid r where rolname !~ '^pg_' order by rolname"
# One line per table with its exact number of rows, per sequence with its value, and per kind of object with its number.
# Objects of an extension are left out: a new version may ship an extension with more functions.
content_sql="with own as (
    select oid, nspname from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema'
  ), extension_object as (select classid, objid from pg_depend where deptype = 'e')
  select 'table ' || format('%I.%I', o.nspname, c.relname) || '|' ||
      (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from only %I.%I', o.nspname, c.relname), false, true, '')))[1]::text
    from pg_class c join own o on o.oid = c.relnamespace where c.relkind in ('r', 'm')
  union all select 'sequence ' || format('%I.%I', schemaname, sequencename) || '|' || coalesce(last_value::text, 'unused') from pg_sequences
  union all select 'relations of kind ' || c.relkind::text || '|' || count(*) from pg_class c join own o on o.oid = c.relnamespace
    where not exists (select from extension_object e where e.classid = 'pg_class'::regclass and e.objid = c.oid) group by c.relkind
  union all select 'functions|' || count(*) from pg_proc p join own o on o.oid = p.pronamespace
    where not exists (select from extension_object e where e.classid = 'pg_proc'::regclass and e.objid = p.oid)
  union all select 'constraints of kind ' || k.contype::text || '|' || count(*) from pg_constraint k join own o on o.oid = k.connamespace
    where k.contype in ('p', 'u', 'f', 'c', 'x') group by k.contype
  union all select 'triggers|' || count(*) from pg_trigger where not tgisinternal
  union all select 'policies|' || count(*) from pg_policy
  union all select 'tables with row-level security|' || count(*) from pg_class where relrowsecurity
  union all select 'extension ' || extname || '|' from pg_extension
  order by 1"

main() {
  # The new server already has the cluster user: only its `create role` line is left out, its attributes and password follow.
  own_role="$(old -d postgres -c "select 'CREATE ROLE ' || quote_ident(current_user) || ';'")"
  pg_dumpall -h "$old_host" -U "$POSTGRES_USER" --globals-only > "$work/globals.sql"
  grep -vxF -e "$own_role" "$work/globals.sql" | new -d postgres > /dev/null
  echo "db-upgrade: roles copied"

  old -d postgres -c "$databases_sql" > "$work/databases"
  while IFS= read -r database <&3; do
    # `postgres` exists in every cluster; the comparison below fails if somebody stored tables in it.
    if [ "$database" = postgres ]; then continue; fi
    pg_dump -h "$old_host" -U "$POSTGRES_USER" -Fc --compress=0 --create -d "$database" |
      pg_restore -U "$POSTGRES_USER" --create --exit-on-error -d postgres
    echo "db-upgrade: database $database copied"
  done 3< "$work/databases"

  compare "list of databases" postgres "$databases_sql"
  compare roles postgres "$roles_sql"
  tables=0
  while IFS= read -r database <&3; do
    compare "content of $database" "$database" "$content_sql"
    tables=$((tables + $(grep -c '^table ' "$work/old" || true)))
  done 3< "$work/databases"
  if [ "$tables" -eq 0 ]; then
    echo "ERROR: db-upgrade: the old server has no table; nothing was compared" >&2
    exit 1
  fi
  # A restore brings no planner statistics.
  vacuumdb -U "$POSTGRES_USER" --all --analyze-only --quiet
  echo "db-upgrade: roles, databases and $tables tables are the same in both versions"
}

# Runs one query on both servers and fails when the answers differ. The log gets the names before the `|`, never the values.
compare() {
  what="$1"
  old -d "$2" -c "$3" > "$work/old"
  new -d "$2" -c "$3" > "$work/new"
  if cmp -s "$work/old" "$work/new"; then return 0; fi
  echo "ERROR: db-upgrade: $what differs between the two versions" >&2
  case "$what" in
    content*) diff "$work/old" "$work/new" | sed -n 's/^[<>] \([^|]*\)|.*/  \1/p' | sort -u | head -n 20 >&2 ;;
  esac
  exit 1
}

# The script itself arrives on stdin: no command may read from it.
main < /dev/null
