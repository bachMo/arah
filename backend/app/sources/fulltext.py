"""Texte complet d'une annonce.

Beaucoup de flux RSS ne donnent qu'un extrait qui se termine par « [...] ».
Pour les nouvelles offres, on lit alors la page de l'annonce et on garde le
corps de l'article, en conservant les paragraphes et les listes.
"""

from __future__ import annotations

import logging
import re

import httpx
from bs4 import BeautifulSoup, Tag

from app.core.text import clean_text
from app.sources.base import USER_AGENT

log = logging.getLogger(__name__)

_TRUNCATED = re.compile(r"(\[\s*(?:\.{3}|…|&hellip;)\s*\]|\.{3}|…)\s*$")

_CONTAINERS = (
    ".entry-content",
    ".td-post-content",
    ".post-content",
    ".article-content",
    ".single-content",
    "article",
    "main",
)

_NOISE = (
    "script, style, noscript, iframe, form, nav, aside, footer, header, figure, button, svg, "
    ".sharedaddy, .jp-relatedposts, .yarpp-related, .wp-block-buttons, .post-tags, .tags, "
    "[class*='share'], [class*='related'], [class*='newsletter'], [class*='subscribe'], "
    "[class*='advert'], [class*='ads-'], [id*='ads-']"
)

_BLOCKS = ("p", "li", "h2", "h3", "h4", "h5", "blockquote", "pre")

MIN_LENGTH = 200


def looks_truncated(text: str, *, min_length: int = 600) -> bool:
    text = (text or "").strip()
    return bool(_TRUNCATED.search(text)) or len(text) < min_length


def _best_container(soup: BeautifulSoup) -> Tag | None:
    best: Tag | None = None
    best_len = 0
    for selector in _CONTAINERS:
        for node in soup.select(selector):
            length = sum(len(p.get_text(" ", strip=True)) for p in node.find_all("p"))
            if length > best_len:
                best, best_len = node, length
        if best_len >= MIN_LENGTH:
            break
    return best


def extract_article_text(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    container = _best_container(soup)
    if container is None:
        return ""
    for node in container.select(_NOISE):
        node.decompose()

    lines: list[str] = []
    for node in container.find_all(_BLOCKS):
        if node.find_parent(_BLOCKS) is not None:
            continue
        text = clean_text(node.get_text(" ", strip=True))
        if not text:
            continue
        if node.name == "li":
            lines.append(f"• {text}")
        elif node.name in ("h2", "h3", "h4", "h5"):
            if lines and lines[-1] != "":
                lines.append("")
            lines.extend([f"## {text}", ""])
        else:
            if lines and lines[-1] != "":
                lines.append("")
            lines.append(text)
            lines.append("")
    body = "\n".join(lines)
    body = re.sub(r"\n{3,}", "\n\n", body).strip()
    return body if len(body) >= MIN_LENGTH else ""


async def fetch_article_text(client: httpx.AsyncClient, url: str) -> str:
    if not url.startswith(("http://", "https://")):
        return ""
    try:
        response = await client.get(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html,*/*"})
        response.raise_for_status()
    except httpx.HTTPError as exc:
        log.info("Texte complet indisponible pour %s : %s", url, exc)
        return ""
    if "html" not in response.headers.get("content-type", "html"):
        return ""
    return extract_article_text(response.text)
