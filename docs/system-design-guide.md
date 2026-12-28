> Inside the portal: the only home page is the root `index.html`; designs are listed in `catalog.json`.

# system-design: project rules (read by Antigravity, Claude Code, Cursor and any AGENTS.md-aware agent)

**Agent work split:** Antigravity first, then Codex; spend Claude tokens only when all of those are out. When Antigravity runs out of quota on one Google account, Claude switches Antigravity to the next subscribed account itself and carries on without waiting: sign Antigravity out, start its Google sign-in, complete it in the browser profile already signed in to that account, approve, and continue the work. Move to Codex only after every subscribed Antigravity account is out. Antigravity and Codex build; Claude orchestrates and reviews. Any Claude session starts on Sonnet and moves to Opus only when the task needs it.

## What this is

A static GitHub Pages site: **https://ylnhari.github.io/learn/#system-design**

- `index.html` is the home page: a searchable map of every design, grouped by category, filterable by tag. It renders `catalog.json`; you never edit `index.html` to add a design.
- Each design is **one interactive page** at `system-design/<slug>/index.html`, built from a real interview question Hari was asked, plus his own thoughts on how it went.
- `system-design/assets/ds.css` (design system) and `system-design/assets/kit.js` (shared components) are shared by every page. The look matches Hari's other visual pages (ml-scratchpad "LLM Inference, Visualized").

The reader is Hari preparing for Senior/Staff interviews, and later anyone he shares a page with. Every page must teach: someone who reads it should be able to run the same interview.

## Adding a design: the steps

1. **Get the inputs from Hari** (ask if missing; do not invent them): the question as the interviewer worded it, company and round (or "practice"), what he answered, what he thinks went well or badly, and anything the interviewer pushed on.
2. **Pick a slug**: lowercase, hyphens, short. Example `url-shortener`, `news-feed`, `rate-limiter`.
3. **Copy the template**: `system-design/_template/` to `system-design/<slug>/`. Never edit `_template` itself.
4. **Research before writing**: check any number, limit or product behaviour you are not sure of against an official source (vendor docs, the paper, the engineering blog). Keep the links for section 12.
5. **Replace every `REPLACE` marker and the URL-shortener example content** with this problem's content (anatomy below). Every section stays; none is left with example text.
6. **Add an entry to `catalog.json`** (schema below). Newest date wins the sort; no other ordering needed.
7. **Run the checks**: `python scripts/check.py --browser` (installs: `pip install playwright && playwright install chromium`). Fix every FAIL. Then open the page and look at it in light and dark mode yourself.
8. **Commit and push to `main`** only when Hari asks or has said to publish. GitHub Pages deploys in about a minute; confirm the page URL loads.

## catalog.json entry

```json
{
  "slug": "url-shortener",
  "title": "Design a URL Shortener",
  "question": "Interviewer's wording of the question",
  "company": "Company · round (or Practice)",
  "date": "YYYY-MM-DD",
  "category": "Storage & caching",
  "tags": ["caching", "key-value", "id-generation"],
  "components": ["Redis", "DynamoDB"],
  "difficulty": "easy | medium | hard",
  "desc": "One sentence: the problem and the idea the design turns on.",
  "status": "draft | done"
}
```

Categories (reuse one before inventing a new one): `Storage & caching`, `Feeds & social`, `Messaging & realtime`, `Search & discovery`, `Payments & transactions`, `Infrastructure & platform`, `Media & streaming`, `ML & AI systems`, `Location & maps`. Tags are lowercase and hyphenated; reuse existing tags.

## Page anatomy (all 12 sections, these ids, this order)

Additional teaching-pattern slots wrap the 12-section skeleton:

