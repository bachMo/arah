"""Ce que la constellation permet de faire, au-delà de la carte.

- angles morts : les offres qui ressemblent à ton travail mais que ton profil écarte, et pourquoi ;
- galaxies suivies : être prévenu des nouvelles offres qui ressemblent à un groupe d'offres ;
- profil par l'exemple : construire un premier profil à partir des galaxies choisies ;
- mémoire des appels : repérer les émetteurs qui publient régulièrement le même type d'appel ;
- partenaires : trouver des structures complémentaires pour répondre à plusieurs.

Tout repose sur la même représentation du texte (TF-IDF) que la carte : deux offres proches
sur la carte sont deux offres dont les textes se ressemblent.
"""

from __future__ import annotations

import itertools
import re
import statistics
import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import numpy as np

from app.agent.constellation import _tfidf
from app.agent.matching import OpportunityData, ProfileData, score_match
from app.core.db import utcnow
from app.core.text import contains_term, normalize, tokens
from app.taxonomy import (
    CANDIDATE_DEFAULT_KINDS,
    OPPORTUNITY_KINDS,
    REGIONAL_CODES,
    WEST_AFRICA,
    country_label,
    sector_label,
)

_WORD = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+")


def opportunity_text(opp: Any) -> str:
    return f"{opp.title} {opp.title} {opp.summary or ''} {' '.join(opp.keywords or [])}"


def fit(texts: list[str]) -> tuple[np.ndarray, list[str]]:
    """Vecteurs normalisés (une ligne par texte) et vocabulaire."""
    return _tfidf([tokens(t, min_len=4) for t in texts])


def surface_forms(texts: list[str]) -> dict[str, str]:
    """« sante » → « santé » : la forme écrite la plus fréquente de chaque terme normalisé."""
    seen: dict[str, Counter[str]] = defaultdict(Counter)
    for text in texts:
        for word in _WORD.findall(text or ""):
            key = normalize(word)
            if len(key) >= 4:
                seen[key][word.lower()] += 1
    return {key: counts.most_common(1)[0][0] for key, counts in seen.items()}


def top_terms(rows: np.ndarray, vocab: list[str], n: int, *, skip: set[str] | None = None) -> list[str]:
    if rows.size == 0 or not vocab:
        return []
    weights = rows.mean(0) if rows.ndim == 2 else rows
    skip = skip or set()
    out: list[str] = []
    for index in np.argsort(-weights):
        if weights[index] <= 0:
            break
        term = vocab[int(index)]
        if term not in skip:
            out.append(term)
        if len(out) >= n:
            break
    return out


def _unit(vector: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(vector))
    return vector / norm if norm else vector


def profile_text(profile: Any) -> str:
    parts = [
        profile.description or "",
        profile.job_title or "",
        " ".join(profile.skills or []),
        " ".join(profile.keywords_include or []),
        " ".join(sector_label(s) for s in profile.sectors or []),
        profile.past_references or "",
    ]
    return " ".join(p for p in parts if p)


# ---------------------------------------------------------------------------
# 1. Angles morts
# ---------------------------------------------------------------------------


@dataclass
class BlindSpot:
    kind: str  # sector | country | opportunity_kind | exclude | keyword
    value: str
    label: str
    items: list[tuple[float, Any]] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        best = sorted(self.items, key=lambda pair: -pair[0])
        return {
            "kind": self.kind,
            "value": self.value,
            "label": self.label,
            "count": len(self.items),
            "samples": [
                {
                    "id": str(o.id),
                    "title": o.title,
                    "issuer": o.issuer,
                    "deadline": o.deadline_at.isoformat() if o.deadline_at else None,
                }
                for _, o in best[:3]
            ],
        }


