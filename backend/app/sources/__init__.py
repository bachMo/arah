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
        "slug": "ngo-jobs-in-africa",
        "name": "NGO Jobs in Africa",
        "kind": "rss",
        "url": "https://ngojobsinafrica.com/feed/",
        "description": "Emplois, stages et programmes des ONG et organisations internationales, "
        "limités aux pays d'Afrique de l'Ouest (flux RSS public).",
        "config": {"language": "auto", "region": "west_africa", "issuer": "NGO Jobs in Africa"},
    },
    {
        "slug": "opportunities-for-youth",
        "name": "Opportunities for Youth",
        "kind": "rss",
        "url": "https://opportunitiesforyouth.org/feed/",
        "description": "Fellowships, bourses, subventions et missions de consultance ouvertes à l'international "
        "(flux RSS public).",
        "config": {"country": "INT", "language": "en", "issuer": "Opportunities for Youth"},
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
