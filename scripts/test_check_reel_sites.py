#!/usr/bin/env python3
"""Unit tests for scripts/check_reel_sites.py (stdlib only, no live network).

Run from repo root:
  python -m unittest scripts/test_check_reel_sites.py -v
"""

from __future__ import annotations

import copy
import io
import json
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import check_reel_sites  # noqa: E402


class _FakeResponse:
    def __init__(self, status: int) -> None:
        self.status = status
        self.closed = False

    def getcode(self) -> int:
        return self.status

    def close(self) -> None:
        self.closed = True


def _http_error(url: str, code: int) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(url, code, f"HTTP {code}", hdrs={}, fp=io.BytesIO(b""))


def _make_site(
    idx: int = 1,
    **overrides: object,
) -> dict[str, object]:
    item: dict[str, object] = {
        "path": f"https://example-{idx}.vercel.app",
        "external": True,
        "title": f"Example Site {idx}",
        "author": "Dilum Sanjaya",
        "desc": f"Topic {idx}: short plain one-line description.",
    }
    item.update(overrides)
    return item


class RepoCatalogTest(unittest.TestCase):
    def test_repo_catalog_and_wiring_pass(self) -> None:
        root = check_reel_sites.ROOT
        catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
        self.assertEqual(check_reel_sites.validate_catalog(catalog, root=root), [])
        self.assertEqual(check_reel_sites.check_home_wiring(root), [])
        self.assertEqual(check_reel_sites.check_expected_list(catalog), [])
        catalog_short = {"sites": catalog["sites"][1:]}
        self.assertTrue(check_reel_sites.check_expected_list(catalog_short))
        for entry in catalog["sites"]:
            self.assertEqual(entry.get("author"), "Dilum Sanjaya")
            self.assertIs(entry.get("external"), True)
            self.assertTrue(entry["path"].startswith("https://"))


class CatalogValidationTest(unittest.TestCase):
    def test_missing_or_empty_sites_fails(self) -> None:
        self.assertTrue(check_reel_sites.validate_catalog({}))
        self.assertTrue(check_reel_sites.validate_catalog({"sites": []}))

    def test_title_required_and_single_line(self) -> None:
        bad_empty = {"sites": [_make_site(title="   ")]}
        bad_multi = {"sites": [_make_site(title="Line 1\nLine 2")]}
        self.assertTrue(any("title" in e for e in check_reel_sites.validate_catalog(bad_empty)))
        self.assertTrue(any("single line" in e for e in check_reel_sites.validate_catalog(bad_multi)))

    def test_url_must_be_https_without_whitespace(self) -> None:
        for bad_url in (
            "http://example.vercel.app",
            "sites/example/",
            "https://example.vercel.app/with space",
            "https://",
            "https://example.vercel.app:badport",
        ):
            errs = check_reel_sites.validate_catalog({"sites": [_make_site(path=bad_url)]})
            self.assertTrue(errs, f"Expected failure for {bad_url!r}")

    def test_external_true_required(self) -> None:
        errs = check_reel_sites.validate_catalog({"sites": [_make_site(external=False)]})
        self.assertTrue(any("external=true" in e for e in errs))

    def test_desc_must_be_one_short_line(self) -> None:
        empty = {"sites": [_make_site(desc="")]}
        multi = {"sites": [_make_site(desc="First line\nSecond line")]}
        long_desc = {"sites": [_make_site(desc="a" * (check_reel_sites.MAX_DESC_LEN + 1))]}
        self.assertTrue(any("desc" in e for e in check_reel_sites.validate_catalog(empty)))
        self.assertTrue(any("one line" in e for e in check_reel_sites.validate_catalog(multi)))
        self.assertTrue(any("too long" in e for e in check_reel_sites.validate_catalog(long_desc)))

    def test_duplicate_url_and_title_fail(self) -> None:
        dup_url = {
            "sites": [
                _make_site(1, path="https://Example.vercel.app/"),
                _make_site(2, path="https://example.vercel.app"),
            ]
        }
        self.assertTrue(any("duplicates URL" in e for e in check_reel_sites.validate_catalog(dup_url)))

        dup_title = {
            "sites": [
                _make_site(1, title="Demo Site"),
                _make_site(2, title="demo site"),
            ]
        }
        self.assertTrue(any("duplicates title" in e for e in check_reel_sites.validate_catalog(dup_title)))

        dup_cross = {
            "tools": [{"path": "https://example-1.vercel.app/"}],
            "sites": [_make_site(1, path="https://example-1.vercel.app")],
        }
        self.assertTrue(any("duplicates URL" in e for e in check_reel_sites.validate_catalog(dup_cross)))

    def test_section_home_page_disallowed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "sites").mkdir()
            (root / "sites" / "index.html").write_text("<html></html>", encoding="utf-8")
            errs = check_reel_sites.validate_catalog({"sites": [_make_site(1)]}, root=root)
            self.assertTrue(any("sites/index.html" in e for e in errs))