def _blocker(pdata: ProfileData, opp: Any, terms: list[str], known: set[str]) -> tuple[str, str] | None:
    body = normalize(f"{opp.title} {opp.summary} {opp.description} {' '.join(opp.keywords or [])}")
    for term in pdata.keywords_exclude:
        if contains_term(body, term):
            return "exclude", term
    kind = opp.kind.value if hasattr(opp.kind, "value") else str(opp.kind)
    wanted = pdata.wanted_kinds
    if (kind == "job" and "job" not in wanted and not pdata.is_candidate) or (
        pdata.is_candidate and kind not in wanted
    ):
        return "opportunity_kind", kind
    countries = set(pdata.countries)
    if opp.country and countries and opp.country not in countries:
        regional = opp.country in REGIONAL_CODES and (countries & WEST_AFRICA or countries & REGIONAL_CODES)
        if not regional:
            return "country", opp.country
    sector = (opp.sectors or [None])[0]
    if sector and sector not in pdata.sectors:
        return "sector", sector
    for term in terms:
        if term not in known:
            return "keyword", term
    return None


def blind_spots(
    profile: Any,
    candidates: list[Any],
    scores: dict[uuid.UUID, int],
    liked: list[Any],
    *,
    limit: int = 6,
) -> list[dict[str, Any]]:
    """Regroupe les offres proches de ton travail que ton profil ne retient pas, par cause."""
    if len(candidates) < 3:
        return []
    pdata = ProfileData.from_model(profile)
    reference = " ".join([profile_text(profile)] + [opportunity_text(o) for o in liked[:30]])
    texts = [opportunity_text(o) for o in candidates]
    matrix, vocab = fit([*texts, reference])
    ref = matrix[-1]
    if not ref.any():
        return []
    sims = matrix[:-1] @ ref
    positive = sims[sims > 0]
    if positive.size == 0:
        return []
    cut = max(0.06, float(np.quantile(positive, 0.6)))
    forms = surface_forms(texts)
    known = {normalize(t) for t in [*pdata.keywords_include, *pdata.skills]}
    known |= {w for t in known for w in t.split()}

    groups: dict[tuple[str, str], BlindSpot] = {}
    for i, opp in enumerate(candidates):
        if sims[i] < cut or scores.get(opp.id, 0) >= 50:
            continue
        terms = top_terms(matrix[i], vocab, 3)
        cause = _blocker(pdata, opp, terms, known)
        if cause is None:
            continue
        kind, value = cause
        if kind == "sector":
            label = sector_label(value)
        elif kind == "country":
            label = country_label(value)
        elif kind == "opportunity_kind":
            label = OPPORTUNITY_KINDS.get(value, value)
        elif kind == "keyword":
            label = forms.get(value, value)
        else:
            label = value
        spot = groups.setdefault((kind, value), BlindSpot(kind, value, label))
        spot.items.append((float(sims[i]), opp))

    # Une cause qui ne touche qu'une offre n'est pas une tendance, sauf un mot exclu par erreur.
    ranked = [g for g in groups.values() if len(g.items) >= 2 or g.kind == "exclude"]
    order = {"exclude": 0, "sector": 1, "opportunity_kind": 2, "country": 3, "keyword": 4}
    ranked.sort(key=lambda g: (-len(g.items), order[g.kind]))
    return [g.as_dict() for g in ranked[:limit]]


def apply_blind_spot(profile: Any, kind: str, value: str) -> str | None:
    """Modifie le profil pour lever la cause. Renvoie un message d'erreur, ou None si c'est fait."""
    if kind == "sector":
        sectors = list(profile.sectors or [])
        if value in sectors:
            return None
        if len(sectors) >= 8:
            return "Tu suis déjà 8 secteurs : retire-en un dans ton profil avant d'en ajouter."
        profile.sectors = [*sectors, value]
    elif kind == "country":
        countries = list(profile.countries or [])
        if value not in countries:
            profile.countries = [*countries, value][:30]
    elif kind == "opportunity_kind":
        kinds = list(profile.opportunity_kinds or [])
        if not kinds:
            # Liste vide = valeur par défaut : on la rend explicite avant d'ajouter le type.
            candidate = profile.profile_kind == "candidate"
            kinds = (
                list(CANDIDATE_DEFAULT_KINDS) if candidate else [k for k in OPPORTUNITY_KINDS if k != "job"]
            )
        if value not in kinds:
            profile.opportunity_kinds = [*kinds, value]
    elif kind == "exclude":
        profile.keywords_exclude = [
            t for t in profile.keywords_exclude or [] if normalize(t) != normalize(value)
        ]
    elif kind == "keyword":
        words = list(profile.keywords_include or [])
        if len(words) >= 30:
            return "Tu as déjà 30 mots-clés : retire-en un dans ton profil avant d'en ajouter."
        if normalize(value) not in {normalize(w) for w in words}:
            profile.keywords_include = [*words, value]
    else:
        return "Action inconnue."
    return None


