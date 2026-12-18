# Alpha runtime package build — owner priority 2026-12-18

Source: published v0.12.0-alpha.1, exact efa539021dfd6a8245ea27408298f87566c5b70b. #203 requests executable installation packaging before further feature development. The build reproduces the optimized binary, typed frontend, non-promotable application archive, and sandboxed renderer from previously successful independent CI comparisons. It preserves exact byte and lock checks and separates runtime dependencies from application code. Outputs are explicitly review-only Actions artifacts, not production release assets: draft third-party notices, host-specific compatibility, signed promotion and actual live profile/activation approvals remain unverified. No build tooling or source repository is to be installed on the host. Normal reviewed promotion must create the runtime-only projection and transfer receipt; the rehearsal archive cannot be staged by the release tools. Never invent approvals or real credentials.

Once reviewed, create a fresh production-profile archive, use scoped_release.py promote --runtime-only with independently held signed reviews, build the deterministic runtime transfer archive, and verify a separately reviewed renderer distribution. Host installation and configuration are separate. See deploy/scoped/README.md and docs/RELEASE_READINESS.md. No server action authorized by these artifacts.

## Off-host replay of the published source baseline

[Build 50277040124](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/50277040124) used workflow commit 49e68b5033e2be57e5438b357dab928f4d7df05a. Its application and renderer jobs checked out the older tagged source above. Download artifacts 17217512595 and 17218231224 separately during retention. Verify each ZIP before unpacking into separate empty private directories. Run sha256sum -c SHA256SUMS inside each directory.

| Item | SHA-256 |
| --- | --- |
| Application ZIP | 4b7e16ae3679eb08b461d762d37a950233638247e361d6ceaf47c1901d52b6d8 |
| Renderer ZIP | 4820cd0e263f3c5584319ffbefca7421032271fdf789932af3492334306c370f |
| Application tar.gz | 7282a6716c25db3e8cd94dd90e80d5298b68cad26f146e0a9052bebc0cda4292 |
| Renderer tar.gz | 9f6189802be962b7e87365b33badcba47ea16d3eb4579349b840824f299d4024 |
| Renderer manifest | 3860a9a164da0394cfe4f3a59d8717174df181b7c080a5ba429c65fc2cc462ba |

Use a disposable non-root Linux x86_64 builder with Node and Python, no live data or secrets. From the repository containing the replay script, with APP_ARCHIVE pointing to the absolute verified application tar.gz path, run:

```sh
set -eu
builder="$PWD"
scratch="$(mktemp -d)"
git worktree add --detach "$scratch/source" efa539021dfd6a8245ea27408298f87566c5b70b
(cd "$scratch/source" && python3 "$builder/scripts/replay_alpha_012.py" "$APP_ARCHIVE")
git worktree remove "$scratch/source"
rmdir "$scratch"
```

The off-host process test passed on the extracted optimized executable, including 205 synthetic files, migration, stale-write rejection, encrypted backup, tamper rejection, restore and session retirement. The test only materializes the pinned executable and two typed assets temporarily. No deployment tree or promotion receipt is created. The renderer archive still contains upstream TypeScript declarations. Review notices and reduce the distribution before production qualification.
