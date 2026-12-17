#!/usr/bin/env bash
set -Eeuo pipefail

profile="$(cd "$(dirname "$0")/.." && pwd)/deploy/scoped/apparmor/vahedchi-chromium-headless"
evidence="${1:?evidence directory required}"
sysctl_path=/proc/sys/kernel/apparmor_restrict_unprivileged_userns
probe=/opt/vahedchi/renderer/releases/.apparmor-check/browsers/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell
probe_root=/opt/vahedchi/renderer/releases/.apparmor-check

[[ "$(id -u)" != 0 ]]
[[ -r "$sysctl_path" ]]
before="$(cat "$sysctl_path")"
[[ "$before" == 1 ]] || { echo "Ubuntu 24.04 userns restriction is not enabled on this runner" >&2; exit 1; }
command -v apparmor_parser >/dev/null
command -v unshare >/dev/null
sudo aa-status --enabled

if sudo test -e "$probe_root"; then
  echo "Refusing pre-existing AppArmor probe path" >&2
  exit 1
fi
cleanup() {
  sudo apparmor_parser -R "$profile" >/dev/null 2>&1 || true
  sudo rm -rf -- "$probe_root"
}
trap cleanup EXIT

sudo install -d -o root -g root -m 0755 "$(dirname "$probe")"
sudo install -o root -g root -m 0555 "$(command -v unshare)" "$probe"
sudo apparmor_parser -r "$profile"
"$probe" -Ur true
after="$(cat "$sysctl_path")"
[[ "$after" == "$before" ]]

mkdir -p "$evidence"
{
  printf 'kernel.apparmor_restrict_unprivileged_userns=%s\n' "$after"
  printf 'profile_sha256='
  sha256sum "$profile" | cut -d ' ' -f1
  printf 'probe=unshare -Ur true\n'
  printf 'probe_result=success\n'
  printf 'probe_path=%s\n' "$probe"
  printf 'profile_result=loaded\n"
} > "$evidence/apparmor-profile.txt"
sudo aa-status --profiled | grep -F 'chrome-headless-shell' > "$evidence/apparmor-status.txt"
