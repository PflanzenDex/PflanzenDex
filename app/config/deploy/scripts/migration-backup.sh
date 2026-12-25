#!/usr/bin/env bash
# TE-23 (#3219, AC 4): a verified backup of the app and the sign-in database on the test host before a migration runs. Runs on the
# runner: backup.sh dumps through the docker of DOCKER_HOST (the SSH context of the deploy) into a temporary folder; every dump is
# copied into the host volume pflanzendex_backups and its size compared; then the host keeps the newest BACKUP_KEEP (3) dumps of each
# kind. Any failure exits non-zero before the migration runs, and deploy.yml does not roll back for a failed backup (nothing changed).
# Environment: as backup.sh (DEPLOY_ENV_FILE, PG_EXEC), plus BACKUP_VOLUME, BACKUP_KEEP, BACKUP_IMAGE and BACKUP_SCRIPT (tests).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
backup_script="${BACKUP_SCRIPT:-$here/backup.sh}"
volume="${BACKUP_VOLUME:-pflanzendex_backups}"
keep="${BACKUP_KEEP:-3}"
image="${BACKUP_IMAGE:-alpine:3.25.0@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc}"
# The dumps stay in this temporary folder until the job ends: the runner removes RUNNER_TEMP with the job.
work="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/pflanzendex-backup.XXXXXX")"

BACKUP_DIR="$work" "$backup_script"

shopt -s nullglob
cd "$work"
dumps=(pflanzendex-*.dump keycloak-*.dump)
if [ "${#dumps[@]}" -eq 0 ]; then
  echo "migration-backup: backup.sh wrote no dump" >&2
  exit 1
fi
for name in "${dumps[@]}"; do
  if [[ ! "$name" =~ ^(pflanzendex|keycloak)-[A-Za-z0-9_.-]+\.dump$ ]]; then
    echo "migration-backup: unexpected dump name $name" >&2
    exit 1
  fi
  # The name goes to the container as an argument of sh, never into the script text.
  docker run --rm -i -v "$volume:/backups" "$image" sh -c 'cat > "/backups/$1"' sh "$name" < "$name"
  local_size="$(wc -c < "$name" | tr -d ' ')"
  host_size="$(docker run --rm -v "$volume:/backups:ro" "$image" sh -c 'wc -c < "/backups/$1"' sh "$name" | tr -d ' ')"
  if [ "$local_size" != "$host_size" ]; then
    echo "migration-backup: $name has $host_size bytes on the host, $local_size here" >&2
    exit 1
  fi
  echo "backup copied: $name ($local_size bytes)"
done

docker run --rm -v "$volume:/backups" "$image" sh -c '
  cd /backups || exit 1
  for kind in pflanzendex keycloak; do
    ls -1t "$kind"-*.dump 2>/dev/null | tail -n +"$(($1 + 1))" | while IFS= read -r old; do rm -f -- "$old"; done
  done' sh "$keep"
echo "backups kept: newest $keep of each kind"
