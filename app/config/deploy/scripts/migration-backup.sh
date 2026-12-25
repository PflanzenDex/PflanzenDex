#!/usr/bin/env bash
# TE-23 (#3219, AC 4): a verified backup of the app and the sign-in database on the test host before a migration runs. Runs on the
# runner: backup.sh dumps through the docker of DOCKER_HOST (the SSH context of the deploy) into a temporary folder. The run needs
# exactly one dump of each kind (app and sign-in). Each dump is copied into the host volume pflanzendex_backups under a temporary
# name; the container checks its size and sha256 against the runner's copy and renames it only when both match, so a short or
# changed copy never gets its final name. The host keeps the newest BACKUP_KEEP (3) dumps of each kind. Any failure exits non-zero
# before the migration runs; deploy.yml does not roll back for a failed backup (nothing changed). The dumps pass through the runner:
# the temporary folder is removed when the script ends, and the host copies are readable by the owner only (umask 077).
# Environment: as backup.sh (DEPLOY_ENV_FILE, PG_EXEC), plus BACKUP_VOLUME, BACKUP_KEEP, BACKUP_IMAGE and BACKUP_SCRIPT (tests).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
backup_script="${BACKUP_SCRIPT:-$here/backup.sh}"
volume="${BACKUP_VOLUME:-pflanzendex_backups}"
keep="${BACKUP_KEEP:-3}"
image="${BACKUP_IMAGE:-alpine:3.25.0@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc}"
# The dumps stay in this temporary folder until the script ends: the trap removes it on every exit, success or failure.
work="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/pflanzendex-backup.XXXXXX")"

cleanup() {
  local status=$?
  if [ "$status" -ne 0 ]; then
    # A failed run leaves no partial copy in the volume.
    docker run --rm -v "$volume:/backups" "$image" sh -c 'rm -f -- /backups/*.partial' > /dev/null 2>&1 || true
  fi
  rm -rf -- "$work"
  exit "$status"
}
trap cleanup EXIT

BACKUP_DIR="$work" "$backup_script"
# Partial copies of an earlier run that was killed are removed before this run copies anything.
docker run --rm -v "$volume:/backups" "$image" sh -c 'rm -f -- /backups/*.partial'

shopt -s nullglob
cd "$work"
app=(pflanzendex-*.dump)
sign_in=(keycloak-*.dump)
if [ "${#app[@]}" -eq 0 ] && [ "${#sign_in[@]}" -eq 0 ]; then
  echo "migration-backup: backup.sh wrote no dump" >&2
  exit 1
fi
if [ "${#app[@]}" -ne 1 ] || [ "${#sign_in[@]}" -ne 1 ]; then
  echo "migration-backup: need exactly one app dump and one sign-in dump, found ${#app[@]} and ${#sign_in[@]}" >&2
  exit 1
fi
for name in "${app[0]}" "${sign_in[0]}"; do
  if [[ ! "$name" =~ ^(pflanzendex|keycloak)-[A-Za-z0-9_.-]+\.dump$ ]]; then
    echo "migration-backup: unexpected dump name $name" >&2
    exit 1
  fi
done

for name in "${app[0]}" "${sign_in[0]}"; do
  local_size="$(wc -c < "$name" | tr -d ' ')"
  local_sha="$(sha256sum "$name" | cut -d ' ' -f 1)"
  # The container copies stdin to a temporary name, compares size and sha256 with the runner's values (arguments), and renames only
  # a matching copy. The name goes in as an argument of sh, never into the script text.
  if ! docker run --rm -i -v "$volume:/backups" "$image" sh -c '
    umask 077
    name="$1"; want_size="$2"; want_sha="$3"
    final="/backups/$name"
    partial="$final.partial"
    cat > "$partial" || { rm -f -- "$partial"; exit 1; }
    size="$(wc -c < "$partial")"; size="${size##* }"
    sha="$(sha256sum "$partial")"; sha="${sha%% *}"
    if [ "$size" != "$want_size" ] || [ "$sha" != "$want_sha" ]; then
      echo "migration-backup: $name differs on the host: $size bytes on the host, $want_size bytes here; sha256 $sha on the host, $want_sha here" >&2
      rm -f -- "$partial"
      exit 2
    fi
    mv -- "$partial" "$final"
  ' sh "$name" "$local_size" "$local_sha" < "$name"; then
    echo "migration-backup: the copy of $name failed (see above); the migration does not run" >&2
    exit 1
  fi
  echo "backup copied: $name ($local_size bytes, sha256 checked)"
done

docker run --rm -v "$volume:/backups" "$image" sh -c '
  cd /backups || exit 1
  for kind in pflanzendex keycloak; do
    ls -1t "$kind"-*.dump 2>/dev/null | tail -n +"$(($1 + 1))" | while IFS= read -r old; do rm -f -- "$old"; done
  done' sh "$keep"
echo "backups kept: newest $keep of each kind"
