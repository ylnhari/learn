"""Regression tests for automatic discovery and fail-closed CI execution."""

from contextlib import redirect_stderr, redirect_stdout
import io
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import run_checks


class RunnerTests(unittest.TestCase):
    def test_discovers_new_checks_and_tests_without_importing_helpers(self):
        with tempfile.TemporaryDirectory(prefix="review checks ") as tmp:
            root = Path(tmp)
            scripts = root / "scripts"
            scripts.mkdir()
            for name in ("check_future.py", "check_posts.py"):
                (scripts / name).write_text(
                    'if __name__ == "__main__":\n    raise SystemExit(0)\n',
                    encoding="utf-8", newline="\r\n",
                )
            (scripts / "check_helper.py").write_text(
                'raise RuntimeError("must not import helpers")\n', encoding="utf-8")
            (scripts / "test_check_future.py").write_text("", encoding="utf-8")
            with redirect_stdout(io.StringIO()) as output:
                commands = run_checks.discover_commands(root)
            self.assertEqual(commands[:2], [
                ["scripts/check_future.py"], ["scripts/check_posts.py", "--browser"]])
            self.assertIn("test_check_*.py", commands[-1])
            self.assertIn("Import-only helper: check_helper.py", output.getvalue())
            (scripts / "check_broken.py").write_text("if broken syntax", encoding="utf-8")
            with self.assertRaises(SyntaxError):
                run_checks.discover_commands(root)

    def test_empty_discovery_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaisesRegex(ValueError, "No standalone"):
                run_checks.discover_commands(Path(tmp))

    def test_failures_and_timeouts_do_not_hide_later_results(self):
        commands = [["scripts/check_first.py"], ["scripts/check_second.py"]]
        for first in (subprocess.CompletedProcess([], 2),
                      subprocess.TimeoutExpired("check", 1), OSError("cannot launch")):
            with self.subTest(first=first), \
                    patch.object(run_checks, "discover_commands", return_value=commands), \
                    patch.object(run_checks.subprocess, "run", side_effect=[
                        first, subprocess.CompletedProcess([], 0)]) as run, \
                    redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                self.assertEqual(run_checks.main(), 1)
                self.assertEqual(run.call_count, 2)
                self.assertEqual(run.call_args.kwargs["cwd"], run_checks.ROOT)
                self.assertEqual(run.call_args.kwargs["env"]["PYTHONUTF8"], "1")
                self.assertGreater(run.call_args.kwargs["timeout"], 0)


if __name__ == "__main__":
    unittest.main()
