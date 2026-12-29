#!/usr/bin/env python3
"""Unit tests for scripts/check_frontier_plot.py and its check_links.py hook."""

from __future__ import annotations

import contextlib
import io
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import check_frontier_plot  # noqa: E402
import check_links  # noqa: E402

CHECKER = SCRIPTS_DIR / "check_frontier_plot.py"

FIXTURE_HTML = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Frontier Plot Fixture</title>
</head>
<body>
  <header class="masthead">
    <p class="eyebrow">Frontier LLMs &middot; May 2026</p>
    <p class="lede">Cost per Artificial Analysis Intelligence Index task (read 10 May 2026).</p>
    <p class="snapshot-note">The companion article was written earlier; this chart shows figures read on 10 May 2026.</p>
  </header>

  <div class="takeaway" id="takeaway"></div>

  <div class="panel">
    <div class="controls">
      <button data-mode="index" aria-pressed="true">Intelligence</button>
      <button data-mode="perdollar" aria-pressed="false">Value per $</button>
    </div>

    <p class="glossary"><b>Intelligence Index:</b> benchmark score. <b>Cost per task:</b> USD per task. <b>Open weight:</b> downloadable weights. <b>Frontier line:</b> best result at or below each cost.</p>

    <div class="foot">
      <p>Vertical: Intelligence shows the Index; Value per $ shows points per dollar. Read from model pages on 10 May 2026.</p>
      <p>Plotted: published models. Omitted Alpha and Omitted Beta lack usable figures and are left out; others are omitted using unrounded Index values.</p>
    </div>
  </div>

<script>
/* Model data note.
   Read 10 May 2026 from each model's own page,
   example.invalid/models/<slug>. */
