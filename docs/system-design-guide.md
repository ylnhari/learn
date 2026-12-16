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

| # | id | Must contain |
|---|---|---|
| 01 | `problem` | The question verbatim; clarifying questions with the answer or assumption for each; what is out of scope. |
| 02 | `requirements` | Functional, non-functional (latency target, availability, consistency, durability), and the scale numbers from 03. |
| 03 | `estimates` | An `SD.estimator` with sliders for every input (DAU, ratios, sizes, peak factor, retention) and outputs for QPS, peak QPS, storage, bandwidth, cache size, servers. Every number used later comes from here. |
| 04 | `api` | The few endpoints or RPCs that matter, with request, response and status codes. |
| 05 | `data` | Entities, keys and indexes, chosen by access pattern; which store and why; partition or shard key. |
| 06 | `architecture` | An `SD.arch` diagram with at least two flows (the main read and the main write), each hop explained in its note. |
| 07 | `deep-dive` | The hardest component, in depth, with a figure (a simulation, a second `SD.arch`, or option cards with the chosen one marked `pick`). |
| 08 | `scaling` | What breaks first at 10× and 100×, and the fix for each. Hot keys, fan-out, sharding, replication, caching layers. |
| 09 | `failures` | What happens when each dependency or a whole region fails; what the user sees; how it recovers. |
| 10 | `tradeoffs` | The decisions made, the alternatives, and why. Use `.tcard` cards; mark the chosen one with class `pick`. |
| 11 | `interview` | Hari's own notes in a `.thought` box, in his voice; a minute-by-minute plan for 45 minutes; likely follow-ups as `.qa` details with crisp answers. |
| 12 | `sources` | Links for every third-party number or claim; a glossary (`.gl-list`) for every term a newcomer would not know. |

## How every page must look and read (Hari's standing rules)

- **Visuals first.** Everything said should be shown: diagrams, step-throughs, calculators, option cards. Text explains the figure, it does not replace it.
- **Define every term at first use**, in plain words, and add it to the glossary with `SD.setGlossary([["term","glossary-id"]])` so figure notes auto-link it.
- **Short text.** Bullets in `<ul class="cap">`, one idea each. Deep explanations go to the glossary or a `.qa` detail, linked, not inline.
- **Figures fill their space**: no tiny diagrams in big boxes, never shrink a figure to fit text.
- **No clipped or overlapping text** in any figure, in light or dark mode, at any slider value or flow step. `scripts/check.py --browser` checks this; also look yourself.
- **Numbers are computed, not typed**: estimates come from the estimator; anything else is either sourced (link in section 12) or labelled illustrative.
- Cross-reference sections as "section 07" in text; the kit turns it into a link.
- Use colours only through the CSS variables (`var(--accent)`, `var(--g0)`…`var(--g3)`, `var(--ok)`, `var(--bad)`, `var(--muted)`), so dark mode works.

## Using the kit (`system-design/assets/kit.js`)

The template (`system-design/_template/index.html`) shows each component working. In short:

- `SD.estimator('#box', {svg:'#svg', inputs:[{id,label,min,max,step,value,fmt}], outputs:[{label, f:v=>…, fmt:'num'|'qps'|'bytes'|'ms', formula:'…', warn:(x,v)=>bool}]})`
- `SD.arch('#svg', {viewBox:[760,H], controls:'#ctl', note:'#note', nodes:[{id,label,sub,x,y,w,h,kind}], edges:[{from,to,label,dashed}], flows:[{name, steps:[{from,to,note}]}]})`. Kinds: `client`, `edge`, `service`, `worker`, `cache`, `store`, `queue`, `external`. Keep nodes inside the viewBox with at least 20 px between boxes; leave the bottom 30 px for the legend.
- Low-level helpers for custom figures: `S`, `T` (text), `R` (rect), `L` (line), `P` (path), `C` (circle), `clear`, `seg` (segmented buttons), `stats` (number cards), `mulberry32` (seeded random, so simulations are repeatable).
- Each section with a `<div class="fig">` is laid out as text beside figure automatically.
- **The page script must end with `SD.finish();`**.

## Do not

- Do not add frameworks, build steps, npm packages or external scripts. Plain HTML, CSS and JS; only Google Fonts and `assets/` are loaded.
- Do not edit `system-design/assets/ds.css` or `system-design/assets/kit.js` for one page's needs; put page-only CSS in a `<style>` in that page. Change the shared files only when every page benefits, and re-run the checks for all pages.
- Do not invent interview details or Hari's opinions. If his notes are missing, leave the `.thought` box asking for them and set `"status": "draft"`.
- Do not commit secrets, API keys or anything from `.env`.
