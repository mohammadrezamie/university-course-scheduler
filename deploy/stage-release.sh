#!/usr/bin/env bash
# Stage an exact committed revision into a new release directory. No activation.
set -euo pipefail
umask 022
if [[ $# != 2 || ! "$1" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Usage: bash deploy/stage-release.sh FULL_COMMIT_SHA /absolute/releases/root' >&2
  exit 2
fi
sha="$1"
root="$2"
[[ "$root" = /* && -d "$root" && ! -L "$root" ]] || { echo 'Existing release root required' >&2; exit 2; }
# Refuse aliases, symlink ancestors, other projects and broad/shared roots.
[[ "$root" = "$(realpath -e -- "$root")" && "$root" = */vahedchi-scheduler/releases ]] || { echo 'Dedicated canonical vahedchi-scheduler/releases root required' >&2; exit 2; }
[[ "$(id -u)" != 0 ]] || { echo 'Stage as the unprivileged release operator, never root' >&2; exit 2; }
repo="$(git rev-parse --show-toplevel)"
[[ "$(git -C "$repo" rev-parse --verify "$sha^{commit}")" = "$sha" ]] || exit 2
[[ "$(git -C "$repo" show "$sha:package.json" | node -e 'let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>console.log(JSON.parse(s).name));')" = university-course-scheduler ]] || { echo "Wrong application repository" >&2; exit 2; }
dest="$root/$sha"
# mkdir is exclusive: never overwrite or delete any old release or database.
mkdir -- "$dest"
# Allowlist runtime paths; exclude .git, local data, generated previews and credentials.
git -C "$repo" archive "$sha" src scripts web package.json deploy/check-health.cjs | tar -xf - -C "$dest"
printf '%s\n' "$sha" > "$dest/RELEASE_SHA"
node --check "$dest/scripts/shared-pilot.js"
node --check "$dest/src/local-server.js"
node --check "$dest/deploy/check-health.cjs"
echo "Staged $sha only; verify before activation. No service or symlink changed."
