#!/usr/bin/env python3
"""Mutation tests for scripts/check_posts.py.

Copies the two blog post folders into a temporary directory, injects each past
review mistake one by one, and asserts check_posts.py fails and names the issue.

Run from the repo root:
  python scripts/test_check_posts.py
"""

from __future__ import annotations

import json
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPTS_DIR.parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import check_posts  # noqa: E402


def copy_posts(dst: Path) -> None:
    for rel in (check_posts.CASINO_REL, check_posts.PLANNER_REL):
        src = REPO_ROOT / rel
        target = dst / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(src, target, ignore=shutil.ignore_patterns("images"))
    assets_src = REPO_ROOT / "assets"
    if assets_src.is_dir():
        shutil.copytree(assets_src, dst / "assets")


def mutate_i18n(root: Path, fn) -> None:
    path = root / check_posts.CASINO_REL / "interactive.html"
    text = path.read_text(encoding="utf-8")
    m = re.search(r"(const\s+I18N\s*=\s*)(\{.+?\})(\s*;\s*</script>)", text, re.S)
    assert m is not None, "I18N block not found"
    data = json.loads(m.group(2))
    fn(data)
    new_json = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    updated = text[: m.start(2)] + new_json + text[m.end(2) :]
    path.write_text(updated, encoding="utf-8")