| Slot | Where | Component / rule |
|---|---|---|
| Glance | Right under the hero headline / dek | `SD.glance`: small static final-architecture strip or diagram with a one-line caption. |
| Try it first | Immediately before section `01` | `SD.tryfirst`: sketch prompt, local-only textarea, collapsed checklist. |
| Build-up | Section `06` (optional interactive) and earlier/later sections or extensions (frozen snapshot) | `SD.buildup` and `SD.buildup.at`: one diagram growing stage by stage, highlighting newly added parts. |
| Ladder | Section `07` (`deep-dive`) | `SD.ladder` (+ `SD.ladder.bars`): Bad / Good / Great cards with what sinks each and a live view. |
| Real story | Where it best grounds the design (typically `07`, `08`, `09`, or an extension) | `SD.story`: linked production post, 3–4 measured numbers (or `badge: 'illustrative'`), one-line lesson. |
| Levels | Section `11` (`interview`) | `SD.levels`: Mid (80/20), Senior (60/40), Staff (40/60) breadth-vs-depth split bars. |
| Extensions | After section `12` (ids like `X1`, `X2`, or deep-dive sub-pages) | Clearly marked with `<span class="sd-ext">Extension</span>`; sub-pages open with `<nav class="sd-back">` back to the parent overview. |

| # | id | Must contain |
|---|---|---|
| 01 | `problem` | The question verbatim; clarifying questions with the answer or assumption for each; what is out of scope. |
| 02 | `requirements` | Functional, non-functional (latency target, availability, consistency, durability), and the scale numbers from 03. |
| 03 | `estimates` | An `SD.estimator` with sliders for every input (DAU, ratios, sizes, peak factor, retention) and outputs for QPS, peak QPS, storage, bandwidth, cache size, servers. Add `decision:(value,inputs)=>({text,flag})` so each estimate shows the decision it drives live. Every number used later comes from here. |
| 04 | `api` | The few endpoints or RPCs that matter, with request, response and status codes. |
| 05 | `data` | Entities, keys and indexes, chosen by access pattern; which store and why; partition or shard key. |
| 06 | `architecture` | An `SD.arch` diagram with at least two flows (the main read and the main write), each hop explained in its note; optionally an interactive `SD.buildup` showing how components layer in. |
| 07 | `deep-dive` | The hardest component, in depth, with an `SD.ladder` (Bad / Good / Great, each with what sinks it and a live pane; mark the chosen option `pick`) and/or a simulation, a second `SD.arch`, or an `SD.story`. |
| 08 | `scaling` | What breaks first at 10× and 100×, and the fix for each. Hot keys, fan-out, sharding, replication, caching layers; optionally an `SD.story` where a real post grounds scaling. |
| 09 | `failures` | What happens when each dependency or a whole region fails; what the user sees; how it recovers; optionally an `SD.story` where a real outage postmortem grounds failures. |
| 10 | `tradeoffs` | The decisions made, the alternatives, and why. Use `.tcard` cards; mark the chosen one with class `pick`. |
| 11 | `interview` | Hari's own notes in a `.thought` box, in his voice; a minute-by-minute plan for 45 minutes; `SD.levels` expectations by level (Mid 80/20, Senior 60/40, Staff 40/60); likely follow-ups as `.qa` details with crisp answers. |
| 12 | `sources` | Links for every third-party number or claim; a glossary (`.gl-list`) for every term a newcomer would not know. |

## How every page must look and read (Hari's standing rules)

- **Visuals first.** Everything said should be shown: diagrams, step-throughs, calculators, option cards. Text explains the figure, it does not replace it.
- **Define every term at first use**, in plain words, and add it to the glossary with `SD.setGlossary([["term","glossary-id"]])` so figure notes auto-link it.
- **Short text.** Bullets in `<ul class="cap">`, one idea each. Deep explanations go to the glossary or a `.qa` detail, linked, not inline.
- **Figures fill their space**: no tiny diagrams in big boxes, never shrink a figure to fit text.
- **Shared fluid layout:** `system-design/assets/ds.css` inherits the portal tokens from `assets/site.css` (`--site-max-w`, `--site-gutter`, `--site-rail-gap`, `--site-measure`, `--site-fig-max-h`). Keep prose at `--site-measure` while diagrams, tables, and interactive panels fill the container width; do not add per-page container `max-width` caps.
- **No clipped or overlapping text** in any figure, in light or dark mode, at any slider value or flow step. `scripts/check.py --browser` checks this; also look yourself.
- **Numbers are computed, not typed**: estimates come from the estimator; anything else is either sourced (link in section 12) or labelled illustrative.
- Cross-reference sections as "section 07" in text; the kit turns it into a link.
- Use colours only through the CSS variables (`var(--accent)`, `var(--g0)`…`var(--g3)`, `var(--ok)`, `var(--bad)`, `var(--muted)`), so dark mode works.

