"""Assert the production-shaped projection never accidentally becomes a review tree."""
import contextlib
import io
import re
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import scoped_release as release
import scoped_candidate_preflight as preflight


class RuntimePromotionTests(unittest.TestCase):
    def test_all_release_qualification_workflows_run_on_main_and_lane(self):
        names = (
            "runtime-only-contract.yml",
            "scoped-combined-runtime.yml",
            "scoped-optimized-qualification.yml",
            "scoped-renderer-runtime.yml",
            "scoped-proxy-rehearsal.yml",
        )
        root = Path(__file__).resolve().parents[1]
        for name in names:
            with self.subTest(workflow=name):
                source = (root / ".github" / "workflows" / name).read_text()
                match = re.search(r"(?m)^  push:\n((?:    .*\n)+)", source)
                self.assertIsNotNone(match, "Missing push trigger")
                branches = re.findall(r"(?m)^      - ([^\n]+)$", match.group(1))
                self.assertIn("main", branches)
                self.assertIn("validation/v1-live-profile", branches)

    def test_exact_runtime_payload(self):
        expected = {
            "bin/vahedchi-laravel-storage-research",
            "LICENSE", "licenses/DarsChin-MIT.txt", "licenses/rust-notices.txt",
            "assets/fonts/estedad/OFL.txt", "assets/fonts/estedad/Estedad-variable.woff2",
            *("assets/branding/" + name for name in (
                "vahedchi-icon.svg", "aidarc.webp", "azad-university.webp",
                "science-research-branch.webp", "takin.webp", "takinpro.webp", "takintech.webp")),
            *("research/laravel-rust-storage/browser/" + name for name in (
                "client.js", "ui.js", "index.html", "style.css")),
            *("research/laravel-rust-storage/typed-ui/" + name for name in (
                "dist/typed-views.js", "dist/typed-views.css", "typed-runtime-notices.txt")),
            *("src/" + name for name in (
                "scoped-export-http.cjs", "scoped-student-png.cjs", "scoped-export-bridge.js",
                "scoped-print-workbook.js", "education-report.js", "export-files.js", "registration-rounds.js")),
            "deploy/scoped/export-rehearsal.cjs", "deploy/scoped/check-health.cjs",
        }
        self.assertEqual(preflight.RUNTIME_FILES, expected)
        self.assertEqual(len(expected), 29)
        self.assertLess(expected, preflight.RELEASE_FILES)
        self.assertEqual(preflight.RUNTIME_RECEIPT, "runtime-receipt.json")

    def args(self, **overrides):
        return SimpleNamespace(**({
            "archive": Path("/offhost/archive"), "sha256": "a" * 64, "commit": "b" * 40,
            "scope_sha256": "c" * 64, "trust": Path("/private/trust"),
            "decisions": Path("/private/decisions"), "checkpoint": Path("/private/checkpoint"),
            "destination": Path("/offhost/stage"),
        } | overrides))

    def test_default_and_explicit_runtime_only(self):
        for args in (self.args(), self.args(runtime_only=True)):
            with self.subTest(args=args), patch.object(release.subprocess, "run") as signed, \
                    patch.object(release, "stage") as stage, patch.object(release, "bounded", return_value=b"receipt"), \
                    patch.object(release, "verify_runtime") as verify, contextlib.redirect_stdout(io.StringIO()):
                release.promote(args)
                signed.assert_called_once()
                stage.assert_called_once_with(args.archive, args.sha256, args.commit, args.destination,
                                              release=True, runtime_only=True)
                verify.assert_called_once_with(args.destination / preflight.ROOT,
                                               release.digest(b"receipt"), args.sha256, args.commit)

    def test_explicit_review_tree_only(self):
        args = self.args(review_only=True)
        with patch.object(release.subprocess, "run"), patch.object(release, "stage") as stage, \
                patch.object(release, "verify_runtime") as verify, contextlib.redirect_stdout(io.StringIO()):
            release.promote(args)
            stage.assert_called_once_with(args.archive, args.sha256, args.commit, args.destination,
                                          release=True, runtime_only=False)
            verify.assert_not_called()

    def test_failed_decisions_never_stage(self):
        with patch.object(release.subprocess, "run", side_effect=RuntimeError("refused")), \
                patch.object(release, "stage") as stage:
            with self.assertRaises(RuntimeError):
                release.promote(self.args())
            stage.assert_not_called()


if __name__ == "__main__":
    unittest.main()