class HomeWiringTest(unittest.TestCase):
    def _write_minimal_site(self, root: Path) -> None:
        (root / "assets").mkdir(parents=True, exist_ok=True)
        (root / "index.html").write_text(
            '<!doctype html><html><body>'
            '<aside id="home-sidebar"><a href="#sites">Sites</a></aside>'
            '<section id="sites">'
            '<h2 id="h-sites">Sites worth learning from</h2>'
            '<p class="section-note">Other people\'s sites, found in videos.</p>'
            '<div id="grid-sites"></div>'
            '</section>'
            '</body></html>',
            encoding="utf-8",
        )
        (root / "assets" / "site.js").write_text(
            "var sections = [['sites', 'Sites']];",
            encoding="utf-8",
        )
        (root / "assets" / "home.js").write_text(
            "const m = { sites: 'sites' };\n"
            "appendFeatured('grid-sites', cat.sites, 'sites', false);\n"
            "const knownKeys = new Set(['sites']);\n"
            "const secCounts = { sites: 0 };\n"
            "document.getElementById('sb-sites-link');\n"
            "document.getElementById('sb-sites-count');\n",
            encoding="utf-8",
        )

    def test_minimal_valid_wiring_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_minimal_site(root)
            self.assertEqual(check_reel_sites.check_home_wiring(root), [])

    def test_note_with_link_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_minimal_site(root)
            html_path = root / "index.html"
            html_path.write_text(
                html_path.read_text(encoding="utf-8").replace(
                    "found in videos.",
                    'found in <a href="https://example.com">videos</a>.',
                ),
                encoding="utf-8",
            )
            errs = check_reel_sites.check_home_wiring(root)
            self.assertTrue(any("must not contain links" in e for e in errs))

    def test_missing_sidebar_link_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write_minimal_site(root)
            html_path = root / "index.html"
            html_path.write_text(
                html_path.read_text(encoding="utf-8").replace('<a href="#sites">Sites</a>', ""),
                encoding="utf-8",
            )
            errs = check_reel_sites.check_home_wiring(root)
            self.assertTrue(any("home-sidebar" in e for e in errs))


class LiveUrlCheckTest(unittest.TestCase):
    def test_200_ok_single_attempt(self) -> None:
        calls: list[str] = []

        def opener(req, timeout):
            calls.append(req.get_method())
            return _FakeResponse(200)

        status, msg = check_reel_sites.check_url_live("https://example.vercel.app", opener=opener)
        self.assertEqual(status, "ok")
        self.assertIn("200", msg)
        self.assertEqual(calls, ["HEAD"])

    def test_405_head_falls_back_to_get(self) -> None:
        calls: list[str] = []

        def opener(req, timeout):
            method = req.get_method()
            calls.append(method)
            if method == "HEAD":
                raise _http_error(req.full_url, 405)
            return _FakeResponse(200)

        status, msg = check_reel_sites.check_url_live("https://example.vercel.app", opener=opener)
        self.assertEqual(status, "ok")
        self.assertIn("GET", msg)
        self.assertEqual(calls, ["HEAD", "GET"])

    def test_404_and_410_fail_after_one_retry(self) -> None:
        for code in (404, 410):
            calls: list[str] = []

            def opener(req, timeout, code=code):
                calls.append(req.get_method())
                raise _http_error(req.full_url, code)

            errors, warnings = check_reel_sites.check_urls(
                [_make_site(1)], opener=opener, timeout=3.0, retries=1
            )
            self.assertEqual(len(errors), 1)
            self.assertIn(str(code), errors[0])
            self.assertEqual(warnings, [])
            self.assertEqual(len(calls), 2)

    def test_transient_404_recovers_on_retry(self) -> None:
        calls = 0

        def opener(req, timeout):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise _http_error(req.full_url, 404)
            return _FakeResponse(200)

        status, _msg = check_reel_sites.check_url_live(
            "https://example.vercel.app", opener=opener, retries=1
        )
        self.assertEqual(status, "ok")
        self.assertEqual(calls, 2)

    def test_network_error_warns_only_after_one_retry(self) -> None:
        calls = 0

        def opener(req, timeout):
            nonlocal calls
            calls += 1
            raise urllib.error.URLError("timed out")

        errors, warnings = check_reel_sites.check_urls(
            [_make_site(1)], opener=opener, timeout=3.0, retries=1
        )
        self.assertEqual(errors, [])
        self.assertEqual(len(warnings), 1)
        self.assertIn("network error", warnings[0])
        self.assertEqual(calls, 2)

    def test_http_503_warns_only_after_one_retry(self) -> None:
        calls = 0

        def opener(req, timeout):
            nonlocal calls
            calls += 1
            raise _http_error(req.full_url, 503)

        errors, warnings = check_reel_sites.check_urls(
            [_make_site(1)], opener=opener, timeout=3.0, retries=1
        )
        self.assertEqual(errors, [])
        self.assertEqual(len(warnings), 1)
        self.assertIn("503", warnings[0])
        self.assertEqual(calls, 2)

    def test_skip_network_leaves_valid_copy_clean(self) -> None:
        site = copy.deepcopy(_make_site(1))
        self.assertEqual(check_reel_sites.validate_catalog({"sites": [site]}), [])


if __name__ == "__main__":
    unittest.main()
