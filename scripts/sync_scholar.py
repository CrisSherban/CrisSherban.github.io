#!/usr/bin/env python3
"""
Sync publications from Google Scholar (with official OpenAlex ORCID fallback)
into data/publications.json and render the Publications section of index.html.

Uses only the Python 3 standard library so GitHub Actions needs no dependencies.
"""

from __future__ import annotations

import argparse
from datetime import date
import html
import json
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "data" / "publications.json"
INDEX_PATH = ROOT / "index.html"
SITEMAP_PATH = ROOT / "sitemap.xml"

START_MARKER = "<!-- PUBLICATIONS:START -->"
END_MARKER = "<!-- PUBLICATIONS:END -->"

VISIBLE_LIMIT = 5
MONTH_ABBR = [
    "", "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]
USER_AGENT = (
    "Mozilla/5.0 (compatible; CrisSherbanPortfolioSync/1.0; "
    "+https://crissherban.github.io)"
)


def format_pub_date(date_str: str, year_fallback: int) -> str:
    """Format 'YYYY-MM' as 'Dec 2026', falling back to 'YYYY' if month is unknown."""
    m = re.match(r"^(\d{4})-(\d{2})$", (date_str or "").strip())
    if m:
        yr, mo = m.group(1), int(m.group(2))
        if 1 <= mo <= 12:
            return f"{MONTH_ABBR[mo]} {yr}"
        return yr
    return str(year_fallback) if year_fallback else ""


def pub_date_key(pub: dict) -> str:
    """Sortable YYYY-MM string for exact chronological ordering."""
    d = (pub.get("date") or "").strip()
    if re.match(r"^\d{4}-\d{2}$", d):
        return d
    yr = int(pub.get("year") or 0)
    return f"{yr:04d}-00" if yr else "0000-00"


def normalize_title(title: str) -> str:
    text = unicodedata.normalize("NFKD", title)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", "", text.lower())


def is_self_author(name: str) -> bool:
    norm = normalize_title(name)
    return "tudosie" in norm


def slugify_id(first_author: str, year: int, title: str) -> str:
    surname = re.sub(r"[^a-z]+", "", first_author.split()[-1].lower()) or "pub"
    words = [w for w in re.findall(r"[a-z0-9]+", title.lower()) if len(w) > 2]
    keyword = words[0] if words else "paper"
    return f"{surname}{year}{keyword}"


def fetch_url(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept-Language": "en-US,en;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def parse_scholar_profile(html_text: str, user_id: str) -> list[dict]:
    """Parse publication rows from a Google Scholar profile page."""
    if 'class="gsc_a_tr"' not in html_text:
        return []

    rows = re.findall(r'<tr class="gsc_a_tr">(.*?)</tr>', html_text, re.S)
    entries: list[dict] = []
    for row in rows:
        link_m = re.search(
            r'<a[^>]*href="([^"]*)"[^>]*class="gsc_a_at"[^>]*>(.*?)</a>',
            row,
            re.S,
        )
        if not link_m:
            continue

        href = html.unescape(link_m.group(1))
        title = html.unescape(re.sub(r"<.*?>", "", link_m.group(2))).strip()
        cid_m = re.search(r"citation_for_view=([^&]+)", href)
        scholar_id = urllib.parse.unquote(cid_m.group(1)) if cid_m else ""

        grays = [
            re.sub(r"\s+", " ", html.unescape(re.sub(r"<.*?>", "", g))).strip()
            for g in re.findall(r'<div class="gs_gray">(.*?)</div>', row, re.S)
        ]
        authors_raw = grays[0] if len(grays) > 0 else ""
        venue_raw = grays[1] if len(grays) > 1 else ""

        year_m = re.search(r'<span class="gsc_a_h gsc_a_hc gs_ibl">(.*?)</span>', row, re.S)
        year_str = year_m.group(1).strip() if year_m else ""
        year = int(year_str) if year_str.isdigit() else 0

        cite_m = re.search(r'<a[^>]*class="gsc_a_ac[^"]*"[^>]*>(.*?)</a>', row, re.S)
        cite_str = re.sub(r"[^0-9]", "", cite_m.group(1)) if cite_m else ""
        citations = int(cite_str) if cite_str.isdigit() else 0

        entries.append(
            {
                "scholar_id": scholar_id,
                "scholar_url": f"https://scholar.google.com{href}" if href.startswith("/") else href,
                "title": title,
                "authors_raw": authors_raw,
                "venue_raw": venue_raw,
                "year": year,
                "citations": citations,
                "source": "scholar",
            }
        )
    return entries


def fetch_scholar(user_id: str) -> list[dict] | None:
    url = (
        f"https://scholar.google.com/citations"
        f"?user={urllib.parse.quote(user_id)}&hl=en&cstart=0&pagesize=100"
    )
    try:
        body = fetch_url(url)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        print(f"[warn] Could not fetch Google Scholar: {exc}", file=sys.stderr)
        return None

    entries = parse_scholar_profile(body, user_id)
    if not entries:
        print(
            "[warn] Google Scholar did not return publication rows "
            "(possibly rate-limited or verification-gated on this runner).",
            file=sys.stderr,
        )
        return None
    return entries


def fetch_openalex_by_orcid(orcid: str) -> list[dict]:
    """Official public OpenAlex API fallback keyed by ORCID."""
    url = (
        "https://api.openalex.org/works"
        f"?filter=author.orcid:{urllib.parse.quote(orcid)}"
        "&sort=publication_year:desc&per-page=50"
    )
    try:
        data = json.loads(fetch_url(url))
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        print(f"[warn] OpenAlex fallback unavailable: {exc}", file=sys.stderr)
        return []

    entries: list[dict] = []
    for work in data.get("results", []):
        title = (work.get("display_name") or "").strip()
        if not title:
            continue
        year = int(work.get("publication_year") or 0)
        authors = [
            a.get("author", {}).get("display_name", "").strip()
            for a in work.get("authorships", [])
            if a.get("author", {}).get("display_name")
        ]
        doi = (work.get("doi") or "").strip()
        primary_loc = work.get("primary_location") or {}
        source_name = ((primary_loc.get("source") or {}).get("display_name") or "").strip()
        landing = (primary_loc.get("landing_page_url") or "").strip()
        pub_date = (work.get("publication_date") or "").strip()
        date_ym = pub_date[:7] if re.match(r"^\d{4}-\d{2}", pub_date) else (f"{year:04d}-00" if year else "")
        entries.append(
            {
                "scholar_id": "",
                "scholar_url": doi or landing,
                "title": title,
                "authors_list": authors,
                "venue_raw": source_name,
                "year": year,
                "date": date_ym,
                "citations": int(work.get("cited_by_count") or 0),
                "doi": doi.replace("https://doi.org/", "") if doi else "",
                "source": "openalex",
            }
        )
    return entries


def enrich_via_crossref(title: str, year: int) -> dict | None:
    """Resolve exact DOI, full author list, and container title via CrossRef."""
    params = urllib.parse.urlencode({"query.title": title, "rows": 2})
    url = f"https://api.crossref.org/works?{params}"
    try:
        data = json.loads(fetch_url(url, timeout=15))
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        return None

    target_norm = normalize_title(title)
    for item in data.get("message", {}).get("items", []):
        cand_title = html.unescape(" ".join(item.get("title") or []))
        if normalize_title(cand_title) != target_norm:
            continue
        authors = []
        for a in item.get("author") or []:
            given = html.unescape((a.get("given") or "").strip())
            family = html.unescape((a.get("family") or "").strip())
            full = f"{given} {family}".strip()
            if full:
                authors.append(full)
        container = html.unescape(" ".join(item.get("container-title") or [])).strip()
        date_ym = ""
        for field in ("published", "published-online", "published-print", "issued"):
            parts = (item.get(field) or {}).get("date-parts") or []
            if parts and parts[0]:
                dp = parts[0]
                if len(dp) >= 2 and dp[0] and dp[1]:
                    date_ym = f"{int(dp[0]):04d}-{int(dp[1]):02d}"
                    break
                if len(dp) == 1 and dp[0] and not date_ym:
                    date_ym = f"{int(dp[0]):04d}-00"
        return {
            "doi": (item.get("DOI") or "").strip(),
            "authors": authors,
            "venue": container,
            "date": date_ym,
            "volume": (item.get("volume") or "").strip(),
            "issue": (item.get("issue") or "").strip(),
            "page": (item.get("page") or "").strip(),
        }
    return None


def enrich_via_openalex_title(title: str) -> dict | None:
    """Fallback title lookup on OpenAlex for exact YYYY-MM date, DOI, and authors."""
    params = urllib.parse.urlencode({"search": title, "per-page": 3})
    url = f"https://api.openalex.org/works?{params}"
    try:
        data = json.loads(fetch_url(url, timeout=15))
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        return None

    target_norm = normalize_title(title)
    for work in data.get("results", []):
        cand = (work.get("display_name") or "").strip()
        if normalize_title(cand) != target_norm:
            continue
        authors = [
            a.get("author", {}).get("display_name", "").strip()
            for a in work.get("authorships", [])
            if a.get("author", {}).get("display_name")
        ]
        doi = (work.get("doi") or "").replace("https://doi.org/", "").strip()
        pub_date = (work.get("publication_date") or "").strip()
        date_ym = pub_date[:7] if re.match(r"^\d{4}-\d{2}", pub_date) else ""
        source_name = (((work.get("primary_location") or {}).get("source") or {}).get("display_name") or "").strip()
        return {
            "doi": doi,
            "authors": authors,
            "venue": source_name,
            "date": date_ym,
        }
    return None


def build_new_publication(raw: dict, existing_ids: set[str]) -> dict:
    """Convert a newly discovered Scholar/OpenAlex record into our schema."""
    title = raw["title"]
    year = raw.get("year") or 0
    venue_raw = raw.get("venue_raw") or ""
    venue_clean = re.sub(r",?\s*\b\d{4}\b\s*$", "", venue_raw).strip()

    arxiv_m = re.search(r"arXiv:(\d{4}\.\d{4,5}(?:v\d+)?)", venue_raw, re.I)
    arxiv_id = arxiv_m.group(1) if arxiv_m else ""

    cr = None if arxiv_id else enrich_via_crossref(title, year)
    if not arxiv_id and (not cr or not cr.get("date") or cr["date"].endswith("-00")):
        oa = enrich_via_openalex_title(title)
        if oa:
            if not cr:
                cr = oa
            elif oa.get("date"):
                cr["date"] = oa["date"]

    if cr and cr.get("authors"):
        author_names = cr["authors"]
    elif raw.get("authors_list"):
        author_names = raw["authors_list"]
    else:
        author_names = [
            a.strip()
            for a in (raw.get("authors_raw") or "").split(",")
            if a.strip() and a.strip() != "..."
        ]

    authors_objs = []
    for name in author_names:
        obj: dict = {"name": name}
        if is_self_author(name):
            obj["self"] = True
        authors_objs.append(obj)

    doi = (cr.get("doi") if cr else "") or raw.get("doi", "")
    links: list[dict] = []
    primary_url = ""

    if arxiv_id:
        primary_url = f"https://arxiv.org/abs/{arxiv_id}"
        links.append({"label": "Preprint", "url": primary_url})
        venue_html = f"arXiv preprint (arXiv:{html.escape(arxiv_id)})"
    elif doi:
        primary_url = f"https://doi.org/{doi}"
        links.append({"label": "Paper", "url": primary_url})
        venue_name = (cr.get("venue") if cr else "") or venue_clean
        venue_html = f"<em>{html.escape(venue_name)}</em>" if venue_name else ""
    else:
        primary_url = raw.get("scholar_url") or ""
        if primary_url:
            links.append({"label": "Scholar", "url": primary_url})
        venue_html = html.escape(venue_clean)

    first_author = author_names[0] if author_names else "tudosie"
    base_id = slugify_id(first_author, year or 2026, title)
    pub_id = base_id
    suffix = 2
    while pub_id in existing_ids:
        pub_id = f"{base_id}{suffix}"
        suffix += 1
    existing_ids.add(pub_id)

    bib_authors = " and ".join(author_names)
    bib_lines = [
        f"@article{{{pub_id},",
        f"  title={{{title}}},",
        f"  author={{{bib_authors}}},",
    ]
    if arxiv_id:
        bib_lines.append(f"  journal={{arXiv preprint arXiv:{arxiv_id}}},")
    elif cr and cr.get("venue"):
        bib_lines.append(f"  journal={{{cr['venue']}}},")
    elif venue_clean:
        bib_lines.append(f"  journal={{{venue_clean}}},")
    if year:
        bib_lines.append(f"  year={{{year}}},")
    if doi:
        bib_lines.append(f"  doi={{{doi}}},")
    bib_lines[-1] = bib_lines[-1].rstrip(",")
    bib_lines.append("}")

    # Resolve exact YYYY-MM date from arXiv ID, CrossRef, or OpenAlex
    date_ym = raw.get("date") or ""
    if arxiv_id and re.match(r"^(\d{2})(\d{2})\.", arxiv_id):
        yy, mm = int(arxiv_id[:2]), int(arxiv_id[2:4])
        if 1 <= mm <= 12:
            date_ym = f"{2000 + yy:04d}-{mm:02d}"
    if (not date_ym or date_ym.endswith("-00")) and cr and cr.get("date"):
        date_ym = cr["date"]
    if not year and re.match(r"^\d{4}-", date_ym):
        year = int(date_ym[:4])
    if not date_ym and year:
        date_ym = f"{year:04d}-00"

    return {
        "id": pub_id,
        "scholar_id": raw.get("scholar_id", ""),
        "title": title,
        "year": year,
        "date": date_ym,
        "citations": int(raw.get("citations") or 0),
        "authors": authors_objs,
        "venue_html": venue_html,
        "distinction": "",
        "primary_url": primary_url,
        "links": links,
        "summary": "",
        "bibtex": "\n".join(bib_lines),
    }


def sort_by_citations(publications: list[dict]) -> list[dict]:
    """Default Google Scholar ordering: citations desc, then exact date (YYYY-MM) desc."""
    return sorted(
        publications,
        key=lambda p: (int(p.get("citations") or 0), pub_date_key(p)),
        reverse=True,
    )


def merge_publications(existing: list[dict], incoming: list[dict]) -> tuple[list[dict], int, int]:
    """
    Strictly additive merge:
    - Never removes existing entries (even if remote returns fewer results).
    - Never lowers citation counts or overwrites curated fields/dates.
    - Returns (merged_list, added_count, updated_count).
    """
    working = json.loads(json.dumps(existing))
    by_scholar_id = {p["scholar_id"]: p for p in working if p.get("scholar_id")}
    by_title = {normalize_title(p["title"]): p for p in working}
    existing_ids = {p["id"] for p in working}

    added: list[dict] = []
    updated_count = 0

    for raw in incoming:
        sid = raw.get("scholar_id", "")
        tnorm = normalize_title(raw["title"])
        incoming_cites = int(raw.get("citations") or 0)

        match = by_scholar_id.get(sid) if sid else None
        if match is None:
            match = by_title.get(tnorm)

        if match is not None:
            item_changed = False
            if sid and not match.get("scholar_id"):
                match["scholar_id"] = sid
                item_changed = True
            # Backfill YYYY-MM if previously only year-level (YYYY-00)
            cur_date = (match.get("date") or "").strip()
            inc_date = (raw.get("date") or "").strip()
            if (not cur_date or cur_date.endswith("-00")) and re.match(r"^\d{4}-(0[1-9]|1[0-2])$", inc_date):
                match["date"] = inc_date
                if not match.get("year"):
                    match["year"] = int(inc_date[:4])
                item_changed = True
            # Monotonic citation updates (never downgrade on partial/noisy fetches)
            cur_cites = int(match.get("citations") or 0)
            if incoming_cites > cur_cites:
                match["citations"] = incoming_cites
                item_changed = True
            if item_changed:
                updated_count += 1
            continue

        new_pub = build_new_publication(raw, existing_ids)
        added.append(new_pub)
        by_title[tnorm] = new_pub
        if sid:
            by_scholar_id[sid] = new_pub

    if not added and updated_count == 0:
        return existing, 0, 0

    merged = sort_by_citations(working + added)
    assert len(merged) >= len(existing), "Refusing to drop existing publications"
    return merged, len(added), updated_count


def render_authors(authors: list[dict]) -> str:
    parts = []
    for author in authors:
        name = html.escape(author["name"])
        star = "*" if author.get("equal") else ""
        if author.get("self"):
            parts.append(f"<strong>{name}{star}</strong>")
        else:
            parts.append(f"{name}{star}")
    return ", ".join(parts)


def render_publication_item(pub: dict, index: int, is_older: bool) -> str:
    pid = html.escape(pub["id"])
    year_num = int(pub.get("year") or 0)
    date_key = pub_date_key(pub)
    date_label = html.escape(format_pub_date(pub.get("date") or "", year_num))
    cites_num = int(pub.get("citations") or 0)
    title = html.escape(pub["title"])
    primary_url = pub.get("primary_url") or ""

    if primary_url:
        title_html = (
            f'<a href="{html.escape(primary_url)}" target="_blank" rel="noopener">\n'
            f"                  {title}\n"
            f"                </a>"
        )
    else:
        title_html = title

    authors_html = render_authors(pub.get("authors") or [])
    venue_html = pub.get("venue_html") or ""
    distinction = pub.get("distinction") or ""
    venue_parts = [venue_html] if venue_html else []
    if distinction:
        venue_parts.append(f'<span class="pub__distinction">{html.escape(distinction)}</span>')
    if cites_num > 0:
        cite_word = "citation" if cites_num == 1 else "citations"
        venue_parts.append(f'<span class="pub__cites">{cites_num} {cite_word}</span>')
    venue_full = " · ".join(venue_parts)

    summary = (pub.get("summary") or "").strip()
    bibtex = (pub.get("bibtex") or "").strip()

    action_parts = []
    for link in pub.get("links") or []:
        action_parts.append(
            f'<a href="{html.escape(link["url"])}" target="_blank" rel="noopener">'
            f'{html.escape(link["label"])}</a>'
        )
    if summary:
        action_parts.append(
            f'<button type="button" class="link-btn" '
            f'data-details-toggle="details-{pid}" data-group="publications" '
            f'aria-expanded="false" aria-controls="details-{pid}">Details</button>'
        )
    if bibtex:
        action_parts.append(
            f'<button type="button" class="link-btn" '
            f'data-bib-toggle="bib-{pid}" aria-expanded="false" '
            f'aria-controls="bib-{pid}">BibTeX</button>'
        )

    links_block = "\n                  ".join(action_parts)

    details_block = ""
    if summary:
        details_block = (
            f'\n              <div class="pub__details" id="details-{pid}" hidden>\n'
            f"                <p>\n"
            f"                  {html.escape(summary)}\n"
            f"                </p>\n"
            f"              </div>"
        )

    bib_block = ""
    if bibtex:
        bib_block = (
            f'\n              <div class="bib-drawer" id="bib-{pid}" hidden>\n'
            f'                <div class="bib-drawer__bar">\n'
            f'                  <span class="bib-drawer__label">BibTeX</span>\n'
            f'                  <button type="button" class="bib-copy" '
            f'data-copy-target="bib-{pid}-code">Copy</button>\n'
            f"                </div>\n"
            f'                <pre><code id="bib-{pid}-code">{html.escape(bibtex)}</code></pre>\n'
            f"              </div>"
        )

    data_attrs = (
        f'data-date="{html.escape(date_key)}" '
        f'data-year="{year_num}" data-citations="{cites_num}" data-order="{index}"'
    )
    li_attrs = f'class="pub pub--older" {data_attrs} hidden' if is_older else f'class="pub" {data_attrs}'

    return (
        f"          <li {li_attrs}>\n"
        f'            <div class="pub__year">{date_label}</div>\n'
        f'            <div class="pub__body">\n'
        f'              <h3 class="pub__title">\n'
        f"                {title_html}\n"
        f"              </h3>\n"
        f'              <p class="pub__authors">\n'
        f"                {authors_html}\n"
        f"              </p>\n"
        f'              <div class="pub__meta-row">\n'
        f'                <span class="pub__venue">{venue_full}</span>\n'
        f'                <div class="pub__links">\n'
        f"                  {links_block}\n"
        f"                </div>\n"
        f"              </div>"
        f"{details_block}"
        f"{bib_block}\n"
        f"            </div>\n"
        f"          </li>"
    )


def render_publications_html(publications: list[dict], visible_limit: int = VISIBLE_LIMIT) -> str:
    ordered = sort_by_citations(publications)
    items = [
        render_publication_item(pub, index=idx, is_older=(idx >= visible_limit))
        for idx, pub in enumerate(ordered)
    ]
    ol_html = '        <ol class="pub-list" id="pub-list">\n' + "\n\n".join(items) + "\n        </ol>"

    older_count = max(0, len(ordered) - visible_limit)
    if older_count == 0:
        return ol_html

    noun = "publication" if older_count == 1 else "publications"
    more_html = (
        '\n\n        <div class="pub-more">\n'
        '          <button type="button" class="pub-more__btn" id="pub-show-older" '
        f'aria-expanded="false" data-older-count="{older_count}" data-visible-limit="{visible_limit}">\n'
        f'            <span class="pub-more__label">Show {older_count} more {noun}</span>\n'
        '            <svg class="pub-more__chevron" width="15" height="15" viewBox="0 0 24 24" '
        'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" '
        'stroke-linejoin="round" aria-hidden="true">\n'
        '              <polyline points="6 9 12 15 18 9"></polyline>\n'
        "            </svg>\n"
        "          </button>\n"
        "        </div>"
    )
    return ol_html + more_html


def update_index_html(publications: list[dict]) -> bool:
    current = INDEX_PATH.read_text(encoding="utf-8")
    if START_MARKER not in current or END_MARKER not in current:
        raise RuntimeError(
            f"Missing {START_MARKER} / {END_MARKER} markers in {INDEX_PATH}"
        )

    rendered = render_publications_html(publications)
    pattern = re.compile(
        re.escape(START_MARKER) + r".*?" + re.escape(END_MARKER),
        re.S,
    )
    replacement = f"{START_MARKER}\n{rendered}\n        {END_MARKER}"
    updated = pattern.sub(lambda _: replacement, current, count=1)

    if updated != current:
        INDEX_PATH.write_text(updated, encoding="utf-8")
        return True
    return False


def update_sitemap_lastmod() -> bool:
    if not SITEMAP_PATH.exists():
        return False
    current = SITEMAP_PATH.read_text(encoding="utf-8")
    today = date.today().isoformat()
    updated = re.sub(
        r"<lastmod>[^<]+</lastmod>",
        f"<lastmod>{today}</lastmod>",
        current,
        count=1,
    )
    if updated != current:
        SITEMAP_PATH.write_text(updated, encoding="utf-8")
        return True
    return False


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync Google Scholar publications.")
    parser.add_argument("--user", default="nbf3W1UAAAAJ", help="Google Scholar user ID")
    parser.add_argument(
        "--orcid",
        default="0000-0001-6514-6658",
        help="ORCID used for official OpenAlex fallback if Scholar is unavailable",
    )
    parser.add_argument(
        "--render-only",
        action="store_true",
        help="Re-render index.html from data/publications.json without network calls",
    )
    args = parser.parse_args()

    publications = json.loads(DATA_PATH.read_text(encoding="utf-8"))

    if args.render_only:
        html_changed = update_index_html(publications)
        print(
            f"[info] Rendered {len(publications)} publications "
            f"(first {min(VISIBLE_LIMIT, len(publications))} visible; "
            f"index.html {'updated' if html_changed else 'unchanged'})."
        )
        return 0

    incoming = fetch_scholar(args.user)
    if incoming is None and args.orcid:
        print("[info] Falling back to OpenAlex ORCID lookup...", file=sys.stderr)
        incoming = fetch_openalex_by_orcid(args.orcid)

    if not incoming:
        print("[info] No remote entries fetched; leaving data/publications.json and index.html untouched.")
        return 0

    merged, added_count, updated_count = merge_publications(publications, incoming)
    if added_count == 0 and updated_count == 0:
        print(
            f"[info] Checked {len(incoming)} remote entries; nothing new to add or update. "
            "Leaving files untouched."
        )
        return 0

    DATA_PATH.write_text(
        json.dumps(merged, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    html_changed = update_index_html(merged)
    if html_changed:
        update_sitemap_lastmod()
    print(
        f"[info] Synced {len(incoming)} remote entries: added {added_count}, "
        f"updated {updated_count}; total {len(merged)} "
        f"(index.html {'updated' if html_changed else 'unchanged'})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
