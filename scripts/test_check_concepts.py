#!/usr/bin/env python3
"""Tests for the concept linker and check_concepts.py. Needs Playwright (Chromium).

  python scripts/test_check_concepts.py
"""

from __future__ import annotations

import asyncio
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

    def test_all_term_targets_exist(self):
        self.assertEqual(check_concepts.target_errors(), [])


if __name__ == "__main__":
    unittest.main()
