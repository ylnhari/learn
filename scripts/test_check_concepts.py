#!/usr/bin/env python3
"""Tests for the concept linker and check_concepts.py. Needs Playwright (Chromium).

  python scripts/test_check_concepts.py
"""

from __future__ import annotations

import asyncio
import math
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_concepts  # noqa: E402

ROOT = check_concepts.ROOT

FIXTURE = """<!doctype html><html><head><meta charset="utf-8"><script src="../../assets/site.js"></script></head><body>
<h1>NDCG heading</h1>
<section><h2>One</h2><p id="a">We report NDCG@10 and p99 latency. NDCG again.</p>
<p><a id="own" href="https://example.com/">BM25 elsewhere</a> <code>HNSW</code> <button>MRR</button></p>
<div id="flex" style="display:flex">uses HNSW here</div></section>
<section><h2>Two</h2><p id="b">NDCG once more.</p><p id="late"></p></section>
<script>setTimeout(function () { document.getElementById('late').textContent = 'Added later: speculative decoding.'; }, 100);</script>
</body></html>"""


class LinkerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp())
        shutil.copytree(ROOT / "assets", cls.tmp / "assets")
        shutil.copytree(ROOT / "concepts", cls.tmp / "concepts")
        page = cls.tmp / "explainers" / "rag-fixture" / "index.html"
        page.parent.mkdir(parents=True)
        page.write_text(FIXTURE, encoding="utf-8")
        cls.rel = "explainers/rag-fixture/index.html"
        cls.result = asyncio.run(check_concepts.audit([cls.rel], cls.tmp))[cls.rel]

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_every_mention_is_covered(self):
        self.assertEqual(self.result.get("error"), None)
        self.assertEqual(self.result["missing"], [])

    def test_first_mention_per_section_only(self):
        # NDCG in two sections, p99, latency, HNSW in the flex box, speculative decoding added late.
        self.assertEqual(self.result["count"], 6)

    def test_headings_code_buttons_and_links_are_left_alone(self):
        self.assertNotIn("bm25", self.result["terms"])
        self.assertNotIn("mrr", self.result["terms"])

    def test_links_resolve(self):
        self.assertEqual(check_concepts.page_errors({self.rel: self.result}, self.tmp), [])

    def test_unlinked_term_fails(self):
        errors = check_concepts.page_errors({"x.html": {"missing": [["ndcg", "NDCG"]], "links": []}}, self.tmp)
        self.assertEqual(len(errors), 1)

    def test_broken_target_fails(self):
        base = "http://learn.local/concepts/"
        self.assertIsNotNone(check_concepts.link_error(base + "ranking-metrics/#nope", self.tmp))
        self.assertIsNotNone(check_concepts.link_error(base + "nope/#ndcg", self.tmp))
        self.assertIsNone(check_concepts.link_error(base + "ranking-metrics/#ndcg", self.tmp))

    def test_no_alias_starts_or_ends_with_a_space(self):
        for _slug, _title, _topic, _dek, items in check_concepts.build_concepts.FAMILIES:
            for tid, _name, aliases, *_ in items:
                for alias in aliases.split("||"):
                    self.assertEqual(alias, alias.strip(), tid)

    def test_all_term_targets_exist(self):
        self.assertEqual(check_concepts.target_errors(), [])


# (page, sentence, terms that must be linked, terms that must not be)
ALIAS_CASES = [
    ("explainers/rag-fixture", "Track MAPE and APE for each store.", [], ["wape"]),
    ("explainers/rag-fixture", "Track WMAPE for each store.", ["wape"], []),
    ("explainers/rag-fixture", "We report hit rate@10 and HR@10.", ["hit-rate-at-k"], ["recall-at-k"]),
    ("explainers/rag-fixture", "PostgreSQL uses MVCC.", ["mvcc"], ["optimistic-concurrency"]),
    ("system-design/ads-fixture", "Watch RocksDB compaction and index compaction overhead.", [], ["compaction"]),
    ("system-design/ads-fixture", "Long chats need context compaction.", ["compaction"], []),
    ("explainers/rag-fixture", "A recall-oriented stage is NDCG-agnostic.", [], ["recall-at-k", "ndcg"]),
]


