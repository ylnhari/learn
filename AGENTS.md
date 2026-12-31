# Agents Guide

**Agent work split:** Antigravity first, then Codex; Claude tokens only when both are out. When Antigravity runs out on one Google account, Claude switches it to the next subscribed account itself (sign out, start Google sign-in, complete it in the browser profile already signed in to that account, approve) and carries on. Move to Codex only after every subscribed account is out. Antigravity and Codex build; Claude orchestrates and reviews. Claude sessions start on Sonnet and move to Opus only when needed.

Static GitHub Pages portal **Learn** (`https://ylnhari.github.io/learn/`): interactive ML explainers, 3D walkthroughs, system design, tools and blog posts on one design system. Sibling sites (link only): AI Signal `https://ylnhari.github.io/ai-signal/`, Portfolio `https://ylnhari.github.io/`.

## Folder Map

- `index.html`: the only home page (`#explainers`, `#notebooks`, `#3d`, `#system-design`, `#tools`, `#blog`, `#concepts`, `#interview`, `#sites`).
- `catalog.json`: data catalog rendered by `index.html` and used by search (incl. the external `sites` array, which has no section home page). `search-index.json`: deep section and glossary index for the search box.
- `assets/site.css`, `assets/site.js`: shared tokens, sticky top bar, footer, light/dark toggle. `assets/style.css`: blog typography and layout.
- `explainers/` (incl. `classical-ml/`, 13 lessons), `notebooks/` (nine exports; old explainer URLs redirect here; `explainers/vllm-memory/visual/` stays in Explainers), `3d/` (Three.js), `system-design/` (`image-recommendation/`, shared `assets/`, `_template/`), `tools/` (`vllm-model-chooser/`), `blog/` (`blog/<slug>/`, `_templates/`).
- `concepts/`: one page per family of metrics and algorithms, generated. `assets/concept-links.js` (loaded by `site.js`) links the first mention of each term per section on every page except `interview/`.
- `interview/`: built course generated from the sibling `interview-prep` repo. Never hand-edit.
- `scripts/check_links.py`: stdlib checker for relative links, `#anchors`, `catalog.json` coverage, and `check_frontier_plot.py` checks on the frontier plot page when it exists.
- `scripts/check_frontier_plot.py`: stdlib checker for `blog/2026-07-13-open-source-vs-paid-frontier-llms/interactive.html` review invariants (also run by `scripts/check_links.py` when that page exists).
- `scripts/check_reel_sites.py`: checks the `sites` array in `catalog.json`, home-page/header/sidebar/search wiring and rendered search behaviour, and checks each external HTTPS URL with timeout and one retry (fails on 404/410, warns on network errors).

Section `index.html` files (`explainers/`, `notebooks/`, `3d/`, `system-design/`, `blog/`, `tools/`) are redirect stubs; do not create section home pages.

## How to Add a Page

1. Create the folder (`notebooks/<slug>/`, `explainers/<slug>/`, `system-design/<slug>/` or `blog/YYYY-MM-DD-<slug>/`) with `index.html`.
2. In `<head>` include `assets/site.css` and `assets/site.js` by relative path (blog posts also `assets/style.css`).
3. Add one entry to the matching `catalog.json` array (`notebooks` for notebook exports, `explainers` for visual guides). Notebooks is a format, never a sidebar topic. Keep existing `topics[]` and `subtopics[]`; update `search-index.json` for deep indexing.
4. Run `python scripts/check_links.py`; exit code must be `0`.

## Concepts: metrics and algorithms