## Using the kit (`system-design/assets/kit.js`)

The template (`system-design/_template/index.html`) shows each component working. All new components are backwards compatible, use CSS variables only, work in light/dark mode and at 375px, support keyboard navigation, and respect `prefers-reduced-motion`.

- **`SD.glance(sel, spec)`** — compact static final-architecture strip (or positioned `<svg>` if every node provides numeric `x` and `y`). In positioned mode, node size defaults to `w: 120, h: 44`, `viewBox` defaults to `[Math.max(480, maxX), Math.max(100, maxY)]` where `maxX = max(x + w + 16)` and `maxY = max(y + h + 16)`, and arrows require `SD.finish()` to define `#sdArr`. `caption` supports glossary and section auto-links (`glink()`). Strip mode matches arrows strictly by `prev.id → next.id` (unmatched pairs render a plain unmarked `→`) and wraps each arrow with the following node (`.sd-glance-step`) so arrows never sit orphaned at the end of a wrapped line at narrow widths (`375px`).
  ```js
  SD.glance('#glance', {
    nodes: [{ id, label, sub?, kind, x?, y?, w?, h? }], // same kinds as SD.arch
    edges: [{ from, to, label?, dashed? }],             // optional
    viewBox: [w, h],                                    // optional, positioned mode only
    caption: 'One-line caption'                         // optional; supports glink()
  });
  ```
- **`SD.buildup(sel, spec)` & `SD.buildup.at(sel, spec, stageIdOrIndex)`** — one diagram that grows stage by stage. Earlier parts render normally; parts added at the current stage highlight with `--accent`; later parts render as faint dashed ghosts (or are hidden when `ghost: false`). Edge ids default to `${from}>${to}` (override with `edge.id`); unlisted edges activate at the later of their two endpoint stages. Edge labels are placed automatically: beside vertical edges (choosing whichever side fits and clamping inside the viewBox), lifted above horizontal arrowheads (with extra slope lift on gently angled edges), and offset perpendicular to diagonal edges, with a subtle surface halo so labels do not cut arrow shafts or sit over arrowheads. Legend swatches distinguish `Added this stage`, `Earlier stage`, `Later stage`, `client`, and `service` in both light and dark mode (unknown kinds fall back to the `service` swatch); pass `legend: { edge: 'gateway' }` to override any kind's legend label for that diagram only. Defaults: `viewBox: [760, 360]`, node size `w: 130, h: 48`, `initial: 0`. Both `initial`, `setStage(stageIdOrIndex)`, and `SD.buildup.at(..., stageIdOrIndex)` accept a stage `id` string (unknown ids fall back to index `0`) or a `0`-based numeric index (clamped to `[0, stages.length - 1]`). Both `SD.buildup` and `SD.buildup.at` return `{ setStage, getStage }`, or `null` when `stages` is empty or the host element is missing. Interactive mounts announce stage and note updates via `aria-live="polite"`.
  ```js
  const spec = {
    viewBox: [760, H],                                  // default [760, 360]
    label: 'Optional aria label',
    initial: 0,                                         // optional stage id or 0-based index
    legend: { edge: 'gateway' },                        // optional per-diagram kind label overrides
    nodes: [{ id, label, sub?, x, y, w?, h?, kind }],   // default w: 130, h: 48
    edges: [{ id?, from, to, label?, dashed? }],
    stages: [{ id, label, note?, adds: [nodeOrEdgeId, ...] }],
    ghost: true // default true; false hides future parts
  };
  const bu = SD.buildup('#buildup-box', spec);          // interactive: stage buttons + Prev/Next; returns { setStage, getStage } or null
  SD.buildup.at('#buildup-snap', spec, 'stageId');      // frozen mount locked to one stage id or index (no controls)
  ```
