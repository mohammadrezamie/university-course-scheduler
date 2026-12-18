#!/usr/bin/env bash
# Off-host disposable CI only. No installation or activation on a host.
set -euo pipefail
umask 077
[[ "$#" == 1 && "$1" == /* && ! -e "$1" ]]
[[ "$(id -u)" != 0 && "$(uname -s)" == Linux && "$(uname -m)" == x86_64 ]]
[[ "$(node --version)" == v26.15.0 ]]
source_root="$(git rev-parse --show-toplevel)"
commit="$(git rev-parse HEAD)"
work="$(mktemp -d)"
trap 'chmod -R u+rwX "$work"; rm -rf -- "$work"' EXIT
evidence="$1"
mkdir "$evidence"
printf '%s\n' "$commit" > "$evidence/tested-commit.txt"
{
  cat /etc/os-release
  uname -srmo
  python3 --version
  node --version
  for setting in kernel.apparmor_restrict_unprivileged_userns kernel.unprivileged_userns_clone user.max_user_namespaces; do
    sysctl "$setting" 2>/dev/null || printf '%s unavailable\n' "$setting"
  done
} > "$evidence/runner-platform.txt"
printf '%s\n' 'Disposable builder only. No global sandbox policy change; exact platform evidence, not host acceptance.' > "$evidence/scope.txt"
printf '%s\n' 'pending' > "$evidence/qualification-stage.txt"
mkdir "$work/install" "$work/cache" "$work/renderer"
root="$work/renderer"
lockdir="$source_root/deploy/renderer-lock"
cp -- "$lockdir/package.json" "$lockdir/package-lock.json" "$work/install/"
cp -- "$lockdir/package-lock.json" "$evidence/renderer-lock-candidate.json"
sha256sum "$lockdir/package-lock.json" | cut -d ' ' -f1 > "$evidence/renderer-lock.sha256"
(
  cd "$work/install"
  # The committed candidate lock is unchanged and awaits independent review.
  npm ci --ignore-scripts --no-audit --fund=false
  cmp package-lock.json "$lockdir/package-lock.json"
  npm audit --omit=dev --audit-level=high --json > "$evidence/renderer-npm-audit.json"
  node -e 'for(const p of ["playwright","playwright-core"]){if(require(p+"/package.json").version!=="1.66.0")throw Error("Unexpected renderer package")}'
  PLAYWRIGHT_BROWSERS_PATH="$work/cache" node node_modules/playwright/cli.js install --with-deps --only-shell chromium
)
cmp "$work/install/package-lock.json" "$lockdir/package-lock.json"
node_bin="$(realpath "$(command -v node)")"
node_root="$(dirname "$(dirname "$node_bin")")"
mkdir -p "$root/node/bin" "$root/node_modules" "$root/browsers"
cp -- "$node_bin" "$root/node/bin/node"
cp -- "$node_root/LICENSE" "$root/node/LICENSE"
for package in playwright playwright-core; do
  # Filter only the off-host copy. Keep all notices, manifests and runtime modules.
  tar -C "$work/install/node_modules" --anchored \
    --exclude="$package/bin" --exclude="$package/types" --exclude="$package/lib/tools/skills" \
    --exclude="$package/README.md" --exclude="$package/*.ts" --exclude="$package/cli.js" \
    --exclude="$package/test.js" --exclude="$package/test.mjs" -cf - "$package" |
    tar --no-same-owner -C "$root/node_modules" -xf -
done
shopt -s nullglob
set -- "$work/cache"/chromium_headless_shell-*
[[ "$#" == 1 && -d "$1" && ! -L "$1" ]]
cp -a -- "$1" "$root/browsers/"
if [[ -n "$(find "$root" ! -type f ! -type d -print -quit)" ]]; then
  echo 'Unexpected renderer special entry' >&2
  exit 1
fi
find "$root" -type f -perm /111 -exec chmod 0500 {} +
find "$root" -type f ! -perm /111 -exec chmod 0400 {} +
find "$root" -type d -exec chmod 0500 {} +
# License permissions are not executable, independent of the builder toolcache.
chmod 0400 "$root/node/LICENSE"
python3 "$source_root/scripts/scoped_renderer_inventory.py" inventory "$root" --commit "$commit" > "$evidence/renderer-manifest.json"
digest="$(sha256sum "$evidence/renderer-manifest.json" | cut -d ' ' -f1)"
printf '%s\n' "$digest" > "$evidence/renderer-manifest.sha256"
# Private archive of our own verified tree; never upload the archive.
tar --format=gnu --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C "$work" -cf "$work/renderer.tar" renderer
sha256sum "$work/renderer.tar" | cut -d ' ' -f1 > "$evidence/renderer-archive.sha256"
mkdir "$work/replay"
tar --no-same-owner -xf "$work/renderer.tar" -C "$work/replay"
replay="$work/replay/renderer"
python3 "$source_root/scripts/scoped_renderer_inventory.py" verify "$replay" --commit "$commit" --manifest "$evidence/renderer-manifest.json" --sha256 "$digest"
printf '%s\n' 'verified-transfer; sandbox smoke pending' > "$evidence/qualification-stage.txt"
env -u NODE_PATH PLAYWRIGHT_BROWSERS_PATH="$replay/browsers" "$replay/node/bin/node" - "$replay" <<'NODE' > "$evidence/renderer-smoke.json"
const assert = require("node:assert/strict"), path = require("node:path");
const root = process.argv[2];
assert.equal(process.versions.node,"26.15.0");
const p = path.join(root,"node_modules/playwright");
assert.equal(require(p+"/package.json").version,"1.66.0");
(async()=>{
  const browser = await require(p).chromium.launch({headless:true,chromiumSandbox:true});
  try{
    const page=await browser.newPage({offline:true});
    await page.route("**/*",route=>route.abort());
    await page.setContent("<html lang=fa dir=rtl><meta charset=utf-8><h1>واحدچی</h1></html>");
    assert.equal(await page.locator("h1").textContent(),"واحدچی");
    const png=await page.screenshot();
    assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
    console.log(JSON.stringify({syntheticOnly:true,publicationAllowed:false,node:process.versions.node,playwright:"1.66.0",chromium:browser.version(),pngBytes:png.length,sandboxRequested:true,offlinePage:true}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
NODE
env -u NODE_PATH -u NODE_OPTIONS "$replay/node/bin/node" "$source_root/tests/scoped-renderer-entrypoint-process.cjs" "$source_root" "$replay" "$work" > "$evidence/renderer-entrypoint.json"
if [[ -n "${VAHEDCHI_COMBINED_DEBUG_CANDIDATE:-}" ]]; then
  env -u NODE_PATH -u NODE_OPTIONS "$replay/node/bin/node" "$source_root/tests/scoped-combined-runtime-process.cjs" "$source_root" "$replay" "$work" "$VAHEDCHI_COMBINED_DEBUG_CANDIDATE" > "$evidence/combined-runtime.json"
fi
printf '%s\n' 'verified-transfer; sandbox-requested offline PNG smoke passed' > "$evidence/qualification-stage.txt"
printf '%s\n' 'Disposable builder-only rehearsal. Committed candidate dependency lock; independent provenance, license, OS compatibility and actual host acceptance remain required. No runtime archive uploaded.' >> "$evidence/scope.txt"