- Edit terms in `scripts/concepts_data.py` (name, match patterns, meaning, use, trap) and give each term a visual in `concepts/scenes-*.js`, then run `python scripts/build_concepts.py`. Never hand-edit the generated `concepts/<family>/index.html`, `assets/concept-terms.js`, or the concept entries in `catalog.json` and `search-index.json`.
- A page that introduces a new metric or algorithm adds it there. Put `data-no-concept` on an element that must not be linked. Never type links into dated blog text; the linker adds them when the page renders.
- Run `python scripts/check_concepts.py` (exit `0`): a known term without a link, a missing target, a stale generated file or a broken concept-page layout (uneven cards or cells, stretched plots, overlapping labels, invisible bars, two identical figures) fails.
- Each term gets its own visual, not a copy of a neighbour's. A new or narrowed alias gets a match and a no-match case in `ALIAS_CASES` (`scripts/test_check_concepts.py`). Run `python scripts/test_check_concepts.py` after changing the checker or the linker.

## Design & Engineering Rules

- **Relative paths only** (hosted under `/learn/`): never root-absolute `/...`. Keep `#fragments` and `?query` on redirects and cross-links; directory links end in `/`.
- **Sticky bar (`--site-bar-h`):** `site.js` injects a 44px bar. Full-viewport (`100vh`/`100svh`/`100dvh`), 3D stages and fixed/sticky headers or rails subtract `var(--site-bar-h, 0px)`.
- **Shared fluid layout & full-width desktop space (`assets/site.css`):** every page uses the same outer frame (`--site-max-w: 2400px`, `--site-gutter: clamp(14px, 2.5vw, 40px)`, `--site-rail-w: 208px`, `--site-rail-gap: clamp(24px, 2.5vw, 40px)` — or `.site-container`) and capped figure height (`--site-fig-max-h: max(72vh, 560px)`).
  - **No narrow content / blank gaps:** no page or section may leave a large blank area beside narrow content at wide desktop widths (`1440`, `1920`, `2560`). Text runs the full width of its content area with no `65–75ch` caps; never split a passage into CSS columns. Diagrams, SVG/canvas, charts, tables, card grids, code blocks, and interactive stages span the full container width; do not add per-page fixed container `max-width` caps.
  - **Home page atlas (`index.html`):** at desktop widths the Knowledge Map takes ~80% of the content width and the four "Start here" cards stack vertically in the right column. The map's nodes and labels fit the panel in both 3D and 2D (filling most of the panel with nothing clipped) and refit on window resize, orientation change, and panel width change (`ResizeObserver`). Phones keep a single column.
  - **Section descriptions:** section descriptions (for example, Inference & Serving) stay on one line while the header row has room; wrap only when they truly do not fit.
  - **Collapsible left rails/sidebars:** every page with a left side rail or sidebar renders it as a floating rounded card (border, soft shadow, sticky below the top bar, internal scroll when tall) with no top-bar toggle button. `assets/site.js` injects and `assets/site.css` styles a small keyboard-accessible collapse button (`aria-expanded`, `aria-controls`) at the `Topics` heading row on the home page (top of the panel on other pages). When collapsed, the whole panel hides and one fixed icon-only floating button (~36px, inserted right after the top bar so it precedes main content in DOM order, with `aria-label` and `title` set to `Open topics` on the home page, `Open filters` on the model chooser, and `Open menu` elsewhere) sits at the content container's left edge — level with the `Topics` heading row on the home page, and just below the sticky top bar (and below the course page's sticky header) on other pages — staying hidden while the rail's layout frame is still below that position (such as under a full-height 3D stage). Collapsed outer frames (headers, content, lower sections, and footers together) keep a narrow left gutter (no more than ~60px) so the button never covers text, controls, figures, canvas, or SVG while headers and content stay aligned and widen into the freed space. Focus moves to the floating button on collapse (when visible) and back to the panel collapse button on reopen. The preference is stored in `localStorage` (wrapped in `try/catch`) and shared across pages; `learn:rail` and `resize` events fire on toggle, reduced motion is respected, print hides the floating button, and phone/narrow layouts keep their existing drawers unchanged.
