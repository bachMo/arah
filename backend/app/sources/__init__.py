from app.sources import (  # noqa: F401  (enregistrement des adaptateurs)
    demo,
    direct,
    reliefweb,
    rss,
    worldbank,
)
from app.sources.base import RawOpportunity, adapter_kinds, get_adapter

__all__ = ["RawOpportunity", "adapter_kinds", "get_adapter"]

DEFAULT_SOURCES = [
    {
        "slug": "banque-mondiale",
        "name": "Banque mondiale",
        "kind": "worldbank",
        "url": "https://search.worldbank.org/api/v2/procnotices",
        "description": "Avis d'appels d'offres et de manifestations d'intérêt des projets financés par la Banque mondiale "
        "en Afrique de l'Ouest (API publique).",
        "config": {"rows": 50},
    },
    {
        "slug": "opportunity-desk",
        "name": "Opportunity Desk",
        "kind": "rss",
        "url": "https://www.opportunitydesk.org/feed/",
        "description": "Concours, bourses, programmes et appels à projets internationaux (flux RSS public).",
        "config": {"kind": "program", "country": "INT", "language": "en", "issuer": "Opportunity Desk"},
    },
    {
        "slug": "reliefweb-emplois",
        "name": "ReliefWeb · emplois",
        "kind": "reliefweb",
        "url": "https://api.reliefweb.int/v2/jobs",
        "description": "Offres d'emploi, de consultance, de stage et de volontariat des ONG et agences de l'ONU "
        "en Afrique de l'Ouest (API officielle de l'ONU/OCHA).",
        "config": {"limit": 60},
        "requires_setting": "reliefweb_appname",
    },
    {
        "slug": "bad-marches",
        "name": "Banque africaine de développement · marchés",
        "kind": "rss",
        "url": "https://www.afdb.org/en/projects-and-operations/procurement.xml",
        "description": "Avis d'appels d'offres et de manifestations d'intérêt des projets financés par la BAD "
        "dans les pays d'Afrique de l'Ouest (flux RSS officiel).",
        "config": {
            "language": "auto",
            "region": "west_africa",
            "issuer": "Banque africaine de développement",
            "limit": 100,
        },
    },
    {
        "slug": "bad-achats",
        "name": "Banque africaine de développement · achats",
        "kind": "rss",
        "url": "https://www.afdb.org/en/about-us/corporate-procurement/procurement-notices/current-solicitations.xml",
        "description": "Appels d'offres de la BAD pour ses propres besoins (services, travaux, fournitures), "
        "dont ses bureaux d'Afrique de l'Ouest (flux RSS officiel).",
        "config": {
            "kind": "tender",
            "language": "auto",
            "region": "west_africa",
            "keep_unlocated": True,
            "issuer": "Banque africaine de développement",
        },
    },
    {
        "slug": "bad-consultants",
        "name": "Banque africaine de développement · consultants",
        "kind": "rss",
        "url": "https://www.afdb.org/en/about-us/careers/current-vacancies/consultants/rss",
        "description": "Missions de consultants individuels et de cabinets, souvent à distance (flux RSS officiel).",
        "config": {"kind": "consultancy", "language": "en", "issuer": "Banque africaine de développement"},
    },
    {
        "slug": "bad-emplois",
        "name": "Banque africaine de développement · emplois",
        "kind": "rss",
        "url": "https://www.afdb.org/en/about-us/careers/current-vacancies/rss",
        "description": "Postes ouverts à la BAD, au siège d'Abidjan et dans ses bureaux pays (flux RSS officiel).",
        "config": {
            "kind": "job",
            "language": "en",
            "country": "CI",
            "location": "Abidjan",
            "contract_type": "cdd",
            "issuer": "Banque africaine de développement",
        },
    },
    {
        "slug": "afri-carrieres",
        "name": "Afri-Carrières",
        "kind": "rss",
        "url": "https://afri-carrieres.com/opportunites/feed/",
        "description": "Appels à projets, subventions, bourses et recrutements pour l'Afrique francophone (flux RSS public).",
        "config": {"language": "auto", "issuer": "Afri-Carrières"},
    },
    {
        "slug": "opportunities-for-africans",
        "name": "Opportunities For Africans",
        "kind": "rss",
        "url": "https://www.opportunitiesforafricans.com/feed/",
        "description": "Programmes, concours, bourses et fellowships ouverts aux Africains (flux RSS public).",
        "config": {"language": "en", "issuer": "Opportunities For Africans"},
    },
    {
        "slug": "fundsforngos-afrique-ouest",
        "name": "fundsforNGOs · Afrique de l'Ouest",
        "kind": "rss",
        "url": "https://www2.fundsforngos.org/tag/senegal/feed/",
        "description": "Subventions et appels à propositions ouverts aux ONG et associations des pays "
        "d'Afrique de l'Ouest (flux RSS publics par pays).",
        "config": {
            "kind": "grant",
            "language": "en",
            "issuer": "fundsforNGOs",
            "limit": 30,
            "urls": [
                "https://www2.fundsforngos.org/tag/senegal/feed/",
                "https://www2.fundsforngos.org/tag/mali/feed/",
                "https://www2.fundsforngos.org/tag/cote-divoire/feed/",
                "https://www2.fundsforngos.org/tag/burkina-faso/feed/",
                "https://www2.fundsforngos.org/tag/niger/feed/",
                "https://www2.fundsforngos.org/tag/guinea/feed/",
                "https://www2.fundsforngos.org/tag/benin/feed/",
                "https://www2.fundsforngos.org/tag/togo/feed/",
                "https://www2.fundsforngos.org/tag/ghana/feed/",
                "https://www2.fundsforngos.org/tag/nigeria/feed/",
            ],
        },
    },
    {
        "slug": "we-work-remotely",
        "name": "We Work Remotely",
        "kind": "rss",
        "url": "https://weworkremotely.com/remote-jobs.rss",
        "description": "Emplois en télétravail ouverts depuis n'importe quel pays, donc depuis l'Afrique de l'Ouest "
        "(flux RSS public, annonces réservées à un pays écartées).",
        "config": {
            "kind": "job",
            "language": "en",
            "remote": True,
            "country": "INT",
            "location": "Télétravail",
            "limit": 120,
            "field_contains": {"region": ["anywhere"]},
            "exclude_terms": [
                "us only",
                "usa only",
                "u.s. only",
                "us-based",
                "us based",
                "based in the us",
                "united states only",
                "canada only",
                "uk only",
                "eu only",
                "europe only",
                "must be located in",
                "must reside in",
            ],
        },
    },
]

DEMO_SOURCE = {
    "slug": "demo",
    "name": "Démonstration",
    "kind": "demo",
    "url": "",
    "description": "Offres fictives pour tester la plateforme en local. Désactivée en production.",
    "config": {},
}
