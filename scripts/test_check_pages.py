#!/usr/bin/env python3
"""Fixture and ratchet tests for scripts/check_pages.py.

Dependencies: Python standard library + Playwright for Python (Chromium).
Run from the repo root:
  python scripts/test_check_pages.py
"""

from __future__ import annotations

import json
import struct
import subprocess
import sys
import tempfile
import unittest
import zlib
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
CHECK_PAGES = SCRIPTS_DIR / "check_pages.py"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import check_pages  # noqa: E402


def make_png(width: int, height: int, rgb: tuple[int, int, int] = (120, 140, 160)) -> bytes:
    """Create a minimal valid RGB PNG using only the Python standard library."""

    def chunk(ctype: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    raw_row = b"\x00" + bytes(rgb) * width
    idat = zlib.compress(raw_row * height)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def write_fixtures(root: Path) -> None:
    """Write one clean page and one minimal page violating each rule R1-R8."""
    (root / "assets").mkdir(parents=True, exist_ok=True)
    (root / "blog").mkdir(parents=True, exist_ok=True)

    (root / "assets" / "site.css").write_text(
        ":root {\n"
        "  --site-rail-w: 208px;\n"
        "}\n"
        "* { box-sizing: border-box; }\n"
        "html, body { margin: 0; padding: 0; }\n",
        encoding="utf-8",
    )

    (root / "clean.html").write_text(
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        "  <title>Clean</title>\n"
        '  <link rel="icon" href="data:,">\n'
        '  <link rel="stylesheet" href="assets/site.css">\n'
        "</head>\n"
        "<body>\n"
        '  <main style="padding: 16px;">\n'
        "    <h1>Clean page</h1>\n"
        '    <p style="font-size: 16px; max-width: 60ch;">Everything fits cleanly inside the viewport.</p>\n'
        '    <svg id="clean-svg" viewBox="0 0 300 100" width="300" height="100" '
        'style="display:block;max-width:100%;height:auto;">\n'
        '      <rect x="0" y="0" width="300" height="100" fill="#eee"/>\n'
        '      <text x="20" y="55" font-size="20" fill="#111">Readable</text>\n'
        "    </svg>\n"
        "  </main>\n"
        "</body>\n"
        "</html>\n",
        encoding="utf-8",
    )

    (root / "r1.html").write_text(
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        "  <title>R1</title>\n"
        '  <link rel="icon" href="data:,">\n'
        '  <link rel="stylesheet" href="assets/site.css">\n'
        "</head>\n"
        "<body>\n"
        '  <div id="overflow-box" style="width: 3000px; height: 40px; background: #ccc;">Wide</div>\n'
        "</body>\n"
        "</html>\n",
        encoding="utf-8",
    )

    (root / "r2.html").write_text(
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        "  <title>R2</title>\n"
        '  <link rel="icon" href="data:,">\n'
        '  <link rel="stylesheet" href="assets/site.css">\n'
        "</head>\n"
        "<body>\n"
        "  <p>Triggers a runtime error.</p>\n"
        '  <script>throw new Error("fixture boom");</script>\n'
        "</body>\n"
        "</html>\n",
        encoding="utf-8",
    )

    (root / "r3.html").write_text(
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        "  <title>R3</title>\n"
        '  <link rel="icon" href="data:,">\n'
        '  <link rel="stylesheet" href="assets/site.css">\n'
        "</head>\n"
        "<body>\n"
        '  <svg id="r3-svg" viewBox="0 0 1000 400" width="250" height="100" style="display:block;">\n'
        '    <text x="50" y="200" font-size="24" fill="#111">Tiny 123</text>\n'
        '    <text x="300" y="200" font-size="32" fill="#111">Small 456</text>\n'
        "  </svg>\n"
        "</body>\n"
        "</html>\n",
        encoding="utf-8",
    )

    (root / "r4.html").write_text(
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        "  <title>R4</title>\n"
        '  <link rel="icon" href="data:,">\n'
        '  <link rel="stylesheet" href="assets/site.css">\n'
        "</head>\n"
        "<body>\n"
        '  <svg id="r4-svg" viewBox="0 0 200 100" width="200" height="100" '
        'style="display:block;overflow:hidden;">\n'
        '    <text x="160" y="55" font-size="20" fill="#111">Clipped outside</text>\n'
        "  </svg>\n"
        "</body>\n"
        "</html>\n",
        encoding="utf-8",
    )

    (root / "r5.html").write_text(
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        "  <title>R5</title>\n"
        '  <link rel="icon" href="data:,">\n'
        '  <link rel="stylesheet" href="assets/site.css">\n'
        "</head>\n"
        "<body>\n"
        '  <div id="r5-card" style="width: 100px; min-height: 44px; padding: 8px; '
        'border: 1px solid #333; overflow: visible;">\n'
        '    <span id="r5-spill" style="display: inline-block; width: 220px; '
        'white-space: nowrap;">Spill</span>\n'
        "  </div>\n"
        "</body>\n"
        "</html>\n",
        encoding="utf-8",
    )

    (root / "blog" / "tiny.png").write_bytes(make_png(40, 20))
    (root / "blog" / "r6.html").write_text(
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        "  <title>R6</title>\n"
        '  <link rel="icon" href="data:,">\n'
        '  <link rel="stylesheet" href="../assets/site.css">\n'
        "</head>\n"
        "<body>\n"
        '  <img src="tiny.png" alt="Tiny fixture" style="display:block;width:160px;height:auto;">\n'
        "</body>\n"
        "</html>\n",
        encoding="utf-8",
    )

    (root / "r7.html").write_text(
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        "  <title>R7</title>\n"
        '  <link rel="icon" href="data:,">\n'
        '  <link rel="stylesheet" href="assets/site.css">\n'
        "</head>\n"
        "<body>\n"
        '  <svg id="r7-svg" viewBox="0 0 400 200" '
        'style="display:block;min-width:300px;width:300px;max-height:100px;height:100px;">\n'
        '    <rect x="0" y="0" width="400" height="200" fill="#eee"/>\n'
        "  </svg>\n"
        "</body>\n"
        "</html>\n",
        encoding="utf-8",
    )

    (root / "r8.html").write_text(
        "<!doctype html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '  <meta charset="utf-8">\n'
        "  <title>R8</title>\n"
        '  <link rel="icon" href="data:,">\n'
        '  <link rel="stylesheet" href="assets/site.css">\n'
        "  <style>\n"
        "    .sidebar {\n"
        "      position: sticky;\n"
        "      top: 0;\n"
        "      width: 260px;\n"
        "    }\n"
        "  </style>\n"
        "</head>\n"
        "<body>\n"
        '  <aside class="sidebar">Rail</aside>\n'
        "</body>\n"
        "</html>\n",
        encoding="utf-8",
    )


def run_checker(root: Path, *extra_args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [
            sys.executable,
            str(CHECK_PAGES),
            "--root",
            str(root),
            "--jobs",
            "2",
            *extra_args,
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


class RatchetUnitTests(unittest.TestCase):
    def test_resolve_local_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            (root / "assets").mkdir()
            (root / "assets" / "site.css").write_text("body{}", encoding="utf-8")
            (root / "sub dir").mkdir()
            (root / "sub dir" / "index.html").write_text("<h1>Hi</h1>", encoding="utf-8")
            self.assertEqual(
                check_pages.resolve_local_file(root, "/assets/site.css"),
                (root / "assets" / "site.css").resolve(),
            )
            self.assertEqual(
                check_pages.resolve_local_file(root, "/sub%20dir/"),
                (root / "sub dir" / "index.html").resolve(),
            )
            self.assertIsNone(check_pages.resolve_local_file(root, "/missing.js"))
            self.assertIsNone(check_pages.resolve_local_file(root, "/../outside.txt"))
            self.assertIsNone(check_pages.resolve_local_file(root, "/assets/site.css\x00.txt"))

    def test_element_family_strips_text_numbers_and_port(self) -> None:
        self.assertEqual(check_pages.element_family("R3", 'svg#ch1-svg text "Hello 123"'), "svg#ch1-svg")
        self.assertEqual(check_pages.element_family("R3", 'svg#ch1-svg text "42%"'), "svg#ch1-svg")
        self.assertEqual(check_pages.element_family("R3", 'svg#ch1-svg text "a \\"b\\""'), "svg#ch1-svg")
        self.assertEqual(check_pages.element_family("R4", 'svg#ch1-svg text "Clipped 99"'), "svg#ch1-svg")
        self.assertEqual(
            check_pages.element_family("R2", "http://127.0.0.1:54321/assets/missing.js"),
            "http://127.0.0.1/assets/missing.js",
        )
        self.assertEqual(
            check_pages.element_family("R2", "pageerror: line 42 col 7 at http://127.0.0.1:54321/a.js"),
            "pageerror: line <n> col <n> at http://127.0.0.1/a.js",
        )

    def test_build_ratchet_collapses_families(self) -> None:
        violations = [
            {
                "page": "p.html",
                "width": 390,
                "rule": "R3",
                "element": 'svg#ch1-svg text "A"',
                "detail": "effective=8.0px (font=16.0px * scale=0.50)",
            },
            {
                "page": "p.html",
                "width": 390,
                "rule": "R3",
                "element": 'svg#ch1-svg text "B 2"',
                "detail": "effective=6.4px (font=12.8px * scale=0.50)",
            },
            {
                "page": "p.html",
                "width": 1280,
                "rule": "R3",
                "element": 'svg#ch1-svg text "C"',
                "detail": "effective=7.2px (font=14.4px * scale=0.50)",
            },
            {
                "page": "p.html",
                "width": 390,
                "rule": "R1",
                "element": "div.wide",
                "detail": "overflow",
            },
            {
                "page": "p.html",
                "width": 390,
                "rule": "R1",
                "element": "div.wide",
                "detail": "overflow dup",
            },
            {
                "page": "p.html",
                "width": 1280,
                "rule": "R1",
                "element": "div.wide",
                "detail": "overflow",
            },
            {
                "page": "p.css",
                "width": 0,
                "rule": "R8",
                "element": ".sidebar",
                "detail": "sticky rail width",
            },
        ]
        values, _meta = check_pages.build_ratchet(violations)
        self.assertEqual(
            values,
            {
                "p.css|R8|.sidebar": 1,
                "p.html|R1|div.wide": 2,
                "p.html|R3|svg#ch1-svg": 6.4,
            },
        )

    def test_compare_ratchet_semantics(self) -> None:
        baseline = {
            "a.html|R3|svg#worse": 8.0,
            "a.html|R3|svg#same": 8.0,
            "a.html|R3|svg#better": 8.0,
            "a.html|R1|div#worse": 2,
            "a.html|R1|div#same": 2,
            "a.html|R1|div#better": 2,
            "a.html|R4|svg#gone": 1,
            "other.html|R4|svg#unscanned": 1,
        }
        current = {
            "a.html|R3|svg#new": 7.5,
            "a.html|R3|svg#worse": 7.0,
            "a.html|R3|svg#same": 8.0,
            "a.html|R3|svg#better": 9.5,
            "a.html|R1|div#worse": 3,
            "a.html|R1|div#same": 2,
            "a.html|R1|div#better": 1,
        }
        diff = check_pages.compare_ratchet(baseline, current, check_improved_scope={"a.html"})
        self.assertEqual(diff["new"], [("a.html|R3|svg#new", 7.5)])
        self.assertEqual(
            diff["worse"],
            [
                ("a.html|R1|div#worse", 3, 2),
                ("a.html|R3|svg#worse", 7.0, 8.0),
            ],
        )
        self.assertEqual(
            diff["improved"],
            [
                ("a.html|R1|div#better", 1, 2),
                ("a.html|R3|svg#better", 9.5, 8.0),
                ("a.html|R4|svg#gone", None, 1),
            ],
        )

    def test_save_and_load_baseline_sorted_and_legacy_empty_list(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "scripts" / "check_pages_baseline.json"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("[]", encoding="utf-8")
            self.assertEqual(check_pages.load_baseline(path), {})

            check_pages.save_baseline(
                {"b.html|R1|div.wide": 2, "a.html|R3|svg#ch1-svg": 7.5},
                path,
            )
            raw = path.read_text(encoding="utf-8")
            expected = json.dumps(
                {"a.html|R3|svg#ch1-svg": 7.5, "b.html|R1|div.wide": 2},
                indent=2,
                sort_keys=True,
            ) + "\n"
            self.assertEqual(raw, expected)
            self.assertEqual(
                check_pages.load_baseline(path),
                {"a.html|R3|svg#ch1-svg": 7.5, "b.html|R1|div.wide": 2},
            )


class RuleFixturesTests(unittest.TestCase):
    def test_each_rule_r1_to_r8_fails_and_clean_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_fixtures(root)
            baseline_path = root / "scripts" / "check_pages_baseline.json"

            # Without a baseline, every rule R1-R8 is reported as NEW and clean.html is absent.
            initial = run_checker(root)
            self.assertEqual(initial.returncode, 1, initial.stdout + "\n" + initial.stderr)
            self.assertNotIn("clean.html", initial.stderr)
            for rule in ("R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"):
                self.assertIn(f"|{rule}|", initial.stderr, initial.stderr)

            # Write a compact baseline inside the temp directory only.
            upd = run_checker(root, "--update-baseline")
            self.assertEqual(upd.returncode, 0, upd.stdout + "\n" + upd.stderr)
            raw_text = baseline_path.read_text(encoding="utf-8")
            data = json.loads(raw_text)
            self.assertEqual(list(data.keys()), sorted(data.keys()))
            self.assertEqual(raw_text, json.dumps(data, indent=2, sort_keys=True) + "\n")

            # Assert exact (page, rule) pairs: R1-R8 once each, and nothing for clean.html.
            pairs = {tuple(k.split("|", 2)[:2]) for k in data}
            self.assertEqual(
                pairs,
                {
                    ("r1.html", "R1"),
                    ("r2.html", "R2"),
                    ("r3.html", "R3"),
                    ("r4.html", "R4"),
                    ("r5.html", "R5"),
                    ("blog/r6.html", "R6"),
                    ("r7.html", "R7"),
                    ("r8.html", "R8"),
                },
            )
            n_widths = len(check_pages.DEFAULT_WIDTHS)
            self.assertEqual(data["r1.html|R1|div#overflow-box"], n_widths)
            r2_keys = [k for k in data if k.startswith("r2.html|R2|pageerror:")]
            self.assertEqual(len(r2_keys), 1)
            self.assertIn("fixture boom", r2_keys[0])
            self.assertEqual(data[r2_keys[0]], n_widths)
            self.assertEqual(data["r3.html|R3|svg#r3-svg"], 6.0)
            self.assertEqual(data["r4.html|R4|svg#r4-svg"], n_widths)
            self.assertEqual(data["r5.html|R5|div#r5-card > span#r5-spill"], n_widths)
            self.assertEqual(data['blog/r6.html|R6|img[src="tiny.png"]'], n_widths)
            self.assertEqual(data["r7.html|R7|svg#r7-svg"], n_widths)
            self.assertEqual(data["r8.html|R8|.sidebar"], 1)

            # Matching baseline passes with zero new and zero worse.
            same = run_checker(root)
            self.assertEqual(same.returncode, 0, same.stdout + "\n" + same.stderr)
            self.assertIn("0 new, 0 worse", same.stdout)

            # Relaxed baseline passes and prints improved keys.
            relaxed = dict(data)
            relaxed["r3.html|R3|svg#r3-svg"] = 5.0
            relaxed["r1.html|R1|div#overflow-box"] = n_widths + 1
            check_pages.save_baseline(relaxed, baseline_path)
            improved = run_checker(root)
            self.assertEqual(improved.returncode, 0, improved.stdout + "\n" + improved.stderr)
            self.assertIn("IMPROVED:", improved.stdout)
            self.assertIn("r3.html|R3|svg#r3-svg", improved.stdout)
            self.assertIn("r1.html|R1|div#overflow-box", improved.stdout)

            # Tighter baseline fails on worse R3 and worse width count.
            tighter = dict(data)
            tighter["r3.html|R3|svg#r3-svg"] = 7.5
            tighter["r1.html|R1|div#overflow-box"] = 1
            check_pages.save_baseline(tighter, baseline_path)
            worse = run_checker(root)
            self.assertEqual(worse.returncode, 1, worse.stdout + "\n" + worse.stderr)
            self.assertIn("WORSE", worse.stderr)
            self.assertIn("r3.html|R3|svg#r3-svg", worse.stderr)
            self.assertIn("r1.html|R1|div#overflow-box", worse.stderr)


if __name__ == "__main__":
    raise SystemExit(unittest.main())
