#!/usr/bin/env bash
# Content tags of the seven GHCR images (TE-22, #2965). Each image gets the tag h-<first 20 hex digits of its sha256>, computed
# from the inputs that the image is built from (scripts/image-inputs.txt): its Dockerfile, the files it copies, the build
# arguments that change the bundle. The commit SHA is never an input, so a commit that touches none of them keeps every tag:
# the build finds the image in GHCR and skips it, and the host recreates only the services whose image changed.
# The files are read from the tree that is checked out (in CI: the checkout of the deploy SHA); a missing input fails, it is
# never skipped (P-10).
# Usage: image-tags.sh tags               IMAGE_TAG_<NAME>=<tag> for each image, in the order of `names`
#        image-tags.sh names              the seven image names
#        image-tags.sh build-args <name>  KEY=value of each build argument of the image that its tag covers
# Env:   AUTH_URL and APP_URL (the build arguments of web; required for web); IMAGE_TAGS_ROOT (default app/) and IMAGE_INPUTS
#        (default scripts/image-inputs.txt next to this script): the tests use a fixture tree.
# Exit 0 = printed, 1 = an input is missing or unreadable (nothing printed), 2 = usage error.
set -euo pipefail

root="${IMAGE_TAGS_ROOT:-$(cd "$(dirname "$0")/../../.." && pwd)}"
inputs="${IMAGE_INPUTS:-$(dirname "$0")/image-inputs.txt}"
names=(api web proxy proxy-mail keycloak db-init tailscale)
# sha256sum on Linux, shasum on macOS: the same output format ("<hash>  <file>").
if command -v sha256sum > /dev/null 2>&1; then hash_cmd=(sha256sum); else hash_cmd=(shasum -a 256); fi

fail() {
  echo "image-tags: $1" >&2
  exit 1
}

usage() {
  echo "usage: image-tags.sh tags | names | build-args <name>" >&2
  exit 2
}

# sha256 of standard input, the hash only.
digest() {
  "${hash_cmd[@]}" | cut -d' ' -f1
}

# The variable of an image: IMAGE_TAG_<NAME>, the name in capitals with the dashes as underscores (proxy-mail: IMAGE_TAG_PROXY_MAIL).
var_of() {
  local upper
  upper="$(printf '%s' "$1" | tr '[:lower:]' '[:upper:]')"
  printf 'IMAGE_TAG_%s\n' "${upper//-/_}"
}

# The value of a build argument that the tag covers. The web bundle needs the sign-in and the API address of the environment;
# the workflow passes these values to docker build, so they are computed here once.
build_arg_value() {
  case "$1" in
    VITE_OIDC_AUTHORITY)
      [ -n "${AUTH_URL:-}" ] || fail "AUTH_URL is missing (the web bundle needs it)"
      printf '%s/realms/pflanzendex\n' "$AUTH_URL"
      ;;
    VITE_OIDC_CLIENT_ID) printf 'pflanzendex-web\n' ;;
    VITE_API_URL)
      [ -n "${APP_URL:-}" ] || fail "APP_URL is missing (the web bundle needs it)"
      printf '%s/api\n' "$APP_URL"
      ;;
    *) fail "no value for the build argument $1" ;;
  esac
}

# The hashed description of the inputs of one image: one line per input, in the order of the inputs file. The description is
# the same on every machine for the same tree; a folder is listed in sorted order.
describe() {
  local want="$1" name kind value list path hash hashes arg
  if ! grep -q "^$want[[:space:]]" "$inputs"; then fail "no inputs for $want in $inputs"; fi
  while read -r name kind value; do
    [ "$name" = "$want" ] || continue
    case "$kind" in
      dockerfile | file)
        path="$root/$value"
        [ -f "$path" ] || fail "input of $want is missing: $value"
        hash="$(digest < "$path")" || fail "input of $want cannot be read: $value"
        printf 'file %s %s\n' "$value" "$hash"
        ;;
      dir)
        [ -d "$root/$value" ] || fail "folder of $want is missing: $value"
        list="$(cd "$root" && find "$value" \( -name node_modules -o -name dist -o -name coverage \) -prune -o -type f -print | LC_ALL=C sort)"
        [ -n "$list" ] || fail "folder of $want has no files: $value"
        # One hash command for the whole folder (the web folder has thousands of files); the lines keep the sorted order.
        hashes="$(cd "$root" && tr '\n' '\0' <<< "$list" | xargs -0 "${hash_cmd[@]}")" || fail "folder of $want cannot be read: $value"
        printf '%s\n' "$hashes" | awk '{ print "file", $2, $1 }'
        ;;
      literal) printf 'literal %s\n' "$value" ;;
      buildarg)
        arg="$(build_arg_value "$value")" || exit 1
        printf 'buildarg %s %s\n' "$value" "$arg"
        ;;
      *) fail "unknown kind '$kind' in $inputs" ;;
    esac
  done < "$inputs"
}

# The tag of one image: h- and the first 20 hex digits of the sha256 of its description.
tag_of() {
  local desc
  desc="$(describe "$1")" || exit 1
  printf 'h-%s\n' "$(printf '%s\n' "$desc" | digest | cut -c1-20)"
}

is_image() {
  local name
  for name in "${names[@]}"; do [ "$name" = "$1" ] && return 0; done
  return 1
}

case "${1:-}" in
  names)
    [ "$#" -eq 1 ] || usage
    printf '%s\n' "${names[@]}"
    ;;
  tags)
    [ "$#" -eq 1 ] || usage
    lines=()
    for name in "${names[@]}"; do
      tag="$(tag_of "$name")" || exit 1
      lines+=("$(var_of "$name")=$tag")
    done
    printf '%s\n' "${lines[@]}"
    ;;
  build-args)
    [ "$#" -eq 2 ] || usage
    is_image "$2" || fail "unknown image: $2"
    args=()
    while read -r name kind value; do
      [ "$name" = "$2" ] && [ "$kind" = buildarg ] || continue
      arg="$(build_arg_value "$value")" || exit 1
      args+=("$value=$arg")
    done < "$inputs"
    if [ "${#args[@]}" -gt 0 ]; then printf '%s\n' "${args[@]}"; fi
    ;;
  *) usage ;;
esac