- **`SD.ladder(sel, spec)` & `SD.ladder.bars(paneEl, cfg)`** — ranked `bad` / `good` / `great` cards (encoded with text label, icon, and border — never colour alone) plus a live comparison pane. Arrow keys move between cards. Mark the chosen option with `pick: true` or `spec.pick: 'great'`. When `opt.live` is omitted, the pane falls back to rendering `opt.approach`. Standalone `SD.ladder.bars(paneEl, cfg)` accepts a selector string or DOM `Element`, **appends** rather than clearing, defaults `max` to `Math.max(1, ...values)`, and clamps bar width to a minimum of `2%`. Pass optional `fmt` (a function `(value, seriesItem) => string` or a named `SD.fmt` key such as `'bytes'`, `'bytes_s'`, `'qps'`, `'ms'`, `'num'`) on `cfg` or an individual `series` entry to format values without post-render DOM rewriting; `unit` is appended when non-empty.
  ```js
  SD.ladder('#ladder', {
    title: 'Optional heading',
    pick: 'great', // optional: 'bad' | 'good' | 'great' (alternative to option.pick)
    options: [{
      tier: 'bad' | 'good' | 'great',
      name: 'Option name',
      approach: 'Short approach summary',
      sinks: 'The challenge that sinks it (or remaining limit for great)',
      sinksLabel: 'Optional label override',
      pick: true, // optional
      live: (paneEl, api) => api.bars({ // api = { tier, option, bars(cfg) }
        label: 'Optional caption',
        max: 20,       // optional; values above max clamp to 100% with an "over" flag
        unit: ' ms',   // optional suffix (can be omitted when fmt includes units)
        fmt: v => v.toFixed(1), // optional callback or SD.fmt key ('num'|'bytes'|'bytes_s'|'qps'|'ms')
        series: [{ name, value, note?, tone?: 'ok' | 'bad' | 'warn' | 'accent' | 'muted', fmt?, unit? }]
      })
    }]
  });
  ```
- **`SD.story(sel, spec)`** — real-story panel with linked source, 3–4 stat cards, one-line lesson, and badge (`'measured'` default → `"Measured, from the post"`, or `'illustrative'` → `"Illustrative"`). `http(s)` source links automatically receive `target="_blank" rel="noopener noreferrer"`; `n.l` and `lesson` pass through `glink()`.
  ```js
  SD.story('#story', {
    title: 'Headline',
    source: { label: 'Post title', href: 'https://...' }, // optional
    date: '18 Nov 2025',                                  // optional
    numbers: [{ v: '…', l: '…' }],                        // optional; l supports glink()
    lesson: 'One-line takeaway tied to this design.',     // optional; supports glink()
    badge: 'measured'                                     // optional; default 'measured', or 'illustrative'
  });
  ```
- **`SD.tryfirst(sel, spec)`** — calm pre-design prompt (`"Try it first: sketch your answer, then scroll"`) with a local-only scratchpad textarea (no storage, no network) and a collapsed Reveal checklist.
  ```js
  SD.tryfirst('#tryfirst', {
    prompt: 'Short question to sketch before reading.',
    checklist: ['First point a strong answer covers', 'Second point']
  });
  ```
- **`SD.levels(sel, spec)`** — interview expectations by level with breadth-vs-depth split bars and one short line each. `breadth`/`depth` are normalized to 100% if they do not sum to 100 (`0/0` safe); inline segment `%` labels are hidden when a segment is `< 18%` wide.
  ```js
  SD.levels('#levels', {
    rows: [
      { level: 'Mid', breadth: 80, depth: 20, show: '…' },
      { level: 'Senior', breadth: 60, depth: 40, show: '…' },
      { level: 'Staff', breadth: 40, depth: 60, show: '…' }
    ]
  });
  ```
- **Extension tag & sub-page breadcrumb (CSS classes in `system-design/assets/ds.css`)** — use `<span class="sd-ext">Extension</span>` beside the section number for sections beyond the 12-section skeleton, and a slim breadcrumb at the top of deep-dive sub-pages:
  ```html
  <nav class="sd-back" aria-label="Breadcrumb">
    <a href="../">← Back to overview</a>
    <span aria-hidden="true">/</span>
    <span>Deep dive topic</span>
  </nav>
  ```
