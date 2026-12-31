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

    def test_r9_and_r14_run_on_non_ds_pages(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            sample = (
                "This paragraph is intentionally long enough to wrap onto multiple lines "
                "across a wide desktop viewport so we can verify that non-ds pages are "
                "checked by the same full-width desktop layout rules as system-design pages."
            )
            (root / "plain_r9_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>Plain R9 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                f"<body><main><p id='plain-narrow' style='max-width:45ch;'>{sample}</p></main></body></html>\n",
                encoding="utf-8",
            )
            bad9 = run_checker(root, "--pages", "plain_r9_bad.html", "--widths", "1440")
            self.assertEqual(bad9.returncode, 1, bad9.stdout + "\n" + bad9.stderr)
            self.assertIn("plain_r9_bad.html|R9|p#plain-narrow", bad9.stderr)

            (root / "plain_r9_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>Plain R9 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                f"<body><main><p id='plain-wide'>{sample}</p></main></body></html>\n",
                encoding="utf-8",
            )
            good9 = run_checker(root, "--pages", "plain_r9_good.html", "--widths", "1440")
            self.assertEqual(good9.returncode, 0, good9.stdout + "\n" + good9.stderr)

            (root / "plain_r14_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>Plain R14 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                f"<body><main><p id='plain-cols' style='column-count:2;'>{sample}</p></main></body></html>\n",
                encoding="utf-8",
            )
            bad14 = run_checker(root, "--pages", "plain_r14_bad.html", "--widths", "1440")
            self.assertEqual(bad14.returncode, 1, bad14.stdout + "\n" + bad14.stderr)
            self.assertIn("plain_r14_bad.html|R14|p#plain-cols", bad14.stderr)

            (root / "plain_r14_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>Plain R14 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                f"<body><main><p id='plain-single'>{sample}</p></main></body></html>\n",
                encoding="utf-8",
            )
            good14 = run_checker(root, "--pages", "plain_r14_good.html", "--widths", "1440")
            self.assertEqual(good14.returncode, 0, good14.stdout + "\n" + good14.stderr)

    def test_r25_narrow_text_beside_sibling_and_narrow_chart_fail_and_good_pass(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            long_text = (
                "This paragraph sits inside a wide track next to a sidebar or card sibling "
                "and is artificially capped to a narrow column, leaving a wide blank strip "
                "inside its own grid cell instead of filling the available space."
            )
            (root / "r25_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R25 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div style='display:grid;grid-template-columns:1fr 220px;gap:24px;'>"
                f"<p id='r25-sib' style='max-width:38ch;margin:0;'>{long_text}</p>"
                "<aside style='background:#eee;padding:12px;'>Sibling</aside>"
                "</div>"
                "<div style='width:100%;margin-top:20px;'>"
                "<div id='r25-chart' class='chart' style='width:420px;height:180px;background:#eee;'>Chart</div>"
                "</div>"
                "</main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r25_bad.html", "--widths", "1440,1920")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r25_bad.html|R25|p#r25-sib", bad.stderr)
            self.assertIn("r25_bad.html|R25|div#r25-chart", bad.stderr)

            (root / "r25_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R25 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div style='display:grid;grid-template-columns:1fr 220px;gap:24px;'>"
                f"<p id='r25-ok' style='margin:0;'>{long_text}</p>"
                "<aside style='background:#eee;padding:12px;'>Sibling</aside>"
                "</div>"
                "<div style='width:100%;margin-top:20px;'>"
                "<div id='r25-chart-ok' class='chart' style='width:100%;height:180px;background:#eee;'>Chart</div>"
                "</div>"
                "</main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r25_good.html", "--widths", "1440,1920")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r26_section_description_wrapping_with_room_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            desc = "How LLMs run in production: KV cache, batching, disaggregation, and routing."
            (root / "r26_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R26 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div class='cat-head' style='display:flex;flex-wrap:wrap;gap:4px 14px;width:1200px;'>"
                "<h3 class='cat-title' style='margin:0;'>Inference &amp; Serving</h3>"
                f"<p id='r26-desc' class='cat-desc' style='margin:0;max-width:280px;'>{desc}</p>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r26_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r26_bad.html|R26|p#r26-desc", bad.stderr)

            (root / "r26_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R26 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div class='cat-head' style='display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;width:1200px;'>"
                "<h3 class='cat-title' style='margin:0;flex:0 0 auto;'>Inference &amp; Serving</h3>"
                f"<p id='r26-desc-ok' class='cat-desc' style='margin:0;flex:1 1 auto;min-width:0;max-width:none;'>{desc}</p>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r26_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r27_home_map_share_and_fit_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r27_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R27 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='hero-atlas' style='display:grid;grid-template-columns:1fr 1fr;gap:16px;width:1200px;'>"
                "<section id='kmap-section'><div id='kmap-viewport' style='height:400px;'>"
                "<button id='kmap-mode-3d'>3D</button><button id='kmap-mode-2d'>2D</button>"
                "</div></section>"
                "<div class='start-here-grid' style='display:grid;grid-template-columns:1fr 1fr;gap:8px;'>"
                "<a>1</a><a>2</a><a>3</a><a>4</a></div></div>"
                "<script>window.__kmapMetrics={mode:'3d',fillW:0.32,fillH:0.28,clippedNodes:1,clippedPills:0};</script>"
                "</main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r27_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r27_bad.html|R27|", bad.stderr)

            (root / "r27_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R27 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='hero-atlas' style='display:grid;grid-template-columns:4fr 1fr;gap:16px;width:1200px;'>"
                "<section id='kmap-section'><div id='kmap-viewport' style='position:relative;height:400px;overflow:hidden;' "
                "data-kmap-mode='3d' data-kmap-fit-ratio3='1.0' data-kmap-scale-ratio2='1.0' data-kmap-aspect-ratio='1.0'>"
                "<canvas id='kmap-canvas' width='947' height='400' style='position:absolute;inset:0;width:100%;height:100%;'></canvas>"
                "<button id='kmap-mode-3d' style='position:relative;z-index:1;'>3D</button>"
                "<button id='kmap-mode-2d' style='position:relative;z-index:1;'>2D</button>"
                "</div></section>"
                "<div class='start-here-grid' style='display:grid;grid-template-columns:1fr;gap:8px;'>"
                "<a>1</a><a>2</a><a>3</a><a>4</a></div></div>"
                "<script>"
                "const vp=document.getElementById('kmap-viewport');"
                "const cv=document.getElementById('kmap-canvas');"
                "const setM=(m,fw,fh,sxScale,syScale)=>{"
                "const w=Math.round(vp.getBoundingClientRect().width);"
                "const h=Math.round(vp.getBoundingClientRect().height);"
                "cv.width=w;cv.height=h;"
                "const cx=w/2,cy=h/2;"
                "const pts=[[-1.5,-0.5],[1.5,-0.5],[-1.5,0.5],[1.5,0.5]].map(([ux,uy])=>({ux,uy,sx:cx+ux*sxScale,sy:cy+uy*syScale,sr:6}));"
                "const minX=Math.min(...pts.map(p=>p.sx-p.sr)),maxX=Math.max(...pts.map(p=>p.sx+p.sr));"
                "const minY=Math.min(...pts.map(p=>p.sy-p.sr)),maxY=Math.max(...pts.map(p=>p.sy+p.sr));"
                "const r3=1.0,r2=1.0;"
                "window.__kmapMetrics={mode:m,width:w,height:h,usableH:h,fillW:fw,fillH:fh,fitRatio3:r3,scaleRatio2:r2,aspectRatio:1.0,clippedNodes:0,clippedPills:0,nodeBounds:{minX,maxX,minY,maxY},points:pts};"
                "vp.dataset.kmapMode=m;vp.dataset.kmapFillW=String(fw);vp.dataset.kmapFillH=String(fh);vp.dataset.kmapClipped='0';"
                "vp.dataset.kmapFitRatio3=String(r3);vp.dataset.kmapScaleRatio2=String(r2);vp.dataset.kmapAspectRatio='1.0';"
                "};"
                "setM('3d',0.78,0.76,220,220);"
                "document.getElementById('kmap-mode-2d').onclick=()=>setM('2d',0.82,0.78,240,240);"
                "document.getElementById('kmap-mode-3d').onclick=()=>setM('3d',0.78,0.76,220,220);"
                "</script>"
                "</main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r27_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r27_missing_rendered_points_fails_not_skips(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r27_missing.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R27 missing</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='hero-atlas' style='display:grid;grid-template-columns:4fr 1fr;gap:16px;width:1200px;'>"
                "<section id='kmap-section'><div id='kmap-viewport' style='position:relative;height:400px;overflow:hidden;'>"
                "<canvas id='kmap-canvas' width='947' height='400' style='position:absolute;inset:0;width:100%;height:100%;'></canvas>"
                "<button id='kmap-mode-3d' style='position:relative;z-index:1;'>3D</button>"
                "<button id='kmap-mode-2d' style='position:relative;z-index:1;'>2D</button>"
                "</div></section>"
                "<div class='start-here-grid' style='display:grid;grid-template-columns:1fr;gap:8px;'>"
                "<a>1</a><a>2</a><a>3</a><a>4</a></div></div>"
                "</main></body></html>\n",
                encoding="utf-8",
            )
            res = run_checker(root, "--pages", "r27_missing.html", "--widths", "1440")
            self.assertEqual(res.returncode, 1, res.stdout + "\n" + res.stderr)
            self.assertIn("missing rendered node positions", res.stderr)

    def test_r27_stretched_rendered_map_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            base_head = (
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R27 stretched</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='hero-atlas' style='display:grid;grid-template-columns:4fr 1fr;gap:16px;width:1200px;'>"
                "<section id='kmap-section'><div id='kmap-viewport' style='position:relative;height:400px;overflow:hidden;'>"
                "<canvas id='kmap-canvas' width='947' height='400' style='position:absolute;inset:0;width:100%;height:100%;'></canvas>"
                "<button id='kmap-mode-3d' style='position:relative;z-index:1;'>3D</button>"
                "<button id='kmap-mode-2d' style='position:relative;z-index:1;'>2D</button>"
                "</div></section>"
                "<div class='start-here-grid' style='display:grid;grid-template-columns:1fr;gap:8px;'>"
                "<a>1</a><a>2</a><a>3</a><a>4</a></div></div>"
            )
            base_tail = "</main></body></html>\n"

            # Actual rendered node positions stretched 1.6x horizontally while self-reported ratios spoof 1.0.
            (root / "r27_stretch_pts.html").write_text(
                base_head
                + "<script>"
                "const vp=document.getElementById('kmap-viewport');"
                "const cv=document.getElementById('kmap-canvas');"
                "const setM=(m)=>{"
                "const w=Math.round(vp.getBoundingClientRect().width);"
                "const h=Math.round(vp.getBoundingClientRect().height);"
                "cv.width=w;cv.height=h;"
                "const cx=w/2,cy=h/2;"
                "const pts=[[-1.2,-0.6],[1.2,-0.6],[-1.2,0.6],[1.2,0.6]].map(([ux,uy])=>({ux,uy,sx:cx+ux*320,sy:cy+uy*200,sr:6}));"
                "const minX=Math.min(...pts.map(p=>p.sx-p.sr)),maxX=Math.max(...pts.map(p=>p.sx+p.sr));"
                "const minY=Math.min(...pts.map(p=>p.sy-p.sr)),maxY=Math.max(...pts.map(p=>p.sy+p.sr));"
                "window.__kmapMetrics={mode:m,width:w,height:h,usableH:h,fillW:0.82,fillH:0.65,fitRatio3:1.0,scaleRatio2:1.0,aspectRatio:1.0,clippedNodes:0,clippedPills:0,nodeBounds:{minX,maxX,minY,maxY},points:pts};"
                "vp.dataset.kmapMode=m;vp.dataset.kmapFillW='0.82';vp.dataset.kmapFillH='0.65';vp.dataset.kmapClipped='0';"
                "vp.dataset.kmapFitRatio3='1.0';vp.dataset.kmapScaleRatio2='1.0';vp.dataset.kmapAspectRatio='1.0';"
                "};"
                "setM('3d');"
                "document.getElementById('kmap-mode-2d').onclick=()=>setM('2d');"
                "document.getElementById('kmap-mode-3d').onclick=()=>setM('3d');"
                "</script>"
                + base_tail,
                encoding="utf-8",
            )
            bad_pts = run_checker(root, "--pages", "r27_stretch_pts.html", "--widths", "1440")
            self.assertEqual(bad_pts.returncode, 1, bad_pts.stdout + "\n" + bad_pts.stderr)
            self.assertIn("drawn stretched", bad_pts.stderr)

            # Canvas element itself stretched 1.6x horizontally via CSS while points and ratios spoof 1.0.
            (root / "r27_stretch_canvas.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R27 canvas stretch</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='hero-atlas' style='display:grid;grid-template-columns:4fr 1fr;gap:16px;width:1200px;'>"
                "<section id='kmap-section'><div id='kmap-viewport' style='position:relative;height:400px;overflow:hidden;'>"
                "<canvas id='kmap-canvas' width='947' height='400' style='position:absolute;left:0;top:0;width:160%;height:100%;'></canvas>"
                "<button id='kmap-mode-3d'>3D</button><button id='kmap-mode-2d'>2D</button>"
                "</div></section>"
                "<div class='start-here-grid' style='display:grid;grid-template-columns:1fr;gap:8px;'>"
                "<a>1</a><a>2</a><a>3</a><a>4</a></div></div>"
                "<script>"
                "const vp=document.getElementById('kmap-viewport');"
                "const cv=document.getElementById('kmap-canvas');"
                "const setM=(m)=>{"
                "const w=Math.round(vp.getBoundingClientRect().width);"
                "const h=Math.round(vp.getBoundingClientRect().height);"
                "cv.width=w;cv.height=h;"
                "const cx=w/2,cy=h/2;"
                "const pts=[[-1.5,-0.5],[1.5,-0.5],[-1.5,0.5],[1.5,0.5]].map(([ux,uy])=>({ux,uy,sx:cx+ux*220,sy:cy+uy*220,sr:6}));"
                "window.__kmapMetrics={mode:m,width:w,height:h,usableH:h,fillW:0.78,fillH:0.76,fitRatio3:1.0,scaleRatio2:1.0,aspectRatio:1.0,clippedNodes:0,clippedPills:0,points:pts};"
                "vp.dataset.kmapMode=m;vp.dataset.kmapFillW='0.78';vp.dataset.kmapFillH='0.76';vp.dataset.kmapClipped='0';"
                "vp.dataset.kmapFitRatio3='1.0';vp.dataset.kmapScaleRatio2='1.0';vp.dataset.kmapAspectRatio='1.0';"
                "};"
                "setM('3d');"
                "document.getElementById('kmap-mode-2d').onclick=()=>setM('2d');"
                "document.getElementById('kmap-mode-3d').onclick=()=>setM('3d');"
                "</script>"
                + base_tail,
                encoding="utf-8",
            )
            bad_cv = run_checker(root, "--pages", "r27_stretch_canvas.html", "--widths", "1440")
            self.assertEqual(bad_cv.returncode, 1, bad_cv.stdout + "\n" + bad_cv.stderr)
            self.assertIn("canvas stretched", bad_cv.stderr)

    def test_r27_rejects_stretched_ratios_empty_sides_and_node_bounds_clipping(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            base_head = (
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R27 ratio</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='hero-atlas' style='display:grid;grid-template-columns:4fr 1fr;gap:16px;width:1200px;'>"
                "<section id='kmap-section'><div id='kmap-viewport' style='position:relative;height:400px;overflow:hidden;'>"
                "<canvas id='kmap-canvas' width='947' height='400' style='position:absolute;inset:0;width:100%;height:100%;'></canvas>"
                "<button id='kmap-mode-3d' style='position:relative;z-index:1;'>3D</button>"
                "<button id='kmap-mode-2d' style='position:relative;z-index:1;'>2D</button>"
                "</div></section>"
                "<div class='start-here-grid' style='display:grid;grid-template-columns:1fr;gap:8px;'>"
                "<a>1</a><a>2</a><a>3</a><a>4</a></div></div>"
            )
            base_tail = "</main></body></html>\n"

            # 3D stretched beyond 1.25
            (root / "r27_stretch3d.html").write_text(
                base_head
                + "<script>"
                "const vp=document.getElementById('kmap-viewport');"
                "const cv=document.getElementById('kmap-canvas');"
                "const setM=(m)=>{"
                "const w=Math.round(vp.getBoundingClientRect().width),h=Math.round(vp.getBoundingClientRect().height);"
                "cv.width=w;cv.height=h;"
                "const pts=[[-1.5,-0.5],[1.5,-0.5],[-1.5,0.5],[1.5,0.5]].map(([ux,uy])=>({ux,uy,sx:w/2+ux*220,sy:h/2+uy*220,sr:6}));"
                "window.__kmapMetrics={mode:m,width:w,height:h,usableH:h,fillW:0.78,fillH:0.76,fitRatio3:1.42,scaleRatio2:1.0,aspectRatio:m==='2d'?1.0:1.42,clippedNodes:0,clippedPills:0,points:pts};"
                "vp.dataset.kmapMode=m;vp.dataset.kmapFitRatio3='1.42';vp.dataset.kmapScaleRatio2='1.0';vp.dataset.kmapAspectRatio=m==='2d'?'1.0':'1.42';"
                "};"
                "setM('3d');"
                "document.getElementById('kmap-mode-2d').onclick=()=>setM('2d');"
                "document.getElementById('kmap-mode-3d').onclick=()=>setM('3d');"
                "</script>"
                + base_tail,
                encoding="utf-8",
            )
            bad3 = run_checker(root, "--pages", "r27_stretch3d.html", "--widths", "1440")
            self.assertEqual(bad3.returncode, 1, bad3.stdout + "\n" + bad3.stderr)
            self.assertIn("fitX/fitY", bad3.stderr)

            # 2D stretched beyond 1.25
            (root / "r27_stretch2d.html").write_text(
                base_head
                + "<script>"
                "const vp=document.getElementById('kmap-viewport');"
                "const cv=document.getElementById('kmap-canvas');"
                "const setM=(m)=>{"
                "const w=Math.round(vp.getBoundingClientRect().width),h=Math.round(vp.getBoundingClientRect().height);"
                "cv.width=w;cv.height=h;"
                "const pts=[[-1.5,-0.5],[1.5,-0.5],[-1.5,0.5],[1.5,0.5]].map(([ux,uy])=>({ux,uy,sx:w/2+ux*220,sy:h/2+uy*220,sr:6}));"
                "window.__kmapMetrics={mode:m,width:w,height:h,usableH:h,fillW:0.78,fillH:0.76,fitRatio3:1.05,scaleRatio2:1.38,aspectRatio:m==='2d'?1.38:1.05,clippedNodes:0,clippedPills:0,points:pts};"
                "vp.dataset.kmapMode=m;vp.dataset.kmapFitRatio3='1.05';vp.dataset.kmapScaleRatio2='1.38';vp.dataset.kmapAspectRatio=m==='2d'?'1.38':'1.05';"
                "};"
                "setM('3d');"
                "document.getElementById('kmap-mode-2d').onclick=()=>setM('2d');"
                "document.getElementById('kmap-mode-3d').onclick=()=>setM('3d');"
                "</script>"
                + base_tail,
                encoding="utf-8",
            )
            bad2 = run_checker(root, "--pages", "r27_stretch2d.html", "--widths", "1440")
            self.assertEqual(bad2.returncode, 1, bad2.stdout + "\n" + bad2.stderr)
            self.assertIn("scale2X/scale2Y", bad2.stderr)

            # Large empty sides measured from real rendered points (even if fillW spoofs 0.80)
            (root / "r27_empty_sides.html").write_text(
                base_head
                + "<script>"
                "const vp=document.getElementById('kmap-viewport');"
                "const cv=document.getElementById('kmap-canvas');"
                "const setM=(m)=>{"
                "const w=Math.round(vp.getBoundingClientRect().width),h=Math.round(vp.getBoundingClientRect().height);"
                "cv.width=w;cv.height=h;"
                "const pts=[[-1,-1],[1,-1],[-1,1],[1,1]].map(([ux,uy])=>({ux,uy,sx:w/2+ux*120,sy:h/2+uy*120,sr:6}));"
                "window.__kmapMetrics={mode:m,width:w,height:h,usableH:h,fillW:0.80,fillH:0.76,fitRatio3:1.0,scaleRatio2:1.0,aspectRatio:1.0,clippedNodes:0,clippedPills:0,nodeBounds:{minX:320,maxX:630,minY:60,maxY:360},points:pts};"
                "vp.dataset.kmapMode=m;vp.dataset.kmapFitRatio3='1.0';vp.dataset.kmapScaleRatio2='1.0';vp.dataset.kmapAspectRatio='1.0';"
                "};"
                "setM('3d');"
                "document.getElementById('kmap-mode-2d').onclick=()=>setM('2d');"
                "document.getElementById('kmap-mode-3d').onclick=()=>setM('3d');"
                "</script>"
                + base_tail,
                encoding="utf-8",
            )
            bad_sides = run_checker(root, "--pages", "r27_empty_sides.html", "--widths", "1440")
            self.assertEqual(bad_sides.returncode, 1, bad_sides.stdout + "\n" + bad_sides.stderr)
            self.assertIn("under-fills panel", bad_sides.stderr)

            # Node clipped outside bounds measured from real rendered points (even if clippedNodes spoofs 0)
            (root / "r27_clipped_bounds.html").write_text(
                base_head
                + "<script>"
                "const vp=document.getElementById('kmap-viewport');"
                "const cv=document.getElementById('kmap-canvas');"
                "const setM=(m)=>{"
                "const w=Math.round(vp.getBoundingClientRect().width),h=Math.round(vp.getBoundingClientRect().height);"
                "cv.width=w;cv.height=h;"
                "const pts=[[-1.5,-0.5],[1.5,-0.5],[-1.5,0.5],[1.5,0.5]].map(([ux,uy],i)=>({ux,uy,sx:i===0?-12:w/2+ux*220,sy:h/2+uy*220,sr:6}));"
                "window.__kmapMetrics={mode:m,width:w,height:h,usableH:h,fillW:0.78,fillH:0.76,fitRatio3:1.0,scaleRatio2:1.0,aspectRatio:1.0,clippedNodes:0,clippedPills:0,nodeBounds:{minX:-12,maxX:800,minY:60,maxY:360},points:pts};"
                "vp.dataset.kmapMode=m;vp.dataset.kmapFitRatio3='1.0';vp.dataset.kmapScaleRatio2='1.0';vp.dataset.kmapAspectRatio='1.0';"
                "};"
                "setM('3d');"
                "document.getElementById('kmap-mode-2d').onclick=()=>setM('2d');"
                "document.getElementById('kmap-mode-3d').onclick=()=>setM('3d');"
                "</script>"
                + base_tail,
                encoding="utf-8",
            )
            bad_clip = run_checker(root, "--pages", "r27_clipped_bounds.html", "--widths", "1440")
            self.assertEqual(bad_clip.returncode, 1, bad_clip.stdout + "\n" + bad_clip.stderr)
            self.assertIn("clips content", bad_clip.stderr)

    def test_r28_rail_collapse_control_and_widening_fails_and_good_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r28_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><div class='wrap' style='display:grid;grid-template-columns:208px 1fr;gap:24px;'>"
                "<nav class='rail' style='min-height:200px;background:#eee;'>Links</nav>"
                "<main>Main content without collapse button</main>"
                "</div></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r28_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r28_bad.html|R28|", bad.stderr)

            (root / "r28_topbar_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 topbar bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><header class='site-bar'><button type='button' class='site-rail-toggle' "
                "aria-controls='r28-tb-rail' aria-expanded='true'>Hide</button></header>"
                "<div class='wrap' style='display:grid;grid-template-columns:208px 1fr;gap:24px;'>"
                "<nav id='r28-tb-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-tb-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main>Content</main>"
                "</div></body></html>\n",
                encoding="utf-8",
            )
            bad_tb = run_checker(root, "--pages", "r28_topbar_bad.html", "--widths", "1440")
            self.assertEqual(bad_tb.returncode, 1, bad_tb.stdout + "\n" + bad_tb.stderr)
            self.assertIn("r28_topbar_bad.html|R28|button.site-rail-toggle", bad_tb.stderr)

            (root / "r28_no_fab_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 no fab bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                "html[data-rail-collapsed='true'] .wrap{grid-template-columns:minmax(0,1fr);gap:0;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "</style></head>"
                "<body><div class='wrap'>"
                "<nav id='r28-nf-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-nf-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main>Content without floating button after collapse</main>"
                "</div><script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "btn.onclick=()=>{btn.setAttribute('aria-expanded','false');"
                "document.documentElement.setAttribute('data-rail-collapsed','true');"
                "try{localStorage.setItem('learn-rail-collapsed','1');}catch(_){}};"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            bad_nf = run_checker(root, "--pages", "r28_no_fab_bad.html", "--widths", "1440")
            self.assertEqual(bad_nf.returncode, 1, bad_nf.stdout + "\n" + bad_nf.stderr)
            self.assertIn("r28_no_fab_bad.html|R28|.site-rail-fab", bad_nf.stderr)

            (root / "r28_overlap_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 overlap bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                ".site-rail-fab{display:none;position:fixed;left:10px;top:16px;width:36px;height:36px;}"
                "html[data-rail-collapsed='true'] .wrap{grid-template-columns:minmax(0,1fr);gap:0;padding-left:0;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "html[data-rail-collapsed='true'] .site-rail-fab{display:inline-flex;}"
                "</style></head>"
                "<body><header class='site-bar'></header>"
                "<button type='button' class='site-rail-fab' aria-controls='r28-ov-rail' aria-label='Open menu' aria-expanded='true'></button>"
                "<div class='wrap'>"
                "<nav id='r28-ov-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<span class='site-rail-panel-title'>Menu</span>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-ov-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main style='padding-top:16px;'><p style='margin:0;'>Overlapped text right under the floating button</p></main>"
                "</div>"
                "<script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "const fab=document.querySelector('.site-rail-fab');"
                "function setC(c){btn.setAttribute('aria-expanded',String(!c));fab.setAttribute('aria-expanded',String(!c));"
                "if(c)document.documentElement.setAttribute('data-rail-collapsed','true');"
                "else document.documentElement.removeAttribute('data-rail-collapsed');"
                "try{localStorage.setItem('learn-rail-collapsed',c?'1':'0');}catch(_){}}"
                "btn.onclick=()=>setC(true);fab.onclick=()=>setC(false);"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            bad_ov = run_checker(root, "--pages", "r28_overlap_bad.html", "--widths", "1440")
            self.assertEqual(bad_ov.returncode, 1, bad_ov.stdout + "\n" + bad_ov.stderr)
            self.assertIn("r28_overlap_bad.html|R28|.site-rail-fab", bad_ov.stderr)
            self.assertIn("overlaps", bad_ov.stderr)

            (root / "r28_svg_overlap_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 svg overlap bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                ".site-rail-fab{display:none;position:fixed;left:10px;top:16px;width:36px;height:36px;}"
                "html[data-rail-collapsed='true'] .wrap{grid-template-columns:minmax(0,1fr);gap:0;padding-left:0;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "html[data-rail-collapsed='true'] .site-rail-fab{display:inline-flex;}"
                "</style></head>"
                "<body><header class='site-bar'></header>"
                "<button type='button' class='site-rail-fab' aria-controls='r28-svg-rail' aria-label='Open menu' aria-expanded='true'></button>"
                "<div class='wrap'>"
                "<nav id='r28-svg-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<span class='site-rail-panel-title'>Menu</span>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-svg-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main style='padding-top:16px;'><canvas width='200' height='80' style='display:block;width:200px;height:80px;'></canvas></main>"
                "</div>"
                "<script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "const fab=document.querySelector('.site-rail-fab');"
                "function setC(c){btn.setAttribute('aria-expanded',String(!c));fab.setAttribute('aria-expanded',String(!c));"
                "if(c)document.documentElement.setAttribute('data-rail-collapsed','true');"
                "else document.documentElement.removeAttribute('data-rail-collapsed');"
                "try{localStorage.setItem('learn-rail-collapsed',c?'1':'0');}catch(_){}}"
                "btn.onclick=()=>setC(true);fab.onclick=()=>setC(false);"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            bad_svg_ov = run_checker(root, "--pages", "r28_svg_overlap_bad.html", "--widths", "1440")
            self.assertEqual(bad_svg_ov.returncode, 1, bad_svg_ov.stdout + "\n" + bad_svg_ov.stderr)
            self.assertIn("r28_svg_overlap_bad.html|R28|.site-rail-fab", bad_svg_ov.stderr)
            self.assertIn("fig:canvas", bad_svg_ov.stderr)

            (root / "r28_scroll_overlap_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 scroll overlap bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                ".site-rail-fab{display:none;position:fixed;left:10px;top:16px;width:36px;height:36px;}"
                "html[data-rail-collapsed='true'] .wrap{grid-template-columns:minmax(0,1fr);gap:0;padding-left:56px;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "html[data-rail-collapsed='true'] .site-rail-fab{display:inline-flex;}"
                "</style></head>"
                "<body><header class='site-bar'></header>"
                "<button type='button' class='site-rail-fab' aria-controls='r28-sc-rail' aria-label='Open menu' aria-expanded='true'></button>"
                "<div class='wrap' style='min-height:1100px;'>"
                "<nav id='r28-sc-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<span class='site-rail-panel-title'>Menu</span>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-sc-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main style='padding-top:16px;'><p style='margin:0;'>Top content stays clear</p></main>"
                "</div>"
                "<section style='height:900px;padding:16px 0;'><p id='low-hit' style='margin:0;'>Lower section overlaps scrolled button</p></section>"
                "<script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "const fab=document.querySelector('.site-rail-fab');"
                "function setC(c){btn.setAttribute('aria-expanded',String(!c));fab.setAttribute('aria-expanded',String(!c));"
                "if(c)document.documentElement.setAttribute('data-rail-collapsed','true');"
                "else document.documentElement.removeAttribute('data-rail-collapsed');"
                "try{localStorage.setItem('learn-rail-collapsed',c?'1':'0');}catch(_){}}"
                "btn.onclick=()=>setC(true);fab.onclick=()=>setC(false);"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            bad_sc_ov = run_checker(root, "--pages", "r28_scroll_overlap_bad.html", "--widths", "1440")
            self.assertEqual(bad_sc_ov.returncode, 1, bad_sc_ov.stdout + "\n" + bad_sc_ov.stderr)
            self.assertIn("r28_scroll_overlap_bad.html|R28|.site-rail-fab", bad_sc_ov.stderr)
            self.assertIn("p#low-hit", bad_sc_ov.stderr)

            (root / "r28_dom_order_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 dom order bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                ".site-rail-fab{display:none;position:fixed;left:10px;top:16px;width:36px;height:36px;}"
                "html[data-rail-collapsed='true'] .wrap{grid-template-columns:minmax(0,1fr);gap:0;padding-left:56px;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "html[data-rail-collapsed='true'] .site-rail-fab{display:inline-flex;}"
                "</style></head>"
                "<body><header class='site-bar'></header>"
                "<div class='wrap'>"
                "<nav id='r28-do-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<span class='site-rail-panel-title'>Menu</span>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-do-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main style='padding-top:16px;'><p style='margin:0;'>Main content precedes button</p></main>"
                "</div>"
                "<button type='button' class='site-rail-fab' aria-controls='r28-do-rail' aria-label='Open menu' aria-expanded='true'></button>"
                "<script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "const fab=document.querySelector('.site-rail-fab');"
                "function setC(c){btn.setAttribute('aria-expanded',String(!c));fab.setAttribute('aria-expanded',String(!c));"
                "if(c)document.documentElement.setAttribute('data-rail-collapsed','true');"
                "else document.documentElement.removeAttribute('data-rail-collapsed');"
                "try{localStorage.setItem('learn-rail-collapsed',c?'1':'0');}catch(_){}}"
                "btn.onclick=()=>setC(true);fab.onclick=()=>setC(false);"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            bad_do = run_checker(root, "--pages", "r28_dom_order_bad.html", "--widths", "1440")
            self.assertEqual(bad_do.returncode, 1, bad_do.stdout + "\n" + bad_do.stderr)
            self.assertIn("DOM order", bad_do.stderr)

            (root / "r28_collapse_aria_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 collapse aria bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                ".site-rail-fab{display:none;position:fixed;left:10px;top:16px;width:36px;height:36px;}"
                "html[data-rail-collapsed='true'] .wrap{grid-template-columns:minmax(0,1fr);gap:0;padding-left:56px;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "html[data-rail-collapsed='true'] .site-rail-fab{display:inline-flex;}"
                "</style></head>"
                "<body><header class='site-bar'></header>"
                "<button type='button' class='site-rail-fab' aria-controls='r28-ca-rail' aria-label='Open menu' aria-expanded='true'></button>"
                "<div class='wrap'>"
                "<nav id='r28-ca-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<span class='site-rail-panel-title'>Menu</span>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-ca-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main style='padding-top:16px;'><p style='margin:0;'>Collapse button aria stays true</p></main>"
                "</div>"
                "<script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "const fab=document.querySelector('.site-rail-fab');"
                "function setC(c){fab.setAttribute('aria-expanded',String(!c));"
                "if(c)document.documentElement.setAttribute('data-rail-collapsed','true');"
                "else document.documentElement.removeAttribute('data-rail-collapsed');"
                "try{localStorage.setItem('learn-rail-collapsed',c?'1':'0');}catch(_){}}"
                "btn.onclick=()=>setC(true);fab.onclick=()=>setC(false);"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            bad_ca = run_checker(root, "--pages", "r28_collapse_aria_bad.html", "--widths", "1440")
            self.assertEqual(bad_ca.returncode, 1, bad_ca.stdout + "\n" + bad_ca.stderr)
            self.assertIn("collapse button after collapse", bad_ca.stderr)

            (root / "r28_label_mismatch_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 label mismatch bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                ".site-rail-fab{display:none;position:fixed;left:10px;top:16px;width:36px;height:36px;}"
                "html[data-rail-collapsed='true'] .wrap{grid-template-columns:minmax(0,1fr);gap:0;padding-left:56px;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "html[data-rail-collapsed='true'] .site-rail-fab{display:inline-flex;}"
                "</style></head>"
                "<body><header class='site-bar'></header>"
                "<button type='button' class='site-rail-fab' aria-controls='r28-lm-rail' aria-label='Open menu' aria-expanded='true'></button>"
                "<div class='wrap'>"
                "<nav id='r28-lm-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<span class='site-rail-panel-title'>Filters</span>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-lm-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main style='padding-top:16px;'><p style='margin:0;'>Label mismatch with panel title</p></main>"
                "</div>"
                "<script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "const fab=document.querySelector('.site-rail-fab');"
                "function setC(c){btn.setAttribute('aria-expanded',String(!c));fab.setAttribute('aria-expanded',String(!c));"
                "if(c)document.documentElement.setAttribute('data-rail-collapsed','true');"
                "else document.documentElement.removeAttribute('data-rail-collapsed');"
                "try{localStorage.setItem('learn-rail-collapsed',c?'1':'0');}catch(_){}}"
                "btn.onclick=()=>setC(true);fab.onclick=()=>setC(false);"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            bad_lm = run_checker(root, "--pages", "r28_label_mismatch_bad.html", "--widths", "1440")
            self.assertEqual(bad_lm.returncode, 1, bad_lm.stdout + "\n" + bad_lm.stderr)
            self.assertIn("does not match panel title", bad_lm.stderr)

            (root / "r28_no_reopen_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 no reopen bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                ".site-rail-fab{display:none;position:fixed;left:10px;top:16px;width:36px;height:36px;}"
                "html[data-rail-collapsed='true'] .wrap{grid-template-columns:minmax(0,1fr);gap:0;padding-left:56px;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "html[data-rail-collapsed='true'] .site-rail-fab{display:inline-flex;}"
                "</style></head>"
                "<body><header class='site-bar'></header>"
                "<button type='button' class='site-rail-fab' aria-controls='r28-nr-rail' aria-label='Open menu' aria-expanded='true'></button>"
                "<div class='wrap'>"
                "<nav id='r28-nr-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<span class='site-rail-panel-title'>Menu</span>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-nr-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main style='padding-top:16px;'><p style='margin:0;'>Main content widens cleanly</p></main>"
                "</div>"
                "<script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "const fab=document.querySelector('.site-rail-fab');"
                "btn.onclick=()=>{btn.setAttribute('aria-expanded','false');fab.setAttribute('aria-expanded','false');"
                "document.documentElement.setAttribute('data-rail-collapsed','true');"
                "try{localStorage.setItem('learn-rail-collapsed','1');}catch(_){}};"
                "fab.onclick=()=>{};"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            bad_nr = run_checker(root, "--pages", "r28_no_reopen_bad.html", "--widths", "1440")
            self.assertEqual(bad_nr.returncode, 1, bad_nr.stdout + "\n" + bad_nr.stderr)
            self.assertIn("r28_no_reopen_bad.html|R28|.site-rail-fab", bad_nr.stderr)
            self.assertIn("did not reopen", bad_nr.stderr)

            (root / "r28_no_widen_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 no widen bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                ".site-rail-fab{display:none;position:fixed;left:10px;top:16px;width:36px;height:36px;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "html[data-rail-collapsed='true'] .wrap > main{grid-column:2;}"
                "html[data-rail-collapsed='true'] .site-rail-fab{display:inline-flex;}"
                "</style></head>"
                "<body><header class='site-bar'></header>"
                "<button type='button' class='site-rail-fab' aria-controls='r28-nw-rail' aria-label='Open menu' aria-expanded='true'></button>"
                "<div class='wrap'>"
                "<nav id='r28-nw-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<span class='site-rail-panel-title'>Menu</span>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-nw-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main style='padding-top:16px;'><p style='margin:0;'>Content does not widen</p></main>"
                "</div>"
                "<script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "const fab=document.querySelector('.site-rail-fab');"
                "function setC(c){btn.setAttribute('aria-expanded',String(!c));fab.setAttribute('aria-expanded',String(!c));"
                "if(c)document.documentElement.setAttribute('data-rail-collapsed','true');"
                "else document.documentElement.removeAttribute('data-rail-collapsed');"
                "try{localStorage.setItem('learn-rail-collapsed',c?'1':'0');}catch(_){}}"
                "btn.onclick=()=>setC(true);fab.onclick=()=>setC(false);"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            bad_nw = run_checker(root, "--pages", "r28_no_widen_bad.html", "--widths", "1440")
            self.assertEqual(bad_nw.returncode, 1, bad_nw.stdout + "\n" + bad_nw.stderr)
            self.assertIn("r28_no_widen_bad.html|R28|", bad_nw.stderr)
            self.assertIn("did not widen", bad_nw.stderr)

            (root / "r28_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<style>"
                ".wrap{display:grid;grid-template-columns:208px minmax(0,1fr);gap:24px;}"
                ".site-rail-fab{display:none;position:fixed;left:10px;top:16px;width:36px;height:36px;}"
                "html[data-rail-collapsed='true'] .wrap{grid-template-columns:minmax(0,1fr);gap:0;padding-left:56px;}"
                "html[data-rail-collapsed='true'] .wrap > nav.rail{display:none;}"
                "html[data-rail-collapsed='true'] .site-rail-fab{display:inline-flex;}"
                "</style></head>"
                "<body><header class='site-bar'></header>"
                "<button type='button' class='site-rail-fab' aria-controls='r28-rail' aria-label='Open menu' aria-expanded='true'></button>"
                "<div class='wrap'>"
                "<nav id='r28-rail' class='rail' style='min-height:200px;background:#eee;'>"
                "<span class='site-rail-panel-title'>Menu</span>"
                "<button type='button' class='site-rail-collapse-btn' aria-controls='r28-rail' aria-expanded='true'>X</button>"
                "Links</nav>"
                "<main style='padding-top:16px;'><p style='margin:0;'>Main content widens cleanly without overlapping the floating button</p></main>"
                "</div>"
                "<script>"
                "const btn=document.querySelector('.site-rail-collapse-btn');"
                "const fab=document.querySelector('.site-rail-fab');"
                "function setC(c){btn.setAttribute('aria-expanded',String(!c));fab.setAttribute('aria-expanded',String(!c));"
                "if(c)document.documentElement.setAttribute('data-rail-collapsed','true');"
                "else document.documentElement.removeAttribute('data-rail-collapsed');"
                "try{localStorage.setItem('learn-rail-collapsed',c?'1':'0');}catch(_){}}"
                "btn.onclick=()=>setC(true);fab.onclick=()=>setC(false);"
                "</script></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r28_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r28_detects_shell_rail_and_generic_left_sidebar(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r28_shell_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 shell bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><div class='shell' style='display:grid;grid-template-columns:260px minmax(0,1fr);gap:24px;'>"
                "<aside class='rail' id='rail' style='min-height:240px;background:#eee;'>Course rail</aside>"
                "<main class='book'>Course content without collapse button</main>"
                "</div></body></html>\n",
                encoding="utf-8",
            )
            bad_shell = run_checker(root, "--pages", "r28_shell_bad.html", "--widths", "1440")
            self.assertEqual(bad_shell.returncode, 1, bad_shell.stdout + "\n" + bad_shell.stderr)
            self.assertIn("r28_shell_bad.html|R28|", bad_shell.stderr)

            (root / "r28_generic_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R28 generic bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><div style='display:grid;grid-template-columns:240px minmax(0,1fr);gap:24px;'>"
                "<aside class='sidebar' style='min-height:240px;background:#eee;'>Sidebar</aside>"
                "<main>Content beside an unrecognized left sidebar</main>"
                "</div></body></html>\n",
                encoding="utf-8",
            )
            bad_gen = run_checker(root, "--pages", "r28_generic_bad.html", "--widths", "1440")
            self.assertEqual(bad_gen.returncode, 1, bad_gen.stdout + "\n" + bad_gen.stderr)
            self.assertIn("r28_generic_bad.html|R28|", bad_gen.stderr)

    def test_r9_block_segments_measure_lines_and_card_is_not_skipped(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            long_text = (
                "This sentence is intentionally long enough to wrap onto multiple visual lines "
                "inside an artificially narrow column so the segment line-fill check catches it."
            )
            (root / "r9_structured_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 structured good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div class='note' style='width:100%;'>"
                "<strong style='display:block;'>Heading</strong>"
                "Short single-line note body."
                "</div>"
                "<ul style='width:100%;list-style:none;padding:0;'>"
                "<li><a href='#a'><strong style='display:block;'>Source Title</strong></a>Short one-line description.</li>"
                "</ul></main></body></html>\n",
                encoding="utf-8",
            )
            good_struct = run_checker(root, "--pages", "r9_structured_good.html", "--widths", "1440")
            self.assertEqual(good_struct.returncode, 0, good_struct.stdout + "\n" + good_struct.stderr)

            (root / "r9_block_child_narrow_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 block child narrow bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='outer-note' class='note' style='width:100%;'>"
                "<strong style='display:block;'>Heading</strong>"
                f"<p id='inner-narrow' style='max-width:45ch;margin:0;'>{long_text}</p>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad_inner = run_checker(root, "--pages", "r9_block_child_narrow_bad.html", "--widths", "1440")
            self.assertEqual(bad_inner.returncode, 1, bad_inner.stdout + "\n" + bad_inner.stderr)
            self.assertIn("r9_block_child_narrow_bad.html|R9|", bad_inner.stderr)

            (root / "r9_structured_capped_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 structured capped bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='capped-note' class='note' style='max-width:50ch;'>"
                "<strong style='display:block;'>Heading</strong>"
                "Short note line inside an artificially capped callout box."
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad_capped = run_checker(root, "--pages", "r9_structured_capped_bad.html", "--widths", "1440")
            self.assertEqual(bad_capped.returncode, 1, bad_capped.stdout + "\n" + bad_capped.stderr)
            self.assertIn("r9_structured_capped_bad.html|R9|div#capped-note", bad_capped.stderr)

            (root / "r9_card_not_skipped_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 card bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main><div class='card' style='width:100%;'>"
                f"<p id='card-narrow' style='max-width:45ch;margin:0;'>{long_text}</p>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad_card = run_checker(root, "--pages", "r9_card_not_skipped_bad.html", "--widths", "1440")
            self.assertEqual(bad_card.returncode, 1, bad_card.stdout + "\n" + bad_card.stderr)
            self.assertIn("r9_card_not_skipped_bad.html|R9|p#card-narrow", bad_card.stderr)

    def test_r25_explicit_br_full_width_slot_passes_and_capped_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r25_br_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R25 br good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div style='display:grid;grid-template-columns:1fr 300px;gap:24px;'>"
                "<p style='margin:0;'>First short poetic line.<br>Second short poetic line.</p>"
                "<aside style='background:#eee;padding:12px;'>Art</aside>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r25_br_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

            (root / "r25_br_capped_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R25 br capped bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div style='display:grid;grid-template-columns:1fr 300px;gap:24px;'>"
                "<p id='br-narrow' style='margin:0;max-width:34ch;'>First short poetic line.<br>Second short poetic line.</p>"
                "<aside style='background:#eee;padding:12px;'>Art</aside>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r25_br_capped_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r25_br_capped_bad.html|R25|p#br-narrow", bad.stderr)

    def test_r11_named_grid_template_areas_hero_passes_while_orphan_grids_fail(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r11_areas_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R11 areas good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div style='display:grid;grid-template-columns:1fr 320px;"
                "grid-template-areas:\"eye eye\" \"title search\" \"dek search\";gap:12px;'>"
                "<span style='grid-area:eye;'>Eyebrow</span>"
                "<h1 style='grid-area:title;margin:0;'>Title</h1>"
                "<p style='grid-area:dek;margin:0;'>Dek copy</p>"
                "<div style='grid-area:search;'>Search box</div>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r11_areas_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

            (root / "r11_areas_orphan_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R11 areas orphan bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='areas-orphan' style='display:grid;grid-template-columns:1fr 1fr;"
                "grid-template-areas:\"a b\" \"c d\" \"e .\";gap:12px;'>"
                "<div style='grid-area:a;'>1</div><div style='grid-area:b;'>2</div>"
                "<div style='grid-area:c;'>3</div><div style='grid-area:d;'>4</div>"
                "<div style='grid-area:e;'>5</div>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad_areas = run_checker(root, "--pages", "r11_areas_orphan_bad.html", "--widths", "1440")
            self.assertEqual(bad_areas.returncode, 1, bad_areas.stdout + "\n" + bad_areas.stderr)
            self.assertIn("r11_areas_orphan_bad.html|R11|div#areas-orphan", bad_areas.stderr)

            (root / "r11_orphan_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R11 orphan bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='orphan-grid' style='display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;'>"
                "<div>1</div><div>2</div><div>3</div><div>4</div>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r11_orphan_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r11_orphan_bad.html|R11|div#orphan-grid", bad.stderr)

    def test_r11_prime_two_col_orphan_fails_and_align_end_single_row_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r11_align_end_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R11 align-end single row good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div style='display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:end;'>"
                "<div style='height:48px;'>A</div>"
                "<div style='height:96px;'>B</div>"
                "<div style='height:48px;'>C</div>"
                "<div style='height:48px;'>D</div>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r11_align_end_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

            (root / "r11_prime2_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R11 prime 2-col orphan bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div id='prime2-grid' style='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;'>"
                "<div>1</div><div>2</div><div>3</div><div>4</div><div>5</div>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r11_prime2_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r11_prime2_bad.html|R11|div#prime2-grid", bad.stderr)

    def test_r10_runs_on_non_ds_pages(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r10_plain_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R10 plain bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main><section>"
                "<p id='shifted' style='margin-left:60px;'>Misaligned paragraph on a non-ds page.</p>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r10_plain_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r10_plain_bad.html|R10|p#shifted", bad.stderr)

            (root / "r10_plain_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R10 plain good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main><section>"
                "<p style='margin:0;'>Flush-left paragraph on a non-ds page.</p>"
                "</section></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r10_plain_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

    def test_r9_narrow_card_word_wrap_passes_while_capped_and_wide_fail(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r9_narrow_card_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 narrow card good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div style='width:38ch;font:15px/1.4 monospace;'>"
                "<p style='margin:0;'>alpha beta gamma delta epsilo measurements</p>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r9_narrow_card_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

            (root / "r9_narrow_card_capped_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 narrow card capped bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div style='width:38ch;font:15px/1.4 monospace;'>"
                "<p id='capped-narrow' style='margin:0;max-width:26ch;'>alpha beta gamma delta epsilo measurements</p>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad_capped = run_checker(root, "--pages", "r9_narrow_card_capped_bad.html", "--widths", "1440")
            self.assertEqual(bad_capped.returncode, 1, bad_capped.stdout + "\n" + bad_capped.stderr)
            self.assertIn("r9_narrow_card_capped_bad.html|R9|p#capped-narrow", bad_capped.stderr)

            (root / "r9_wide_ragged_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 wide ragged bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main>"
                "<div style='width:68ch;font:15px/1.4 monospace;'>"
                "<p id='wide-ragged' style='margin:0;'>xxxxxxxxxx xxxxxxxxxx xxxxxxxxxx xxxxxxxxxx xxxxxxxx yyyyyyyyyyyyyyyyyyyy</p>"
                "</div></main></body></html>\n",
                encoding="utf-8",
            )
            bad_wide = run_checker(root, "--pages", "r9_wide_ragged_bad.html", "--widths", "1440")
            self.assertEqual(bad_wide.returncode, 1, bad_wide.stdout + "\n" + bad_wide.stderr)
            self.assertIn("r9_wide_ragged_bad.html|R9|p#wide-ragged", bad_wide.stderr)

    def test_r9_inline_flex_eyebrow_single_row_passes_and_wrapped_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            (root / "r9_eyebrow_good.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 eyebrow good</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main style='padding:16px;'><header>"
                "<p class='eyebrow' style='display:inline-flex;align-items:center;gap:6px;"
                "font:700 11px monospace;padding:4px 10px;border:1px solid #999;margin:0;white-space:nowrap;'>"
                "DEEP DIVE &middot; <span class='sd-ext' style='display:inline-flex;align-items:center;"
                "margin:0;padding:2px 8px;font:700 10.5px/1.2 monospace;border:1px solid #999;'>Extension</span>"
                "</p></header></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r9_eyebrow_good.html", "--widths", "1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)

            (root / "r9_eyebrow_wrapped_bad.html").write_text(
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R9 eyebrow wrapped bad</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'></head>"
                "<body><main style='padding:16px;'><header>"
                "<p id='wrapped-eyebrow' class='eyebrow' style='display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;"
                "max-width:120px;font:700 11px monospace;padding:4px 10px;border:1px solid #999;margin:0;'>"
                "DEEP DIVE &middot; <span class='sd-ext' style='display:inline-flex;align-items:center;"
                "margin:0;padding:2px 8px;font:700 10.5px/1.2 monospace;border:1px solid #999;'>Extension</span>"
                "</p></header></main></body></html>\n",
                encoding="utf-8",
            )
            bad = run_checker(root, "--pages", "r9_eyebrow_wrapped_bad.html", "--widths", "1440")
            self.assertEqual(bad.returncode, 1, bad.stdout + "\n" + bad.stderr)
            self.assertIn("r9_eyebrow_wrapped_bad.html|R9|p#wrapped-eyebrow", bad.stderr)

    def test_r29_hero_balance_and_case_card_placement(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_ds_root(root)
            head = (
                "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
                "<title>R29</title><link rel='icon' href='data:,'>"
                "<link rel='stylesheet' href='assets/site.css'>"
                "<link rel='stylesheet' href='system-design/assets/ds.css'></head>"
            )
            dek = (
                "This introductory sentence describes the system design problem cleanly "
                "and spans the full left column width next to the glance strip without "
                "leaving an empty cap."
            )
            (root / "r29_short_diag.html").write_text(
                f"{head}<body><main><header class='hero'>"
                "<div class='sd-hero-cols' style='display:grid;grid-template-columns:1.12fr 1fr;gap:32px;align-items:start;'>"
                "<div class='sd-hero-main' style='display:grid;gap:12px;align-content:start;'>"
                "<h1 style='margin:0;font:800 44px/1.05 sans-serif;'>Balanced hero heading across two lines</h1>"
                f"<p class='dek' style='margin:0;font:16px/1.5 sans-serif;'>{dek}</p>"
                "<div class='meta' style='display:flex;gap:8px;'><span style='border:1px solid #ccc;padding:4px 10px;'>12 sections</span></div>"
                "</div>"
                "<div class='sd-hero-side'><div class='sd-glance' style='height:80px;border:1px solid #ccc;padding:12px;'>"
                "<div class='sd-glance-strip'><b>Client</b></div></div></div>"
                "</div></header></main></body></html>\n",
                encoding="utf-8",
            )
            bad_diag = run_checker(root, "--pages", "r29_short_diag.html", "--widths", "1280,1440")
            self.assertEqual(bad_diag.returncode, 1, bad_diag.stdout + "\n" + bad_diag.stderr)
            self.assertIn("r29_short_diag.html|R29|div.sd-hero-cols", bad_diag.stderr)

            (root / "r29_short_text.html").write_text(
                f"{head}<body><main><header class='hero'>"
                "<div class='sd-hero-cols' style='display:grid;grid-template-columns:1.12fr 1fr;gap:32px;align-items:stretch;'>"
                "<div class='sd-hero-main' style='display:grid;gap:12px;align-content:start;'>"
                "<h1 style='margin:0;font:800 32px/1.1 sans-serif;'>Short</h1>"
                "</div>"
                "<div class='sd-hero-side'><div class='sd-glance' style='height:260px;border:1px solid #ccc;padding:12px;'>"
                "<div class='sd-glance-strip'><b>Client</b></div></div></div>"
                "</div></header></main></body></html>\n",
                encoding="utf-8",
            )
            bad_text = run_checker(root, "--pages", "r29_short_text.html", "--widths", "1280,1440")
            self.assertEqual(bad_text.returncode, 1, bad_text.stdout + "\n" + bad_text.stderr)
            self.assertIn("r29_short_text.html|R29|div.sd-hero-cols", bad_text.stderr)

            (root / "r29_case_in_col.html").write_text(
                f"{head}<body><main><header class='hero'>"
                "<div class='sd-hero-cols' style='display:grid;grid-template-columns:1.12fr 1fr;gap:32px;align-items:stretch;'>"
                "<div class='sd-hero-main' style='display:grid;gap:12px;align-content:start;'>"
                "<h1 style='margin:0;font:800 44px/1.05 sans-serif;'>Hero heading</h1>"
                f"<p class='dek' style='margin:0;font:16px/1.5 sans-serif;'>{dek}</p>"
                "</div>"
                "<div class='sd-hero-side' style='display:flex;flex-direction:column;gap:12px;'>"
                "<div class='sd-glance' style='border:1px solid #ccc;padding:12px;'><b>Client</b></div>"
                "<div class='case-card' style='border:1px solid #ccc;padding:12px;'>Scenario</div>"
                "</div></div></header></main></body></html>\n",
                encoding="utf-8",
            )
            bad_case = run_checker(root, "--pages", "r29_case_in_col.html", "--widths", "1280,1440")
            self.assertEqual(bad_case.returncode, 1, bad_case.stdout + "\n" + bad_case.stderr)
            self.assertIn("r29_case_in_col.html|R29|div.case-card", bad_case.stderr)

            (root / "r29_good.html").write_text(
                f"{head}<body><main><header class='hero'>"
                "<div class='sd-hero-cols' style='display:grid;grid-template-columns:1.12fr 1fr;gap:32px;align-items:stretch;'>"
                "<div class='sd-hero-main' style='display:grid;gap:12px;align-content:start;'>"
                "<h1 style='margin:0;font:800 44px/1.05 sans-serif;'>Balanced hero heading across two lines</h1>"
                f"<p class='dek' style='margin:0;font:16px/1.5 sans-serif;'>{dek}</p>"
                "<div class='meta' style='display:flex;flex-wrap:wrap;gap:8px;'>"
                "<span style='border:1px solid #ccc;padding:4px 10px;'>12 sections</span>"
                "<span style='border:1px solid #ccc;padding:4px 10px;'>Hard · 45 min</span>"
                "</div></div>"
                "<div class='sd-hero-side' style='display:flex;flex-direction:column;'>"
                "<div class='sd-glance' style='flex:1 1 auto;display:flex;flex-direction:column;border:1px solid #ccc;padding:12px;'>"
                "<div class='sd-glance-strip' style='flex:1 1 auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:1fr;gap:8px;'>"
                "<div class='sd-glance-node'><b>Client</b><span>req</span></div>"
                "<div class='sd-glance-node'><b>API</b><span>route</span></div>"
                "<div class='sd-glance-node'><b>Store</b><span>data</span></div>"
                "</div>"
                "<p class='sd-glance-cap' style='margin:8px 0 0;'>Balanced caption.</p>"
                "</div></div></div>"
                "<div class='case-card' style='margin-top:20px;border:1px solid #ccc;padding:14px;'>"
                "<p class='case-desc' style='margin:0;'>Full-width running scenario below the hero columns.</p>"
                "</div></header></main></body></html>\n",
                encoding="utf-8",
            )
            good = run_checker(root, "--pages", "r29_good.html", "--widths", "1280,1440")
            self.assertEqual(good.returncode, 0, good.stdout + "\n" + good.stderr)


if __name__ == "__main__":
    raise SystemExit(unittest.main())
