#!/usr/bin/env bash
# Writes the settings of one deploy to a file that the runner sources and Compose reads (TE-21, #2832; replaces apply-env.sh,
# which edited the host's .env). The Deploy workflow sends the allowlisted GitHub environment settings on stdin, so they never
# appear on a command line, in `ps` or in a log.
# Usage: compose-env.sh <target-file>      stdin: one KEY=value per line
# The target is written as a new file (the runner keeps no .env, so there is nothing to merge and no backup): mode 0600, in
# the folder of the target, moved into place at once. Each value is validated as apply-env.sh did (key pattern, no control
# character, no single quote, no trailing backslash, at most 4096 characters, no key twice, no empty value). A plain value
# is written as it is; any other is written in single quotes, which the shell and Compose read literally. `~` is quoted too:
# the shell expands a leading `~` in an assignment.
# Output: key names and `added` only, never a value. Exit 0 = written (or no keys given), 1 = invalid input or failed write
# (the target is left untouched).
set -euo pipefail
umask 077

fail() { echo "ERROR: compose-env: $1" >&2; exit 1; }

target="${1:-}"
[ -n "$target" ] || fail "usage: compose-env.sh <target-file>"
dir="$(dirname "$target")"
[ -d "$dir" ] || fail "folder of the target does not exist: $dir"
if [ -e "$target" ] && [ ! -f "$target" ]; then fail "target is not a regular file: $target"; fi

keys=()
lines=()
declare -A seen=()

# Reads and validates stdin completely before anything is written.
while IFS= read -r line || [ -n "$line" ]; do
  [ -n "$line" ] || continue
  case "$line" in
    [A-Z]*=*) ;;
    *) fail "invalid input line (expected KEY=value, key in capital letters)" ;;
  esac
  key="${line%%=*}"
  value="${line#*=}"
  [[ "$key" =~ ^[A-Z][A-Z0-9_]{0,63}$ ]] || fail "invalid key name: ${key:0:64}"
  [ -z "${seen[$key]:-}" ] || fail "key given twice: $key"
  [ -n "$value" ] || fail "empty value for $key (an empty value is not sent)"
  # Control characters (newline, carriage return, tab, ...) and single quotes are refused: the file is sourced by the shell and
  # read by Compose, so they would split the line or end the quoting.
  if [[ "$value" =~ [[:cntrl:]] ]]; then fail "value of $key contains a control character"; fi
  case "$value" in *"'"*) fail "value of $key contains a single quote" ;; esac
  # Compose reads a backslash right before the closing quote as an escaped quote and then fails on the whole file.
  case "$value" in *\\) fail "value of $key ends with a backslash" ;; esac
  [ "${#value}" -le 4096 ] || fail "value of $key is longer than 4096 characters"
  seen[$key]=1
  keys+=("$key")
  if [[ "$value" =~ ^[A-Za-z0-9_@%+=:,./-]+$ ]]; then
    lines+=("$key=$value")
  else
    lines+=("$key='$value'")
  fi
done

tmp="$(mktemp "$dir/.compose-env.XXXXXX")"
trap 'rm -f "$tmp"' EXIT
for entry in "${lines[@]+"${lines[@]}"}"; do printf '%s\n' "$entry" >> "$tmp"; done
chmod 600 "$tmp"
mv -f "$tmp" "$target"
trap - EXIT

if [ "${#keys[@]}" -eq 0 ]; then echo "compose-env: no keys given, empty file written"; exit 0; fi
for key in "${keys[@]}"; do echo "compose-env: $key added"; done
