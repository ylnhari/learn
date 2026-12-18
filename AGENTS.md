# Agents Guide

**Agent work split:** Antigravity first, then Codex; spend Claude tokens only when all of those are out. When Antigravity runs out of quota on one Google account, Claude switches Antigravity to the next subscribed account itself and carries on without waiting: sign Antigravity out, start its Google sign-in, complete it in the browser profile already signed in to that account, approve, and continue the work. Move to Codex only after every subscribed Antigravity account is out. Antigravity and Codex build; Claude orchestrates and reviews. Any Claude session starts on Sonnet and moves to Opus only when the task needs it.

This repository is the static GitHub Pages portal **Learn** (`https://ylnhari.github.io/learn/`), consolidating interactive ML explainers, 3D model walkthroughs, system design notes, tools, and engineering blog posts on one shared design system.

- Separate sibling sites remain external and are only linked:
  - AI Signal: `https://ylnhari.github.io/ai-signal/`
  - Portfolio: `https://ylnhari.github.io/`

## Folder Map

- `index.html` — The only home page (`#explainers`, `#notebooks`, `#3d`, `#system-design`, `#tools`, `#blog`, `#interview`).
- `catalog.json` — Single data catalog rendered by `index.html` and used by search.
- `search-index.json` — Deep section and glossary index queried by the home search box.
- `assets/site.css`, `assets/site.js` — Shared design tokens, sticky top bar, reading-page footer, and unified light/dark theme toggle.
- `assets/style.css` — Typography and article layout for blog posts (aligned to shared tokens).
- `explainers/` — Visual explainers and the `classical-ml/` 13-lesson series.
- `notebooks/` — Nine notebook exports, listed in the catalog `notebooks` array. Old explainer URLs redirect here; `explainers/vllm-memory/visual/` stays in Explainers.
- `3d/` — Interactive Three.js 3D walkthroughs.
- `system-design/` — Interactive system design guides (`image-recommendation/`, shared `assets/`, `_template/`).
- `tools/` — Interactive tools (`vllm-model-chooser/`).
- `blog/` — Engineering articles (`blog/<slug>/`) and `_templates/`.
- `interview/` — Built public Interview Prep course (`index.html`, `course.html`, `robots.txt`, `sitemap.xml`) generated from the sibling `interview-prep` repository. Do not hand-edit files here.
- `scripts/check_links.py` — Stdlib-only checker for relative links, `#anchors`, and `catalog.json` coverage.

Section `index.html` files (`explainers/`, `notebooks/`, `3d/`, `system-design/`, `blog/`, `tools/`) are redirect stubs only — do not create section home pages.

## How to Add a Page

1. Create a folder under the right section (for example `notebooks/<slug>/index.html`, `explainers/<slug>/index.html`, `system-design/<slug>/index.html`, or `blog/YYYY-MM-DD-<slug>/index.html`).
2. Include `assets/site.css` and `assets/site.js` in `<head>` using a relative path (for example `../../assets/site.css` and `../../assets/site.js`; also include `../../assets/style.css` for blog posts).
3. Add one matching entry to the appropriate format array in `catalog.json` (`notebooks` for notebook exports; `explainers` for visual guides). Notebooks is a format, never a sidebar topic. Preserve existing `topics[]` and `subtopics[]` assignments (and update `search-index.json` if deep section indexing is desired).
4. Run `python scripts/check_links.py` and confirm exit code `0`.

## Design & Engineering Rules

- **Relative paths only:** Hosted under `/learn/`, so never use root-absolute `/...` paths anywhere. Keep `#fragments` and `?query` parameters on redirects and cross-links, and use trailing `/` on directory links.
- **Sticky top bar (`--site-bar-h`):** `assets/site.js` injects the 44px sticky top bar on every page. Full-viewport (`100vh`/`100svh`/`100dvh`), 3D stages, and fixed/sticky headers or side rails must subtract `var(--site-bar-h, 0px)` so controls are never covered or clipped.
- **Unified light/dark theme:** Share tokens (`Bricolage Grotesque`, `IBM Plex Sans`, `JetBrains Mono`, light/dark palettes). Support `[data-theme="dark"]` and `:root:not([data-theme="light"])` (or listen for the `learn:theme` custom event for canvas/WebGL redraws). Do not add duplicate per-page theme toggle buttons.
- **Visual, minimal, mobile-ready:** Prefer visuals over walls of text, keep copy concise, never expose repository/file names in UI chrome, and avoid horizontal page overflow at `375px`.
- **Preserve blog content:** Never alter words, numbers, or charts inside existing blog posts.

## Roles

- **Antigravity builds** / **Claude reviews**.

## Writing guides

- Blog posts: `docs/blog-workflow.md` and `docs/blog-standards.md`.
- Notebooks: `docs/notebooks.md`.
- System design pages: `docs/system-design-guide.md`.
- vLLM Model Chooser: `tools/vllm-model-chooser/AGENTS.md` (run `npm test` there after data or logic changes).
- Model Bench pages were removed on 2026-12-16 until they cover current models; restore them from git history then.

## Updating the Interview Course

Course content and renderer source live in the sibling `interview-prep` repository (`packs/course/`, `core/`, `engine/`). Never hand-write course content into `interview/`. To rebuild `interview/` with the Learn top bar and public sync config, run from `interview-prep` (or `interview-prep-move`):

```sh
python engine/public_build.py --output-dir ../learn/interview --public-sync-config config/public-sync.json
node engine/check.js ../learn/interview/course.html
```

Then run `python scripts/check_links.py` from `learn/` and confirm exit code `0`.

## Living artifacts

**Re-check weekly; refresh on drift.**

Blog posts are dated snapshots and are never quietly rewritten. Only these claim to describe the present:

| Artifact | What goes stale | Upstream source |
|---|---|---|
| `blog/2026-07-13-open-source-vs-paid-frontier-llms/interactive.html` | The `MODELS` array and the lede and takeaway that name the leader. Follow the schema in the file header; never mix index versions. | Artificial Analysis model pages |
| `tools/vllm-model-chooser/data.js` | Models and GPU facts | vLLM recipes and model configs (`node scripts/sync-data.mjs`) |
| Version-dependent pages under `explainers/` (checked quarterly, not weekly) | vLLM, library and quantization behaviour described as current | Official documentation of the tool named on the page |