- **`SD.estimator('#box', spec)`** — live back-of-envelope calculator. Note: `sel` and `spec.svg` accept **only** CSS selector strings (unlike the six new components above, which accept either a selector string or a DOM `Element`). Defaults: `input.step` is `1`, `input.fmt` and `output.fmt` default to `SD.fmt.num`, and `output.formula` defaults to `''`. Supported `fmt` keys on outputs are `'num'`, `'bytes'`, `'bytes_s'` (bandwidth rate, e.g. `142 MB/s`), `'qps'`, and `'ms'`. Outputs accept an optional `decision: (value, inputs) => ({ text, flag })` rendered beside each output (`decision.text` supports `glink()` wrapped in `.sd-dec-text` so inline glossary/section links flow naturally without flex column splitting; `decision.flag` is independent of `warn` and adds a `!` badge with a visually hidden `"Warning: "` prefix). When no output defines `decision`, layout is unchanged.
  ```js
  SD.estimator('#box', {
    svg: '#svg',
    inputs: [{ id, label, min, max, step, value, fmt }],
    outputs: [{
      label, f: v => …, fmt: 'num' | 'qps' | 'bytes' | 'bytes_s' | 'ms',
      formula: '…', warn: (x, v) => bool,
      decision: (x, v) => ({ text: 'Short decision', flag: bool }) // optional
    }]
  });
  ```
- **`SD.fmt` reference** — `num` scales by `1e3`/`1e6`/`1e9`/`1e12` (`K`/`M`/`B`/`T`, integer at `>=10` scaled or whole numbers `<1e3`, 1 decimal otherwise); `bytes` uses **SI 1000-based** units (`B`, `KB`, `MB`, `GB`, `TB`, `PB`, `EB`; integer at `>=10`, 1 decimal below — not 1024-based); `bytes_s` appends `'/s'` to `bytes`; `qps` appends `'/s'` to `num`; `ms` shows `s` with 1 decimal at `>=1000 ms`, integer `ms` at `>=10`, and 1 decimal `ms` below `10`.
- **`SD.arch('#svg', spec)`** — architecture diagram with step-through flows: `{viewBox:[760,H], controls:'#ctl', note:'#note', legend?:{edge:'gateway'}, nodes:[{id,label,sub,x,y,w,h,kind}], edges:[{from,to,label,dashed}], flows:[{name, steps:[{from,to,label?,note}]}]}`. `sel`, `controls`, and `note` accept **only** CSS selector strings. Defaults: `viewBox: [760, 420]`, node size `w: 130, h: 48`. Returns `{ render, setFlow }`. Kinds: `client`, `edge`, `service`, `worker`, `cache`, `store`, `queue`, `external` (unknown kinds use the `service` swatch). Optional `legend` overrides individual kind labels in the bottom legend without altering `SD.KINDS`; if the legend items exceed one row, `SD.arch` wraps them onto extra rows and expands the SVG `viewBox` height to fit. Keep nodes inside the viewBox with at least 20 px between boxes; leave the bottom 30 px for the first legend row.
- Low-level helpers for custom figures: `S`, `T` (text), `R` (rect), `L` (line), `P` (path), `C` (circle), `clear`, `seg` (segmented buttons), `stats` (number cards), `mulberry32` (seeded random, so simulations are repeatable).
- **`SD.finish()` auto-split rule:** at `≥1280px`, every `<section>` inside `<main>` that has a **direct child `.fig`** (`:scope > .fig`) is automatically converted into a two-column `.split` layout (sticky text column on the left, figure column on the right). If a section needs to remain **full width** (for wide calculators, multi-panel labs, or stacked figures), wrap its content in a non-`.fig` element (e.g., a `<div>` or a page-local `.panel-card` — `.panel-card` is not defined in `system-design/assets/ds.css`).
- **The page script must end with `SD.finish();`**.

## Do not

- Do not add frameworks, build steps, npm packages or external scripts. Plain HTML, CSS and JS; only Google Fonts and `assets/` are loaded.
- Do not edit `system-design/assets/ds.css` or `system-design/assets/kit.js` for one page's needs; put page-only CSS in a `<style>` in that page. Change the shared files only when every page benefits, and re-run the checks for all pages.
- Do not invent interview details or Hari's opinions. If his notes are missing, leave the `.thought` box asking for them and set `"status": "draft"`.
- Do not commit secrets, API keys or anything from `.env`.
