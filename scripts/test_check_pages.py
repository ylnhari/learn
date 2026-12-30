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


class DsLayoutRulesTests(unittest.TestCase):
    def _write_ds_root(self, root: Path) -> None:
        (root / "assets").mkdir(parents=True, exist_ok=True)
        (root / "system-design" / "assets").mkdir(parents=True, exist_ok=True)
        (root / "assets" / "site.css").write_text(
            ":root { --site-rail-w: 208px; }\n"
            "* { box-sizing: border-box; }\n"
            "html, body { margin: 0; padding: 0; font: 15px/1.5 sans-serif; }\n",
            encoding="utf-8",
        )
        (root / "system-design" / "assets" / "ds.css").write_text(
            "main { padding: 0 32px; }\n"
            "section { padding: 24px 0; }\n",
            encoding="utf-8",
        )

    def test_r9_narrow_wrapped_text_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            long_text = (
                "This paragraph is intentionally long enough to wrap onto multiple lines "
                "across a wide desktop viewport so we can verify whether it fills the "
                "available content width instead of wrapping awkwardly in the middle of "
                "the screen with nothing beside it."
            )
            (root / "r9_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                f"<body><main><section><p id='narrow' style='max-width:50ch;'>{long_text}</p>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r9_bad.html", "--widths", "1440,1920")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r9_bad.html|R9|p#narrow", bad.stderr)
            self.assertIn("count=2", bad.stderr)

            (root / "r9_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                f"<p id='wide'>{long_text}</p>"
                "<p id='short' style='max-width:40ch;'>Short single line stays fine.</p>"
                f"<p id='cols'>{long_text} {long_text}</p>"
                "<div style='display:grid;grid-template-columns:1fr 1fr 1fr;gap:24px;'>"
                f"<p>{long_text}</p><p>{long_text}</p><p>{long_text}</p></div>"
                f"<div class='note'>{long_text}</div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r9_good.html", "--widths", "1440,1920")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r10_misaligned_section_child_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r10_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R10 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div id='shifted' style='margin-left:240px;'>Shifted content</div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r10_bad.html", "--widths", "1440,1920")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r10_bad.html|R10|div#shifted", bad.stderr)
            self.assertIn("count=2", bad.stderr)

            (root / "r10_split_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R10 split bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main>"
                "<section class='split' style='display:grid;grid-template-columns:300px 1fr;gap:32px;align-items:start;'>"
                "<div class='col-text' style='height:80px;'>Intro</div>"
                "<div class='col-fig'>"
                "<div id='beside' style='height:120px;'>Top box</div>"
                "<div id='orphan' style='height:120px;'>Lower box with nothing beside it</div>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            bad_split = run_checker(root, "--pages", "r10_split_bad.html", "--widths", "1440,1920")
            self.assertEqual(bad_split.returncode, 1, bad_split.stdout + "\n" + bad_split.stderr)
            self.assertIn("r10_split_bad.html|R10|div#orphan", bad_split.stderr)

            (root / "r10_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R10 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<h2>Aligned heading</h2>"
                "<div>Aligned full-width block.</div>"
                "<div style='display:grid;grid-template-columns:1fr 1fr;gap:16px;'>"
                "<div>Left card</div><div>Right card</div></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r10_good.html", "--widths", "1440,1920")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r11_orphan_grid_item_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r11_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R11 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div id='orphan-grid' style='display:grid;grid-template-columns:repeat(3,1fr);gap:12px;'>"
                "<div>Card 1</div><div>Card 2</div><div>Card 3</div><div>Orphan 4</div></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r11_bad.html", "--widths", "1440,1920")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r11_bad.html|R11|div#orphan-grid", bad.stderr)

            (root / "r11_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R11 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div id='even-grid' style='display:grid;grid-template-columns:repeat(2,1fr);gap:12px;'>"
                "<div>Card 1</div><div>Card 2</div><div>Card 3</div><div>Card 4</div></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r11_good.html", "--widths", "1440,1920")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r12_lone_narrow_control_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r12_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R12 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section><div class='lab' style='padding:16px;'>"
                "<select id='tiny-sel' style='width:180px;display:block;'><option>One</option></select>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r12_bad.html", "--widths", "1440,1920")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r12_bad.html|R12|select#tiny-sel", bad.stderr)

            (root / "r12_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R12 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section><div class='lab' style='padding:16px;display:grid;grid-template-columns:220px 1fr;gap:16px;'>"
                "<select id='paired-sel' style='width:100%;'><option>One</option></select>"
                "<div>Output beside select</div>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r12_good.html", "--widths", "1440,1920")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r13_undersized_diagram_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r13_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R13 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section><div class='lab' style='padding:16px;'>"
                "<svg id='tiny-diag' viewBox='0 0 400 200' width='400' height='200' style='display:block;margin:0 auto;'>"
                "<rect x='0' y='0' width='400' height='200' fill='#eee'/></svg>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r13_bad.html", "--widths", "1440,1920")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r13_bad.html|R13|svg#tiny-diag", bad.stderr)

            (root / "r13_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R13 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section><div class='lab' style='padding:16px;'>"
                "<svg id='wide-diag' viewBox='0 0 900 200' style='display:block;width:100%;height:auto;'>"
                "<rect x='0' y='0' width='900' height='200' fill='#eee'/></svg>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r13_good.html", "--widths", "1440,1920")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r14_no_css_columns_on_ds_pages(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            sample = (
                "This passage should always run the full container width as a single block "
                "rather than splitting into CSS multi-column text."
            )
            (root / "r14_bad_count.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R14 bad count</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                f"<p id='two-cols' style='column-count:2;'>{sample}</p>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad_count = run_checker(root, "--pages", "r14_bad_count.html", "--widths", "1440,1920")
            self.assertEqual(bad_count.returncode, 1, bad_count.stdout + "\n" + bad_count.stderr)
            self.assertIn("r14_bad_count.html|R14|p#two-cols", bad_count.stderr)

            (root / "r14_bad_width.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R14 bad width</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                f"<p id='col-width' style='column-width:20em;'>{sample}</p>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad_width = run_checker(root, "--pages", "r14_bad_width.html", "--widths", "1440,1920")
            self.assertEqual(bad_width.returncode, 1, bad_width.stdout + "\n" + bad_width.stderr)
            self.assertIn("r14_bad_width.html|R14|p#col-width", bad_width.stderr)

            (root / "r14_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R14 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                f"<p id='plain'>{sample} {sample}</p>"
                "<div style='display:grid;grid-template-columns:1fr 1fr;gap:24px;'>"
                f"<p>{sample}</p><p>{sample}</p></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r14_good.html", "--widths", "1440,1920")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r15_lone_right_grid_child_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r15_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R15 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div style='display:grid;grid-template-columns:1.55fr 0.75fr;gap:12px 18px;align-items:start;'>"
                "<div id='diag' style='grid-column:1;height:120px;'>Diagram</div>"
                "<div id='note' style='grid-column:1 / -1;height:40px;'>Note between</div>"
                "<div id='inspector' style='grid-column:2;height:100px;'>Inspector alone on right</div>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r15_bad.html", "--widths", "1920")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r15_bad.html|R15|div#inspector", bad.stderr)

            (root / "r15_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R15 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div style='display:grid;grid-template-columns:1.55fr 0.75fr;gap:12px 18px;align-items:start;'>"
                "<div id='diag' style='grid-column:1;height:120px;'>Diagram</div>"
                "<div id='inspector' style='grid-column:2;height:100px;'>Inspector beside diagram</div>"
                "<div id='note' style='grid-column:1 / -1;height:40px;'>Note below</div>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r15_good.html", "--widths", "1920")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r16_pre_overflow_at_390_fails_and_wrapped_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            long_line = "resolve_terms(text, division) -> canonical IDs and versioned metric definitions without clipping"
            (root / "r16_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R16 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                f"<pre id='clipped-pre' style='font:12px/1.4 monospace;white-space:pre;overflow-x:auto;margin:0;'>{long_line}</pre>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r16_bad.html", "--widths", "390")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r16_bad.html|R16|pre#clipped-pre", bad.stderr)

            (root / "r16_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R16 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                f"<pre id='wrapped-pre' style='font:12px/1.4 monospace;white-space:pre-wrap;overflow-wrap:anywhere;margin:0;'>{long_line}</pre>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r16_good.html", "--widths", "390")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r17_topbar_link_clipped_at_390_fails_and_wrapped_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            nav_links = "".join(
                f"<a class='site-link' href='#{s}' style='white-space:nowrap;flex-shrink:0;padding:4px 6px;'>{lbl}</a>"
                for s, lbl in (
                    ("explainers", "Explainers"),
                    ("notebooks", "Notebooks"),
                    ("3d", "3D"),
                    ("system-design", "System design"),
                    ("tools", "Tools"),
                    ("blog", "Blog"),
                    ("interview", "Interview"),
                    ("ai-signal", "AI Signal"),
                    ("portfolio", "Portfolio"),
                )
            )
            (root / "r17_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R17 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><header class='site-bar' style='height:44px;width:100%;'>"
                "<div style='display:flex;align-items:center;height:100%;padding:0 14px;gap:8px;'>"
                "<a class='site-brand' href='./' style='flex-shrink:0;'>Learn</a>"
                f"<nav class='site-nav-scroll' style='display:flex;flex:1 1 auto;min-width:0;overflow-x:auto;gap:4px;'>{nav_links}</nav>"
                "<button type='button' style='flex-shrink:0;'>Light</button>"
                "</div></header><main><p>Body</p></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r17_bad.html", "--widths", "390")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r17_bad.html|R17|a.site-link", bad.stderr)

            (root / "r17_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R17 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><header class='site-bar' style='height:auto;min-height:44px;width:100%;'>"
                "<div style='display:flex;flex-wrap:wrap;align-items:center;padding:6px 14px;gap:4px 8px;'>"
                "<a class='site-brand' href='./' style='order:0;'>Learn</a>"
                "<button type='button' style='order:1;margin-left:auto;'>Light</button>"
                f"<nav class='site-nav-scroll' style='order:2;flex:1 0 100%;display:flex;flex-wrap:wrap;gap:2px 4px;overflow:visible;'>{nav_links}</nav>"
                "</div></header><main><p>Body</p></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r17_good.html", "--widths", "390")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r19_glance_node_midword_break_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r19_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R19 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div class='sd-glance-node' style='width:38px;display:flex;flex-direction:column;'>"
                "<b id='r19-word' style='font:800 12.5px/1.2 sans-serif;overflow-wrap:anywhere;'>Cross-Encoder</b>"
                "<span>500 → 50</span></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r19_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r19_bad.html|R19|b#r19-word", bad.stderr)

            (root / "r19_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R19 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div class='sd-glance-node' style='width:180px;display:flex;flex-direction:column;gap:2px;'>"
                "<b id='r19-ok' style='font:800 12.5px/1.25 sans-serif;overflow-wrap:break-word;'>Cross-Encoder</b>"
                "<span>500 → 50</span></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r19_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r20_text_overlap_in_svg_and_axis_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r20_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R20 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<svg id='r20-svg' viewBox='0 0 400 80' width='400' height='80' style='display:block;'>"
                "<text x='20' y='30' font-size='12'>ILLUSTRATIVE TARGET BUDGETS</text>"
                "<text x='150' y='30' font-size='12'>0 ms</text></svg>"
                "<div id='r20-axis' class='ov-axis' style='position:relative;width:120px;height:16px;font:600 10.5px monospace;'>"
                "<span style='position:absolute;left:0;white-space:nowrap;'>14:00Z</span>"
                "<span style='position:absolute;left:28px;white-space:nowrap;'>14:02Z</span></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r20_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r20_bad.html|R20|svg#r20-svg", bad.stderr)
            self.assertIn("r20_bad.html|R20|div#r20-axis", bad.stderr)

            (root / "r20_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R20 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<svg id='r20-ok' viewBox='0 0 400 80' width='400' height='80' style='display:block;'>"
                "<text x='20' y='24' font-size='12'>ILLUSTRATIVE TARGET BUDGETS</text>"
                "<text x='20' y='52' font-size='12'>0 ms</text></svg>"
                "<div id='r20-axis-ok' class='ov-axis' style='position:relative;width:360px;height:16px;font:600 10.5px monospace;'>"
                "<span style='position:absolute;left:0;white-space:nowrap;'>14:00Z</span>"
                "<span style='position:absolute;right:0;white-space:nowrap;'>14:06Z</span></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r20_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r21_desktop_svgbox_overflow_without_hint_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r21_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R21 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section><div style='width:420px;'>"
                "<div class='svgbox' style='overflow-x:auto;'>"
                "<svg id='r21-svg' viewBox='0 0 760 120' style='display:block;min-width:640px;height:auto;'>"
                "<rect x='0' y='0' width='760' height='120' fill='#eee'/></svg>"
                "</div></div></section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r21_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r21_bad.html|R21|svg#r21-svg", bad.stderr)

            (root / "r21_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R21 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div class='svgbox' style='overflow-x:auto;'>"
                "<svg id='r21-ok' viewBox='0 0 760 120' style='display:block;width:100%;height:auto;'>"
                "<rect x='0' y='0' width='760' height='120' fill='#eee'/></svg>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r21_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r22_log_scale_svg_requires_visible_label(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r22_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R22 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section><div class='lab'>"
                "<svg id='r22-svg' viewBox='0 0 760 120' style='display:block;width:100%;height:auto;' "
                "aria-label='Estimated system quantities on a log scale'>"
                "<rect x='0' y='0' width='760' height='120' fill='#eee'/></svg>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r22_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r22_bad.html|R22|svg#r22-svg", bad.stderr)

            (root / "r22_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R22 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section><div class='lab'>"
                "<div class='sd-est-scale-note'>Log₁₀ of raw magnitude (mixed units).</div>"
                "<svg id='r22-ok' viewBox='0 0 760 120' style='display:block;width:100%;height:auto;' "
                "aria-label='Estimated system quantities on a log scale'>"
                "<rect x='0' y='0' width='760' height='120' fill='#eee'/></svg>"
                "</div></section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r22_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r23_estimator_rate_output_requires_per_second_unit(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r23_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R23 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div class='sd-est-row'><div class='stat'><b id='r23-val'>304 KB</b><span>Peak egress / s</span></div></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r23_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r23_bad.html|R23|b#r23-val", bad.stderr)

            (root / "r23_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R23 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
                "<body><main><section>"
                "<div class='sd-est-row'><div class='stat'><b id='r23-ok'>304 KB/s</b><span>Peak egress / s</span></div></div>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r23_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)


if __name__ == "__main__":
    raise SystemExit(unittest.main())
