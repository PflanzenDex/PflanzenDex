#!/usr/bin/env bash
# Secret scan (QG-S1): gitleaks over the full git history. Same command locally and in CI (FR-QG-01).
# Issue 3465: the pre-push hook names the commits it pushes in SECRETS_COMMITS (full hashes, separated by spaces). Then only the
# commits are scanned that origin does not have yet: the worktrees share one history, and an unpushed commit of another worktree
# must not stop this push. CI ignores the variable and always scans the full history.
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
bin="$("$root/tools/lint/tool.sh" gitleaks)"
scope=()
scanned="the history"
if [ -n "${SECRETS_COMMITS:-}" ] && [ -z "${CI:-}" ]; then
  read -r -a commits <<<"$SECRETS_COMMITS"
  for commit in "${commits[@]:-}"; do
    [[ "$commit" =~ ^([0-9a-f]{40}|[0-9a-f]{64})$ ]] || {
      echo "QG-S1: SECRETS_COMMITS takes full commit hashes only, nothing was scanned." >&2
      exit 1
    }
  done
  # gitleaks exits 0 when git cannot read a commit, so git itself reads the range first.
  count="$(git -C "$root" rev-list --count "${commits[@]}" --not --remotes=origin)" || {
    echo "QG-S1: git cannot read the pushed commits, nothing was scanned." >&2
    exit 1
  }
  # The first two options are the ones gitleaks sets itself when it gets no --log-opts.
  scope=(--log-opts "--full-history --diff-filter=tuxdb ${commits[*]} --not --remotes=origin")
  scanned="the $count pushed commit(s) that origin does not have yet"
fi
# Full history: a secret that was ever committed stays a finding until it is revoked and explicitly ignored with a reason.
"$bin" git "$root" --redact --no-banner --log-level warn ${scope[@]+"${scope[@]}"} || {
  echo "QG-S1: secret found. Revoke it and remove it from the code; exceptions only with a reason in .gitleaksignore." >&2
  exit 1
}
echo "QG-S1: no secrets in $scanned"