- **Theme:** share the tokens (`Bricolage Grotesque`, `IBM Plex Sans`, `JetBrains Mono`, light/dark palettes). Support `[data-theme="dark"]` and `:root:not([data-theme="light"])`, or listen for the `learn:theme` event for canvas/WebGL redraws. No per-page theme toggles.
- **Visual, minimal, mobile-ready:** visuals over text, concise copy, no repo/file names in UI chrome, no horizontal overflow at `375px`.
- **Blog posts are dated snapshots:** never alter existing words, numbers or charts. Sole exception (owner-approved 2026-12-18): additive `<aside class="technical-note">` errata callouts.

## Roles and writing guides

- Antigravity builds; Claude reviews.
- Blog: `docs/blog-workflow.md`, `docs/blog-standards.md`. Notebooks: `docs/notebooks.md`. System design: `docs/system-design-guide.md`. vLLM Model Chooser: `tools/vllm-model-chooser/AGENTS.md` (run `npm test` there after data or logic changes).
- Model Bench pages were removed 2026-12-16 until they cover current models; restore from git history then.

## Updating the Interview Course

Source lives in the sibling `interview-prep` repo (`packs/course/`, `core/`, `engine/`); never hand-write into `interview/`. Rebuild from `interview-prep` (or `interview-prep-move`):

```sh
python engine/public_build.py --output-dir ../learn/interview --public-sync-config config/public-sync.json
node engine/check.js ../learn/interview/course.html
```

Then run `python scripts/check_links.py` from `learn/` (exit `0`).

## Turn review findings into checks

- CI runs all checks on every push and PR; run `python scripts/run_checks.py` locally.
- When a review finds a mistake that code can verify, add a rule or test case in `scripts/check_pages.py` or `scripts/check_links.py` in the same change.
- Run `python scripts/check_links.py` and `python scripts/check_pages.py` before pushing (and `python scripts/test_check_pages.py` after changing `scripts/check_pages.py`).
- Never add to `scripts/check_pages_baseline.json` to silence a new failure without the owner's OK.
- The videos `explainers/kv-cache/motion.html` and `explainers/ml-motion/film.html`: after changing one, run `python scripts/check_kv_motion.py` or `python scripts/check_ml_film.py` (a few minutes; `--quick` for a fast look). The film is built to `explainers/ml-motion/SCRIPT.md`: change both together.
- List review findings that cannot be checked automatically in the report.

## Pre-push hook

Enable the repo pre-push checks (`check_links.py`, `check_posts.py --browser`, `check_concepts.py`, and `check_pages.py` on changed HTML) with:

```sh
git config core.hooksPath .githooks
```

## Living artifacts

**Re-check weekly; refresh on drift.** Only these claim to describe the present:

| Artifact | What goes stale | Upstream source |
|---|---|---|
| `blog/2026-07-13-open-source-vs-paid-frontier-llms/interactive.html` | `MODELS` array and the lede and takeaway naming the leader. Follow the file-header schema; never mix index versions. | Artificial Analysis model pages |
| `tools/vllm-model-chooser/data.js` | Models and GPU facts | vLLM recipes and model configs (`node scripts/sync-data.mjs`) |
| `blog/2026-12-28-bengaluru-goa-ev-road-trip/planner-data.js` | Mutable data: chargers (`checkedDate` + `checkedSource`, status, kW, food), drive times, `peakWindow`, and typical price ranges. Fixed reference data (`places`, `food`, `drinks`) lives at the bottom of the same file. Data-only edit; update ISO `lastChecked` (`YYYY-MM-DD`). The article beside it links to the planner for changing data (owner-approved edit 2026-12-29). | Charger network listings and apps, Google Maps |
| `catalog.json` (`sites` array) | External learning site URLs, titles and one-line descriptions shown under `#sites` | Each linked site URL (`python scripts/check_reel_sites.py`) |
| Version-dependent pages under `explainers/` (quarterly) | vLLM, library and quantization behaviour described as current | Official docs of the tool named on the page |
