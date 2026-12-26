#!/usr/bin/env bash
# TE-23 (#3219): the commit the host runs, kept in the named volume pflanzendex_deploystate (file deployed-commit). An automatic run
# reads it to see whether its commit is older than the deployed one (FR-QG-14) and whether a migration needs a backup first; a deploy
# writes it only after its smoke test passed. Runs with the docker of DOCKER_HOST (the SSH context of the deploy job).
#   deploy-record.sh read          prints the recorded full commit, or nothing when none is recorded; a value that is not a commit fails
#   deploy-record.sh write <sha>   records <sha> (40 lower-case hex digits); the value goes over stdin, never into a shell string
# DEPLOY_RECORD_VOLUME and DEPLOY_RECORD_IMAGE override the volume and the image (tests).
set -euo pipefail

volume="${DEPLOY_RECORD_VOLUME:-pflanzendex_deploystate}"
image="${DEPLOY_RECORD_IMAGE:-alpine:3.25.0@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc}"
commit_pattern='^[0-9a-f]{40}$'

case "${1:-}" in
  read)
    recorded="$(docker run --rm -v "$volume:/state:ro" "$image" \
      sh -c 'if [ -f /state/deployed-commit ]; then cat /state/deployed-commit; fi')"
    if [ -n "$recorded" ] && [[ ! "$recorded" =~ $commit_pattern ]]; then
      echo "deploy-record: the recorded value is not a commit sha, the record must be repaired by hand" >&2
      exit 1
    fi
    printf '%s' "$recorded"
    ;;
  write)
    sha="${2:-}"
    if [[ ! "$sha" =~ $commit_pattern ]]; then
      echo "deploy-record: write needs a full commit sha" >&2
      exit 2
    fi
    printf '%s\n' "$sha" | docker run --rm -i -v "$volume:/state" "$image" \
      sh -c 'cat > /state/deployed-commit.tmp && mv /state/deployed-commit.tmp /state/deployed-commit'
    ;;
  *)
    echo "usage: deploy-record.sh read | write <sha>" >&2
    exit 2
    ;;
esac