class CheckPostsMutationTests(unittest.TestCase):
    def _with_temp_root(self) -> tempfile.TemporaryDirectory[str]:
        td = tempfile.TemporaryDirectory()
        copy_posts(Path(td.name))
        return td

    def test_baseline_static_passes(self) -> None:
        with self._with_temp_root() as td:
            errors = check_posts.run_checks(Path(td), browser=False)
            self.assertEqual(errors, [], f"Expected clean baseline, got: {errors}")

    def test_casino_mismatched_i18n_keys(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            mutate_i18n(root, lambda d: d["hi"]["ui"].pop("tip"))
            errors = check_posts.check_casino(root)
            self.assertTrue(any("key set differs" in e for e in errors), errors)

    def test_casino_unused_ui_key(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)

            def add_unused(d):
                for lang in d:
                    d[lang]["ui"]["unusedTestKey"] = "dead"

            mutate_i18n(root, add_unused)
            errors = check_posts.check_casino(root)
            self.assertTrue(any("unused ui.*" in e for e in errors), errors)

    def test_casino_860_present(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.CASINO_REL / "index.html"
            p.write_text(p.read_text(encoding="utf-8").replace("8.66", "8.60", 1), encoding="utf-8")
            errors = check_posts.check_casino(root)
            self.assertTrue(any("8.60" in e for e in errors), errors)

    def test_casino_missing_866_in_language_edge(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)

            def drop_866(d):
                d["ta"]["g"]["teenpatti"]["edge"]["text"] = d["ta"]["g"]["teenpatti"]["edge"]["text"].replace("8.66", "9.99")

            mutate_i18n(root, drop_866)
            errors = check_posts.check_casino(root)
            self.assertTrue(any("does not mention 8.66" in e for e in errors), errors)

    def test_casino_simple_strategy_label(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.CASINO_REL / "index.html"
            p.write_text(
                p.read_text(encoding="utf-8").replace("simple rule", "simple strategy", 1),
                encoding="utf-8",
            )
            errors = check_posts.check_casino(root)
            self.assertTrue(any("simple strategy" in e for e in errors), errors)

    def test_casino_raise_with_q64(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.CASINO_REL / "index.html"
            p.write_text(
                p.read_text(encoding="utf-8").replace("play with Q-6-4", "raise with Q-6-4", 1),
                encoding="utf-8",
            )
            errors = check_posts.check_casino(root)
            self.assertTrue(any("raise with Q-6-4" in e for e in errors), errors)

    def test_casino_hindi_odds_explain_wrong_order(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            mutate_i18n(
                root,
                lambda d: d["hi"]["ui"].__setitem__(
                    "oddsExplain", '"X के बदले Y" का मतलब: उल्टा क्रम।'
                ),
            )
            errors = check_posts.check_casino(root)
            self.assertTrue(any("oddsExplain" in e for e in errors), errors)

    def test_casino_chart_alt_missing_terms(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.CASINO_REL / "index.html"
            text = p.read_text(encoding="utf-8")
            text = text.replace("perfect strategy", "basic play")
            p.write_text(text, encoding="utf-8")
            errors = check_posts.check_casino(root)
            self.assertTrue(any("perfect strategy" in e for e in errors), errors)

    def test_planner_missing_dinner_restaurant(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.PLANNER_REL / "index.html"
            text = p.read_text(encoding="utf-8").replace("Bomra’s", "Ghost Bistro", 1)
            p.write_text(text, encoding="utf-8")
            errors, _ = check_posts.check_planner_static(root)
            self.assertTrue(any("Ghost Bistro" in e for e in errors), errors)

    def test_planner_charger_km_out_of_bounds(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.PLANNER_REL / "planner-data.js"
            text = p.read_text(encoding="utf-8").replace(
                '{ legId: "dir-go-1", km: 56 }',
                '{ legId: "dir-go-1", km: 999 }',
                1,
            )
            p.write_text(text, encoding="utf-8")
            errors, _ = check_posts.check_planner_static(root)
            self.assertTrue(any("outside [0," in e for e in errors), errors)

    def test_planner_reverse_marker_mismatch(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.PLANNER_REL / "planner-data.js"
            text = p.read_text(encoding="utf-8").replace(
                '{ legId: "cst-bk-2", km: 345, planned: true',
                '{ legId: "cst-bk-2", km: 342, planned: true',
                1,
            )
            p.write_text(text, encoding="utf-8")
            errors, _ = check_posts.check_planner_static(root)
            self.assertTrue(any("markers inconsistent" in e for e in errors), errors)

    def test_planner_phone_number_detected(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.PLANNER_REL / "index.html"
            text = p.read_text(encoding="utf-8").replace(
                "</body>", "<p>Call +91 98765 43210</p></body>", 1
            )
            p.write_text(text, encoding="utf-8")
            errors, _ = check_posts.check_planner_static(root)
            self.assertTrue(any("phone numbers" in e for e in errors), errors)

    def test_planner_missing_cs_endpoint_snap(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.PLANNER_REL / "planner.css"
            text = p.read_text(encoding="utf-8").replace(
                ".cs-endpoint { flex: 0 0 142px; display: flex; flex-direction: column; scroll-snap-align: start; }",
                ".cs-endpoint { flex: 0 0 142px; display: flex; flex-direction: column; }",
                1,
            )
            p.write_text(text, encoding="utf-8")
            errors, _ = check_posts.check_planner_static(root)
            self.assertTrue(any("scroll-snap-align" in e for e in errors), errors)

    def test_planner_non_iso_last_checked(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            p = root / check_posts.PLANNER_REL / "planner-data.js"
            text = p.read_text(encoding="utf-8").replace(
                'lastChecked: "2026-12-28"',
                'lastChecked: "28 Dec 2026"',
                1,
            )
            p.write_text(text, encoding="utf-8")
            errors, _ = check_posts.check_planner_static(root)
            self.assertTrue(any("not ISO" in e for e in errors), errors)


try:
    import playwright.sync_api  # noqa: F401

    HAS_PLAYWRIGHT = True
except ImportError:
    HAS_PLAYWRIGHT = False


@unittest.skipUnless(HAS_PLAYWRIGHT, "playwright not installed")
class CheckPostsBrowserMutationTests(unittest.TestCase):
    def _with_temp_root(self) -> tempfile.TemporaryDirectory[str]:
        td = tempfile.TemporaryDirectory()
        copy_posts(Path(td.name))
        return td

    def _run_browser(self, root: Path) -> list[str]:
        static_errs, data = check_posts.check_planner_static(root)
        self.assertEqual(static_errs, [], f"Expected static baseline to pass, got: {static_errs}")
        assert data is not None
        return check_posts.check_planner_browser(root, data)

    def _replace_once(self, path: Path, target: str, replacement: str) -> None:
        text = path.read_text(encoding="utf-8")
        self.assertIn(target, text, f"Mutation target not found in {path.name}: {target!r}")
        path.write_text(text.replace(target, replacement, 1), encoding="utf-8")

    def test_browser_baseline_passes(self) -> None:
        with self._with_temp_root() as td:
            errors = check_posts.run_checks(Path(td), browser=True)
            self.assertEqual(errors, [], f"Expected clean browser baseline, got: {errors}")

    def test_browser_chargers_render_zero_cards(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            self._replace_once(
                root / check_posts.PLANNER_REL / "planner-app.js",
                "var shown = applyStripFilter(list, fObj);",
                "var shown = [];",
            )
            errors = self._run_browser(root)
            self.assertTrue(any("rendered 0 charger cards" in e for e in errors), errors)

    def test_browser_working_badge_missing(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            self._replace_once(
                root / check_posts.PLANNER_REL / "planner-app.js",
                "'<div class=\"cs-status ' + st.cls + '\">' + esc(fmtChargerCheck(c)) + chargerSourceLink(c) + '</div>'",
                "'<div class=\"cs-status doubtful\">Check live</div>'",
            )
            errors = self._run_browser(root)
            self.assertTrue(any("missing Working badge" in e for e in errors), errors)

    def test_browser_petrol_mode_leak(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            self._replace_once(
                root / check_posts.PLANNER_REL / "planner-app.js",
                "VEHICLE_LABELS[state.vehicleType]) + ' mode · Road food &amp; break stops shown</span>'",
                "VEHICLE_LABELS[state.vehicleType]) + ' mode · Road food &amp; break stops shown' + (state.vehicleType === 'petrol' ? ' · Ask stay for 15A socket' : '') + '</span>'",
            )
            errors = self._run_browser(root)
            self.assertTrue(any("Petrol mode" in e and "15A" in e for e in errors), errors)

    def test_browser_diesel_mode_leak(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            self._replace_once(
                root / check_posts.PLANNER_REL / "planner-app.js",
                "VEHICLE_LABELS[state.vehicleType]) + ' mode · Road food &amp; break stops shown</span>'",
                "VEHICLE_LABELS[state.vehicleType]) + ' mode · Road food &amp; break stops shown' + (state.vehicleType === 'diesel' ? ' · CCS2 kWh' : '') + '</span>'",
            )
            errors = self._run_browser(root)
            self.assertTrue(any("Diesel mode" in e and "CCS2" in e for e in errors), errors)

    def test_browser_cng_mode_leak(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            self._replace_once(
                root / check_posts.PLANNER_REL / "planner-app.js",
                "VEHICLE_LABELS[state.vehicleType]) + ' mode · Road food &amp; break stops shown</span>'",
                "VEHICLE_LABELS[state.vehicleType]) + ' mode · Road food &amp; break stops shown' + (state.vehicleType === 'cng' ? ' · Statiq charger' : '') + '</span>'",
            )
            errors = self._run_browser(root)
            self.assertTrue(any("CNG mode" in e and "Statiq" in e for e in errors), errors)

    def test_browser_downloaded_html_leak(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            self._replace_once(
                root / check_posts.PLANNER_REL / "planner-app.js",
                "'<p class=\"muted\">By ylnhari · Bengaluru to Goa Road Trip Planner</p></body></html>'",
                "'<p class=\"muted\">By ylnhari · Jio-bp 50 kWh charger note</p></body></html>'",
            )
            errors = self._run_browser(root)
            self.assertTrue(any("downloaded HTML" in e and "Jio-bp" in e for e in errors), errors)

    def test_browser_mobile_clipped_overflow_360(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            css_path = root / check_posts.PLANNER_REL / "planner.css"
            css_path.write_text(
                css_path.read_text(encoding="utf-8") + "\n.hub-hero h1 { width: 520px; }\n",
                encoding="utf-8",
            )
            errors = self._run_browser(root)
            self.assertTrue(
                any("horizontal overflow at 360px" in e and "h1" in e for e in errors),
                errors,
            )

    def test_browser_pageerror_detected(self) -> None:
        with self._with_temp_root() as td:
            root = Path(td)
            app_path = root / check_posts.PLANNER_REL / "planner-app.js"
            app_path.write_text(
                app_path.read_text(encoding="utf-8")
                + '\nsetTimeout(function () { throw new Error("synthetic browser boom"); }, 0);\n',
                encoding="utf-8",
            )
            errors = self._run_browser(root)
            self.assertTrue(any("pageerror" in e and "synthetic browser boom" in e for e in errors), errors)


if __name__ == "__main__":
    unittest.main()