class AliasTest(unittest.TestCase):
    """The page audit shares the linker's patterns, so wrong matches need their own cases."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp())
        shutil.copytree(ROOT / "assets", cls.tmp / "assets")
        shutil.copytree(ROOT / "concepts", cls.tmp / "concepts")
        cls.pages = []
        for n, (folder, sentence, _yes, _no) in enumerate(ALIAS_CASES):
            page = cls.tmp / f"{folder}-{n}" / "index.html"
            page.parent.mkdir(parents=True)
            page.write_text(f'<!doctype html><html><head><meta charset="utf-8"><script src="../../assets/site.js"></script></head>'
                            f"<body><p>{sentence}</p></body></html>", encoding="utf-8")
            cls.pages.append(f"{folder}-{n}/index.html")
        cls.results = asyncio.run(check_concepts.audit(cls.pages, cls.tmp))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_aliases_match_only_their_own_meaning(self):
        for rel, (_folder, sentence, yes, no) in zip(self.pages, ALIAS_CASES):
            terms = self.results[rel]["terms"]
            for tid in yes:
                self.assertIn(tid, terms, sentence)
            for tid in no:
                self.assertNotIn(tid, terms, sentence)


# Drives every position of a slider and returns the figure text at each one.
SWEEP_JS = r"""
([id, index]) => {
  const fig = document.querySelector('#' + id + ' .cx-fig');
  const input = fig.querySelectorAll('input[type=range]')[index];
  const out = [];
  for (let v = +input.min; v <= +input.max + 1e-9; v += +input.step) {
    input.value = v;
    input.dispatchEvent(new Event('input'));
    out.push([+input.value, fig.querySelector('.cx-calc').textContent, fig.querySelector('.cx-stage').textContent,
      [...fig.querySelectorAll('.cx-row')].map(r => r.children[1].childElementCount)]);
  }
  return out;
}
"""


class NumbersTest(unittest.TestCase):
    """What the visuals print must be true at every slider position."""

    @classmethod
    def setUpClass(cls):
        async def run():
            from playwright.async_api import async_playwright
            async with async_playwright() as p:
                browser = await p.chromium.launch()
                context = await check_concepts.new_context(browser, ROOT)
                page = await context.new_page()

                async def visit(slug):
                    await page.goto(f"{check_concepts.check_pages.FAKE_ORIGIN}/concepts/{slug}/index.html")
                    await page.wait_for_timeout(400)

                async def calc(tid):
                    return await page.inner_text(f"#{tid} .cx-calc")

                got = {}
                await visit("experiments")
                got["srm_default"] = await calc("sample-ratio-mismatch")
                got["srm"] = await page.evaluate(SWEEP_JS, ["sample-ratio-mismatch", 0])
                got["power"] = await page.evaluate(SWEEP_JS, ["statistical-power", 1])
                await visit("llm-evals")
                got["bench"] = await page.evaluate(SWEEP_JS, ["benchmark-scores", 0])
                await visit("error-metrics")
                got["float"] = await page.evaluate(SWEEP_JS, ["dynamic-range", 0])
                await visit("ranking-metrics")
                for cell in await page.query_selector_all('#average-precision button[aria-pressed="true"]'):
                    await page.click('#average-precision button[aria-pressed="true"] >> nth=0')
                got["ap_empty"] = await calc("average-precision")
                got["precision"] = await calc("precision-at-k")
                got["recall"] = await calc("recall-at-k")
                await visit("classification-metrics")
                got["f1"] = await page.inner_text("#f1-score .cx-stage")
                await visit("classical-models")
                got["poisson_ticks"] = await page.eval_on_selector_all("#poisson-regression svg text", "a => a.map(t => t.textContent)")
                await visit("retrieval")
                await page.click('#hybrid-search button:text-is("fused")')
                got["fused"] = await page.inner_text("#hybrid-search .cx-stage")
                await browser.close()
                return got
        cls.got = asyncio.run(run())

    def test_sample_ratio_verdict_never_contradicts_the_printed_p(self):
        self.assertIn("broken split", self.got["srm_default"])
        for value, calc, *_ in self.got["srm"]:
            p = float(re.search(r"p = ([0-9.e-]+)", calc).group(1))
            if "consistent" in calc:
                self.assertGreater(p, 0.001, f"users in A = {value}: {calc}")
            else:
                self.assertLessEqual(p, 0.001, f"users in A = {value}: {calc}")

    def test_power_at_the_required_sample_size_is_80_percent(self):
        for lift, calc, *_ in self.got["power"]:
            need = int(re.search(r"([0-9,]+) per arm", calc).group(1).replace(",", ""))
            d = lift / 100
            se = math.sqrt((0.1 * 0.9 + (0.1 + d) * (0.9 - d)) / need)
            self.assertAlmostEqual(0.5 * (1 + math.erf((d / se - 1.96) / math.sqrt(2))), 0.8, delta=0.005)

    def test_benchmark_gap_can_be_both_noise_and_signal(self):
        texts = [calc for _v, calc, *_ in self.got["bench"]]
        self.assertTrue(any("within the noise" in t for t in texts))
        self.assertTrue(any("larger than the noise" in t for t in texts))

    def test_float_bits_add_to_eight(self):
        for e, calc, *_ in self.got["float"]:
            exponent, mantissa = map(int, re.search(r"1 sign \+ (\d+) \+ (\d+) bits", calc).groups())
            self.assertEqual(1 + exponent + mantissa, 8, f"exponent bits {e}: {calc}")

    def test_average_precision_with_nothing_relevant(self):
        self.assertNotIn("() / 0", self.got["ap_empty"])
        self.assertNotIn("NaN", self.got["ap_empty"])

    def test_precision_and_recall_start_with_different_answers(self):
        self.assertNotEqual(self.got["precision"].split("=")[-1], self.got["recall"].split("=")[-1])

    def test_f1_and_plain_mean_print_differently_at_the_default(self):
        printed = re.findall(r"0\.\d+", self.got["f1"])
        self.assertEqual(len(printed), 4, self.got["f1"])
        self.assertNotEqual(printed[2], printed[3])

    def test_count_axis_is_labelled_in_whole_numbers(self):
        ticks = [t for t in self.got["poisson_ticks"] if t]
        self.assertIn("15", ticks)
        self.assertNotIn("-0.5", ticks)
        self.assertNotIn("15.5", ticks)

    def test_fused_results_show_where_each_came_from(self):
        self.assertRegex(self.got["fused"], r"keyword #\d")
        self.assertRegex(self.got["fused"], r"vector #\d")


if __name__ == "__main__":
    unittest.main()
