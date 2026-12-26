# Serban Cristian Tudosie - Academic Portfolio

Minimalist static portfolio website for [crissherban.github.io](https://crissherban.github.io), built with plain HTML, CSS, and vanilla JavaScript (no build step required).

## Structure

- `index.html` - Main page (bio with portrait, latest 5 publications with expand arrow for older papers and expandable details/BibTeX, vertical timelines for experience, research visits, and education, and awards)
- `style.css` - Responsive light and dark theme styling
- `script.js` - Theme toggle persistence (`localStorage` + `prefers-color-scheme`), expandable publication/experience details, older-publications toggle, and BibTeX copy interactions
- `data/publications.json` - Structured source of truth for publications (including manually curated links, equal-contribution flags, and summaries)
- `scripts/sync_scholar.py` - Zero-dependency Python script that fetches new publications from Google Scholar (with OpenAlex ORCID fallback and CrossRef metadata enrichment) and re-renders the Publications block in `index.html`
- `.github/workflows/sync-scholar.yml` - Monthly GitHub Action (`cron: "0 6 1 * *"`, plus manual `workflow_dispatch`) that runs the sync script and commits any newly added publications
- `assets/avatar.jpg` - Profile portrait
- `favicon.svg` - Vector monogram icon
- `.agents/skills/` - Installed Taste skills (`design-taste-frontend`, `taste-copywriting`)

## Local Preview & Publication Sync

Preview locally:

```bash
python3 -m http.server 8000
```

Re-render `index.html` after manually editing `data/publications.json`:

```bash
python3 scripts/sync_scholar.py --render-only
```

Run a live Google Scholar sync locally:

```bash
python3 scripts/sync_scholar.py
```
