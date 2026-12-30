#!/usr/bin/env python3
"""Run review checks locally and in CI (Python 3.12+, Node, Chromium).

Setup: python -m pip install -r scripts/requirements-checks.txt
       python -m playwright install chromium
Run:   python scripts/run_checks.py

Every scripts/check_*.py with a top-level __main__ guard is a standalone
check; modules without that guard are reported as import-only helpers.
Tests use unittest discovery, so they do not need a __main__ guard.
All checks run even after a failure; any failure or timeout fails the suite.
"""

from __future__ import annotations

import ast
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
CHECK_TIMEOUT = 15 * 60


def is_standalone(path: Path) -> bool:
    tree = ast.parse(path.read_text(encoding="utf-8-sig"), filename=str(path))
    for node in tree.body:
        if not isinstance(node, ast.If) or not isinstance(node.test, ast.Compare):
            continue
        test = node.test
        if len(test.ops) != 1 or not isinstance(test.ops[0], ast.Eq):
            continue
        left, right = test.left, test.comparators[0]
        for name, value in ((left, right), (right, left)):
            if (isinstance(name, ast.Name) and name.id == "__name__"
                    and isinstance(value, ast.Constant) and value.value == "__main__"):
                return True
    return False


def discover_commands(root: Path) -> list[list[str]]:
    scripts = root / "scripts"
    commands = []
    for path in sorted(scripts.glob("check_*.py")):
        if not is_standalone(path):
            print(f"Import-only helper: {path.name}", flush=True)
            continue
        command = [f"scripts/{path.name}"]
        if path.name == "check_posts.py":
            command.append("--browser")
        commands.append(command)
    if not commands:
        raise ValueError("No standalone scripts/check_*.py checks found")
    if not any(scripts.glob("test_check_*.py")):
        raise ValueError("No scripts/test_check_*.py tests found")
    commands.append(["-m", "unittest", "discover", "-s", "scripts",
                     "-p", "test_check_*.py", "-v"])
    return commands


def main() -> int:
    try:
        commands = discover_commands(ROOT)
    except (OSError, SyntaxError, ValueError) as exc:
        print(f"FAILED: discovery: {exc}", file=sys.stderr)
        return 1

    env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8",
               PYTHONUNBUFFERED="1")
    failed = []
    for command in commands:
        label = " ".join(command)
        print(f"\n>>> python {label}", flush=True)
        try:
            result = subprocess.run([sys.executable, *command], cwd=ROOT,
                                    env=env, timeout=CHECK_TIMEOUT, check=False)
            if result.returncode:
                failed.append(f"{label} (exit {result.returncode})")
        except (OSError, subprocess.TimeoutExpired) as exc:
            failed.append(f"{label} ({exc})")
    if failed:
        print("\nFAILED:\n  " + "\n  ".join(failed), file=sys.stderr)
        return 1
    print(f"\nOK: all {len(commands)} check/test commands passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