# ---------------------------------------------------------------------------
# 2. Galaxies suivies
# ---------------------------------------------------------------------------


def watch_hits(examples: list[Any], newcomers: list[Any]) -> list[tuple[Any, float]]:
    """Nouvelles offres assez proches des offres d'exemple pour appartenir à la même galaxie.

    Le seuil s'adapte au groupe : une offre est retenue si elle est au moins aussi proche du
    centre que le quart le plus éloigné des exemples. Un groupe serré exige donc plus de ressemblance.
    """
    if not examples or not newcomers:
        return []
    texts = [opportunity_text(o) for o in examples + newcomers]
    matrix, _ = fit(texts)
    ex = matrix[: len(examples)]
    centre = _unit(ex.mean(0))
    if not centre.any():
        return []
    ex_sims = ex @ centre
    threshold = max(0.18, float(np.quantile(ex_sims, 0.25)) * 0.9)
    sims = matrix[len(examples) :] @ centre
    return [(opp, float(s)) for opp, s in zip(newcomers, sims, strict=True) if s >= threshold]


# ---------------------------------------------------------------------------
# 3. Profil construit à partir des galaxies choisies
# ---------------------------------------------------------------------------


def profile_from_examples(chosen: list[Any], corpus: list[Any], profile_kind: str) -> dict[str, Any]:
    chosen_ids = {o.id for o in chosen}
    others = [o for o in corpus if o.id not in chosen_ids][:600]
    texts = [opportunity_text(o) for o in chosen + others]
    matrix, vocab = fit(texts)
    forms = surface_forms(texts)
    # Les termes qui distinguent les offres choisies du reste, pas les mots communs à toutes.
    contrast = matrix[: len(chosen)].mean(0) - (matrix[len(chosen) :].mean(0) if others else 0)
    terms = [forms.get(t, t) for t in top_terms(np.asarray(contrast), vocab, 10)]

    sectors = [s for s, _ in Counter(s for o in chosen for s in (o.sectors or [])[:2]).most_common(4)]
    countries = [
        c
        for c, n in Counter(
            o.country for o in chosen if o.country and o.country not in REGIONAL_CODES
        ).most_common(3)
        if n >= 2 or len(chosen) < 6
    ]
    kinds_count = Counter(o.kind.value if hasattr(o.kind, "value") else str(o.kind) for o in chosen)
    kinds = [k for k, n in kinds_count.most_common() if n / len(chosen) >= 0.15]
    if profile_kind != "candidate" and kinds and "job" not in kinds:
        kinds = []  # une structure reçoit par défaut tous les types sauf l'emploi
    labels = ", ".join(sector_label(s).lower() for s in sectors[:3])
    description = (
        f"Je m'intéresse surtout à {labels}."
        if labels
        else "Je m'intéresse aux offres que j'ai choisies sur la carte."
    )
    if terms:
        description += f" Thèmes : {', '.join(terms[:6])}."
    return {
        "profile_kind": profile_kind,
        "org_type": "freelance",
        "sectors": sectors,
        "countries": countries,
        "keywords_include": terms[:8],
        "skills": [],
        "opportunity_kinds": kinds,
        "description": description,
        "method": "carte",
    }


# ---------------------------------------------------------------------------
# 4. Mémoire des appels
# ---------------------------------------------------------------------------


def _issuer_key(issuer: str | None) -> str:
    key = normalize(issuer or "")
    key = re.sub(r"\((demo|démo)\)", "", key).strip()
    return "" if key in {"", "inconnu", "unknown", "n/a"} else key


def _when(opp: Any) -> datetime:
    return opp.published_at or opp.created_at


