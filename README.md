# Learn

Static learning portal at **`https://ylnhari.github.io/learn/`**, combining interactive ML explainers, 3D walkthroughs, system design notes, tools, and engineering posts under a single home page and shared light/dark design system.

## Structure

- `index.html` — Consolidated portal home page with live search (`?q=` support)
- `catalog.json` — Catalog driving all home page sections and filtering
- `search-index.json` — Section and glossary index for deep search results
- `assets/` — Shared top bar, theme manager, footer (`site.css`, `site.js`), and blog post styles (`style.css`)
- `explainers/` — Visual explainers, Jupyter notebook exports, and Classical ML lessons
- `3d/` — Interactive Three.js 3D walkthroughs
- `system-design/` — System design walkthroughs and templates
- `tools/` — vLLM Model Chooser
- `blog/` — Engineering articles and local media assets
- `interview/` — Public Interview Prep course, built from `interview-prep`
- `scripts/check_links.py` — Link, anchor, and catalog integrity check (Python stdlib only)

## Local Development & Verification

Serve locally with any static HTTP server from the repository root (note: all internal links are relative so the site works under `/learn/`):

```sh
python -m http.server 8000
```

Validate all relative links, `#anchor` targets, and `catalog.json` folder coverage:

```sh
python scripts/check_links.py
```

See [AGENTS.md](AGENTS.md) for contributor rules and how to add new pages.