const MODELS = [
  { name: "Alpha Pro 1.2", kind: "paid", idx: 60, cost: 1000, task: 2.0, input: 3, output: 15, slug: "alpha-pro-1-2" },
  { name: "Beta Mini", kind: "paid", idx: 50, cost: 400, task: 0.8, input: 1, output: 5, slug: "beta-mini" },
  { name: "Gamma Open", kind: "open", idx: 40, cost: 200, task: 0.4, input: 0.2, output: 0.8, slug: "gamma-open" },
];
</script>
</body>
</html>
"""


def _write_minimal_site(root: Path, page_html: str | None) -> None:
    (root / "catalog.json").write_text("{}", encoding="utf-8")
    for section in check_links.CONTENT_SECTIONS:
        (root / section).mkdir(parents=True, exist_ok=True)
    if page_html is not None:
        page = root / check_links.FRONTIER_PLOT_REL_PATH
        page.parent.mkdir(parents=True, exist_ok=True)
        page.write_text(page_html, encoding="utf-8")


class TestCheckFrontierPlot(unittest.TestCase):
    def run_checker(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(CHECKER), *args],
            capture_output=True,
            text=True,
            check=False,
        )

    def assert_fails_with(self, old: str, new: str, expected_text: str) -> None:
        self.assertEqual(FIXTURE_HTML.count(old), 1, f"Expected unique match for: {old!r}")
        mutated = FIXTURE_HTML.replace(old, new, 1)
        with tempfile.TemporaryDirectory() as tmp:
            page = Path(tmp) / "interactive.html"
            page.write_text(mutated, encoding="utf-8")
            result = self.run_checker(str(page))
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn(expected_text, result.stderr)

    def test_live_page_passes(self) -> None:
        result = self.run_checker()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_fixture_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            page = Path(tmp) / "interactive.html"
            page.write_text(FIXTURE_HTML, encoding="utf-8")
            result = self.run_checker(str(page))
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_date_mismatch_and_missing(self) -> None:
        cases = [
            ("lede mismatch", "(read 10 May 2026)", "(read 09 May 2026)", "do not match"),
            (
                "snapshot-note mismatch",
                "figures read on 10 May 2026.",
                "figures read on 09 May 2026.",
                "do not match",
            ),
            (
                "footnote mismatch",
                "model pages on 10 May 2026.",
                "model pages on 09 May 2026.",
                "do not match",
            ),
            (
                "MODELS header mismatch",
                "Read 10 May 2026 from each model's own page,",
                "Read 09 May 2026 from each model's own page,",
                "do not match",
            ),
            ("lede missing date", "(read 10 May 2026)", "", "no read date"),
            (
                "snapshot-note missing date",
                "figures read on 10 May 2026.",
                "figures read recently.",
                "no read date",
            ),
            (
                "footnote missing date",
                "model pages on 10 May 2026.",
                "model pages.",
                "no read date",
            ),
            (
                "MODELS header missing date",
                "Read 10 May 2026 from each model's own page,",
                "Read from each model's own page,",
                "no read date",
            ),
            (
                "second conflicting date",
                "(read 10 May 2026)",
                "(read 10 May 2026, updated 11 May 2026)",
                "do not match",
            ),
            (
                "eyebrow month mismatch",
                "Frontier LLMs &middot; May 2026",
                "Frontier LLMs &middot; April 2026",
                "eyebrow month/year",
            ),
            (
                "eyebrow missing month/year",
                "Frontier LLMs &middot; May 2026",
                "Frontier LLMs",
                "missing a month and year",
            ),
        ]
        for label, old, new, expected in cases:
            with self.subTest(case=label):
                self.assert_fails_with(old, new, expected)

    def test_takeaway_rules(self) -> None:
        tag = '<div class="takeaway" id="takeaway"></div>'
        with self.subTest(case="missing takeaway"):
            self.assert_fails_with(tag, "", "expected 1 takeaway element")
        with self.subTest(case="duplicate takeaway"):
            self.assert_fails_with(tag, f"{tag}\n  {tag}", "expected 1 takeaway element")
        with self.subTest(case="takeaway after panel"):
            old = f'{tag}\n\n  <div class="panel">'
            new = f'<div class="panel">\n  {tag}'
            self.assert_fails_with(old, new, "before the chart panel")

    def test_snapshot_note_and_glossary(self) -> None:
        note = (
            '<p class="snapshot-note">The companion article was written earlier; '
            "this chart shows figures read on 10 May 2026.</p>"
        )
        glossary = (
            '<p class="glossary"><b>Intelligence Index:</b> benchmark score. '
            "<b>Cost per task:</b> USD per task. <b>Open weight:</b> downloadable weights. "
            "<b>Frontier line:</b> best result at or below each cost.</p>"
        )
        with self.subTest(case="missing snapshot-note"):
            self.assert_fails_with(note, "", "snapshot-note is missing")
        with self.subTest(case="missing glossary"):
            self.assert_fails_with(glossary, "", "glossary is missing")
        for term in ("Intelligence Index", "Cost per task", "Open weight", "Frontier line"):
            with self.subTest(case=f"glossary missing {term}"):
                expected = term if term == "Intelligence Index" else term.lower()
                self.assert_fails_with(f"<b>{term}:</b>", "<b>Term:</b>", expected)

    def test_footnote_modes_and_unrounded_rule(self) -> None:
        with self.subTest(case="missing Intelligence mode"):
            self.assert_fails_with(
                "Vertical: Intelligence shows",
                "Vertical: Score shows",
                "vertical axis mode 'Intelligence'",
            )
        with self.subTest(case="missing Value per $ mode"):
            self.assert_fails_with(
                "Value per $ shows",
                "Efficiency shows",
                "vertical axis mode 'Value per $'",
            )
        with self.subTest(case="missing unrounded Index values"):
            self.assert_fails_with(
                "unrounded Index values",
                "Index values",
                "unrounded Index values",
            )

    def test_models_slug_and_uniqueness(self) -> None:
        with self.subTest(case="empty slug"):
            self.assert_fails_with(
                'slug: "alpha-pro-1-2"',
                'slug: ""',
                "missing a non-empty slug",
            )
        with self.subTest(case="missing slug"):
            self.assert_fails_with(
                ', slug: "alpha-pro-1-2"',
                "",
                "missing a non-empty slug",
            )
        with self.subTest(case="duplicate name"):
            self.assert_fails_with(
                'name: "Beta Mini"',
                'name: "Alpha Pro 1.2"',
                "duplicate model name",
            )
        with self.subTest(case="duplicate slug"):
            self.assert_fails_with(
                'slug: "beta-mini"',
                'slug: "alpha-pro-1-2"',
                "duplicate slug",
            )

    def test_left_out_models_not_in_models(self) -> None:
        with self.subTest(case="left-out model added to MODELS"):
            self.assert_fails_with(
                "const MODELS = [\n",
                'const MODELS = [\n  { name: "Omitted Alpha", kind: "open", idx: 30, cost: 100, task: 1, input: 1, output: 2, slug: "omitted-alpha" },\n',
                "named as left out",
            )
        with self.subTest(case="dotted plotted model named as left out"):
            self.assert_fails_with(
                "Omitted Alpha and Omitted Beta",
                "Alpha Pro 1.2 and Omitted Beta",
                "named as left out",
            )
        with self.subTest(case="singular lacks usable figures, so it is left out"):
            self.assert_fails_with(
                "Omitted Alpha and Omitted Beta lack usable figures and are left out",
                "Alpha Pro 1.2 lacks usable figures, so it is left out",
                "named as left out",
            )
        with self.subTest(case="plural lack usable figures, so they are left out"):
            self.assert_fails_with(
                "Omitted Alpha and Omitted Beta lack usable figures and are left out",
                "Omitted Alpha and Beta Mini lack usable figures, so they are left out",
                "named as left out",
            )
        with self.subTest(case="so it is left out passes when omitted model absent"):
            mutated = FIXTURE_HTML.replace(
                "Omitted Alpha and Omitted Beta lack usable figures and are left out",
                "Omitted Alpha lacks usable figures, so it is left out",
                1,
            )
            self.assertEqual(check_frontier_plot.check_html(mutated), [])

    def test_extract_left_out_models_wordings(self) -> None:
        cases = [
            (
                "Muse Wonder Full lacks usable figures, so it is left out.",
                ["Muse Wonder Full"],
            ),
            (
                "K2 Horizon 375B A23B and Muse Wonder Full lack usable figures, so they are left out.",
                ["K2 Horizon 375B A23B", "Muse Wonder Full"],
            ),
            (
                "K2 Horizon 375B A23B and Muse Wonder Full lack usable figures and are left out.",
                ["K2 Horizon 375B A23B", "Muse Wonder Full"],
            ),
            (
                "Note: Muse Wonder Full lacks usable figures, so it is also left out.",
                ["Muse Wonder Full"],
            ),
        ]
        for text, expected in cases:
            with self.subTest(text=text):
                self.assertEqual(check_frontier_plot.extract_left_out_models(text), expected)

    def test_check_links_runs_frontier_plot_checks(self) -> None:
        rel_path = check_links.FRONTIER_PLOT_REL_PATH.as_posix()
        cases = [
            ("page missing", None, 0, False),
            ("valid page passes", FIXTURE_HTML, 0, False),
            (
                "invalid page fails",
                FIXTURE_HTML.replace("(read 10 May 2026)", "(read 09 May 2026)", 1),
                1,
                True,
            ),
        ]
        for label, page_html, expected_rc, expect_err in cases:
            with self.subTest(case=label):
                with tempfile.TemporaryDirectory() as tmp:
                    tmp_root = Path(tmp)
                    _write_minimal_site(tmp_root, page_html)
                    out, err = io.StringIO(), io.StringIO()
                    with (
                        mock.patch.object(check_links, "ROOT", tmp_root),
                        contextlib.redirect_stdout(out),
                        contextlib.redirect_stderr(err),
                    ):
                        errors = check_links.check_frontier_plot_page()
                        rc = check_links.main()
                self.assertEqual(rc, expected_rc, out.getvalue() + err.getvalue())
                if expect_err:
                    self.assertTrue(errors)
                    self.assertTrue(any(rel_path in e and "do not match" in e for e in errors))
                    self.assertIn(rel_path, err.getvalue())
                    self.assertIn("do not match", err.getvalue())
                else:
                    self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