def recurring_calls(history: list[Any], *, now: datetime | None = None) -> list[dict[str, Any]]:
    """Séries d'appels du même émetteur qui se ressemblent, avec la date probable du prochain."""
    now = now or utcnow()
    by_issuer: dict[str, list[Any]] = defaultdict(list)
    for opp in history:
        key = _issuer_key(opp.issuer)
        if key:
            by_issuer[key].append(opp)

    series_out: list[dict[str, Any]] = []
    for items in by_issuer.values():
        if len(items) < 2:
            continue
        items.sort(key=_when)
        groups: list[tuple[set[str], list[Any]]] = []
        for opp in items:
            words = set(tokens(opp.title, min_len=4))
            for bag, members in groups:
                if words and len(words & bag) / max(1, len(words | bag)) >= 0.35:
                    members.append(opp)
                    bag |= words
                    break
            else:
                groups.append((set(words), [opp]))
        for _, members in groups:
            # Deux annonces à quelques jours d'écart sont souvent la même : on ne compte que les éditions distinctes.
            editions: list[Any] = []
            for opp in members:
                if not editions or (_when(opp) - _when(editions[-1])).days >= 20:
                    editions.append(opp)
            if len(editions) < 2:
                continue
            gaps = [(_when(b) - _when(a)).days for a, b in itertools.pairwise(editions)]
            cadence = int(statistics.median(gaps))
            last = editions[-1]
            expected = _when(last) + timedelta(days=cadence)
            open_now = any(o.deadline_at is None or o.deadline_at >= now for o in members[-1:])
            series_out.append(
                {
                    "issuer": last.issuer,
                    "title": last.title,
                    "kind": last.kind.value if hasattr(last.kind, "value") else str(last.kind),
                    "sector": (last.sectors or [None])[0],
                    "editions": [
                        {"id": str(o.id), "date": _when(o).isoformat(), "title": o.title}
                        for o in editions[-6:]
                    ],
                    "cadence_days": cadence,
                    "expected_at": expected.isoformat(),
                    "open_now": open_now,
                    "member_ids": [str(o.id) for o in members],
                }
            )
    series_out.sort(key=lambda s: s["expected_at"])
    return series_out


# ---------------------------------------------------------------------------
# 5. Partenaires
# ---------------------------------------------------------------------------


def _norm_set(values: list[str] | None) -> set[str]:
    return {normalize(v) for v in values or [] if v}


def rank_partners(me: Any | None, others: list[Any], opportunity: Any | None = None) -> list[dict[str, Any]]:
    """Classe les structures visibles : pertinence pour l'offre, et ce qu'elles t'apportent en plus."""
    my_skills = _norm_set(me.skills) | _norm_set(me.keywords_include) if me else set()
    my_sectors = set(me.sectors or []) if me else set()
    my_countries = set(me.countries or []) if me else set()
    odata = OpportunityData.from_model(opportunity) if opportunity is not None else None

    ranked: list[tuple[float, dict[str, Any]]] = []
    for profile in others:
        skills = list(profile.skills or [])
        extra = [s for s in skills if normalize(s) not in my_skills]
        complement = len(extra) / len(skills) if skills else 0.3
        fit_score: int | None = None
        shared_sectors = sorted(my_sectors & set(profile.sectors or []))
        shared_countries = sorted(my_countries & set(profile.countries or []))
        if odata is not None:
            result = score_match(ProfileData.from_model(profile), odata)
            if result.excluded:
                continue
            fit_score = result.score
            value = 0.7 * result.score + 30 * complement
        else:
            value = 25 * len(shared_sectors) + 40 * complement
        if shared_countries:
            value += 8
        ranked.append(
            (
                value,
                {
                    "id": str(profile.user_id),
                    "name": profile.organization_name or "Structure sans nom",
                    "org_type": profile.org_type,
                    "pitch": profile.partner_pitch or "",
                    "sectors": list(profile.sectors or [])[:4],
                    "countries": list(profile.countries or [])[:4],
                    "skills": skills[:8],
                    "team_size": profile.team_size,
                    "fit": fit_score,
                    "brings": extra[:3],
                    "shared_sectors": shared_sectors[:2],
                    "shared_countries": shared_countries[:2],
                },
            )
        )
    ranked.sort(key=lambda pair: -pair[0])
    return [item for _, item in ranked]
