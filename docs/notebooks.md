# Notebook format

Notebook exports live at `notebooks/<slug>/index.html` and belong in the top-level `notebooks` array in `catalog.json`. Visual interactive guides belong in `explainers`. Both formats share the existing topics and subtopics; a format is not a topic.

Include `../../assets/site.css` and `../../assets/site.js`. Keep directory links relative and trailing-slashed. Index deep-search entries with a folder-only `path` and a separate anchor `id`, one entry per line. Add learning-path references when appropriate.

The nine former `explainers/<slug>/` notebook URLs remain redirect stubs. Their JavaScript redirects preserve queries and fragments; static refresh and visible links provide a no-JavaScript fallback. Preserve these aliases for dated blog links and external bookmarks. The interactive `explainers/vllm-memory/visual/` guide remains in place and links directly to its relocated notebook.

Run `python scripts/check_links.py`, then verify home navigation, topic filters, search, learning paths, and notebook rendering in both themes at desktop and mobile widths. The checker follows local redirect targets when checking old fragment links and excludes redirect stubs from catalog coverage.
