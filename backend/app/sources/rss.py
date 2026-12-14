"""Source générique : n'importe quel flux RSS ou Atom (appels d'offres, concours, bourses, programmes, emplois).

Options de configuration (toutes facultatives) :

- ``urls`` : plusieurs flux lus comme une seule source (par exemple un flux par pays) ;
- ``kind`` : type d'offre imposé (sinon l'Analyste le devine) ;
- ``language`` : ``fr``, ``en`` ou ``auto`` pour reconnaître la langue de chaque annonce ;
- ``country`` : pays imposé ; ``region: "west_africa"`` ne garde que les annonces qui citent un pays
  d'Afrique de l'Ouest (``keep_unlocated`` garde aussi celles qui ne citent aucun pays) ;
- ``field_contains`` : ``{"champ": ["mot", ...]}`` garde une annonce si l'un de ses champs contient un des mots ;
- ``exclude_terms`` : écarte les annonces dont le titre ou le texte contient un de ces termes ;
- ``remote``, ``contract_type``, ``location``, ``issuer`` : valeurs appliquées à toutes les annonces.
"""

from __future__ import annotations

import calendar
import logging
from datetime import UTC, datetime
from typing import Any, ClassVar

import feedparser
import httpx

from app.core.text import contains_term, fingerprint, guess_language, html_to_text, normalize, strip_html
from app.sources.base import USER_AGENT, RawOpportunity, register
from app.taxonomy import REGIONAL_CODES, WEST_AFRICA, detect_countries

log = logging.getLogger(__name__)


def _to_datetime(struct: Any) -> datetime | None:
    if not struct:
        return None
    try:
        return datetime.fromtimestamp(calendar.timegm(struct), tz=UTC)
    except (TypeError, ValueError, OverflowError):
        return None


def _matches_fields(entry: Any, rules: dict[str, list[str]]) -> bool:
    for field, words in rules.items():
        value = normalize(strip_html(str(entry.get(field) or "")))
        if not value or not any(normalize(w) in value for w in words):
            return False
    return True


def _excluded(text: str, terms: list[str]) -> bool:
    norm = normalize(text)
    return any(contains_term(norm, normalize(term)) for term in terms)


class RssAdapter:
    kind: ClassVar[str] = "rss"
    label: ClassVar[str] = "Flux RSS / Atom"

    async def _read(self, client: httpx.AsyncClient, url: str) -> Any:
        response = await client.get(
            url, headers={"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/xml, */*"}
        )
        response.raise_for_status()
        return feedparser.parse(response.content)

    async def fetch(
        self, client: httpx.AsyncClient, url: str, config: dict[str, Any]
    ) -> list[RawOpportunity]:
        urls = [u for u in (config.get("urls") or [url]) if u]
        feeds: list[Any] = []
        errors: list[str] = []
        for feed_url in urls:
            try:
                feeds.append(await self._read(client, feed_url))
            except httpx.HTTPError as exc:
                # Un flux d'une source à plusieurs flux peut tomber sans priver la source des autres.
                errors.append(f"{feed_url} : {exc.__class__.__name__}")
                log.info("Flux indisponible %s : %s", feed_url, exc)
        if not feeds:
            raise RuntimeError("Aucun flux lisible. " + " ; ".join(errors)[:400])

        limit = int(config.get("limit", 60))
        language = str(config.get("language", "fr"))
        region = config.get("region")
        keep_unlocated = bool(config.get("keep_unlocated", False))
        field_rules: dict[str, list[str]] = config.get("field_contains") or {}
        exclude: list[str] = config.get("exclude_terms") or []
        seen: set[str] = set()
        items: list[RawOpportunity] = []
        for feed in feeds:
            for entry in feed.entries[:limit]:
                title = strip_html(entry.get("title", ""))
                if not title:
                    continue
                link = entry.get("link", "")
                external_id = str(entry.get("id") or link or fingerprint(title))[:190]
                if external_id in seen:
                    continue
                seen.add(external_id)
                content = ""
                if entry.get("content"):
                    content = "\n\n".join(html_to_text(c.get("value", "")) for c in entry.content)
                description = content or html_to_text(entry.get("summary", ""))
                if field_rules and not _matches_fields(entry, field_rules):
                    continue
                if exclude and _excluded(f"{title} {description[:1500]}", exclude):
                    continue
                country = config.get("country")
                if region == "west_africa":
                    cited = [
                        c for c in detect_countries(f"{title} {description[:800]}") if c not in REGIONAL_CODES
                    ]
                    local = [c for c in cited if c in WEST_AFRICA]
                    if local:
                        country = local[0]
                    elif cited or not keep_unlocated:
                        continue
                items.append(
                    RawOpportunity(
                        external_id=external_id,
                        title=title[:590],
                        url=link,
                        issuer=config.get("issuer") or strip_html(feed.feed.get("title", ""))[:290],
                        description=description,
                        country=country,
                        published_at=_to_datetime(
                            entry.get("published_parsed") or entry.get("updated_parsed")
                        ),
                        kind=config.get("kind"),
                        language=guess_language(f"{title}. {description}")
                        if language == "auto"
                        else language,
                        contract_type=config.get("contract_type"),
                        location=str(config.get("location") or ""),
                        remote=bool(config.get("remote", False)),
                    )
                )
        return items


register(RssAdapter())
