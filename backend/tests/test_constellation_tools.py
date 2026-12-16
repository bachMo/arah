import uuid
from datetime import timedelta
from types import SimpleNamespace

from httpx import AsyncClient
from sqlalchemy import select

from app.agent import galaxies
from app.agent.pipeline import apply_watches
from app.core.db import SessionLocal, utcnow
from app.models import Match, Opportunity, OpportunityKind, Source
from tests.test_api import PROFILE, register

WEB = "Développement d'une plateforme web et application mobile de suivi, tableau de bord et API"
HEALTH = "Plateforme numérique de télémédecine et dossier patient pour les centres de santé"
ROADS = "Travaux de réhabilitation de routes et ouvrages d'assainissement en béton"


def fake(
    title: str, *, issuer="Agence X", sectors=("numerique",), country="SN", kind="tender", days=0, deadline=20
):
    now = utcnow()
    return SimpleNamespace(
        id=uuid.uuid4(),
        title=title,
        summary=title,
        description=title,
        keywords=[],
        issuer=issuer,
        sectors=list(sectors),
        country=country,
        kind=OpportunityKind(kind),
        published_at=now - timedelta(days=days),
        created_at=now - timedelta(days=days),
        deadline_at=now + timedelta(days=deadline),
        budget_xof=None,
        budget_amount=None,
        budget_currency=None,
        contract_type=None,
        experience_level=None,
        remote=None,
        location=None,
    )


def profile(**overrides):
    base = dict(
        description="Développement web et mobile, tableaux de bord.",
        job_title="",
        skills=["développement web", "application mobile"],
        keywords_include=["plateforme", "application"],
        keywords_exclude=[],
        sectors=["numerique"],
        countries=["SN"],
        past_references="",
        opportunity_kinds=[],
        profile_kind="organization",
        budget_min=None,
        budget_max=None,
        certifications=[],
        contract_types=[],
        experience_level=None,
        remote_ok=False,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def test_blind_spots_find_excluded_term_and_missing_sector():
    me = profile(keywords_exclude=["télémédecine"])
    offers = [fake(f"{WEB} de télémédecine, lot {i}") for i in range(3)]
    offers += [fake(f"{WEB} pour la santé communautaire, lot {i}", sectors=("sante",)) for i in range(2)]
    offers += [fake(f"{ROADS}, plateforme de chantier {i}", sectors=("btp",)) for i in range(6)]
    spots = galaxies.blind_spots(me, offers, {}, [])
    kinds = {(s["kind"], s["value"]) for s in spots}
    assert ("exclude", "télémédecine") in kinds
    assert ("sector", "sante") in kinds
    assert all(s["count"] >= 1 and s["samples"] for s in spots)

    galaxies.apply_blind_spot(me, "exclude", "télémédecine")
    galaxies.apply_blind_spot(me, "sector", "sante")
    assert me.keywords_exclude == [] and "sante" in me.sectors


def test_adding_a_kind_keeps_the_default_kinds():
    me = profile()
    galaxies.apply_blind_spot(me, "opportunity_kind", "job")
    assert "job" in me.opportunity_kinds and "tender" in me.opportunity_kinds


def test_watch_accepts_lookalikes_and_rejects_others():
    examples = [fake(WEB + f" pour l'agence {i}") for i in range(4)]
    hits = galaxies.watch_hits(examples, [fake(WEB + " régionale"), fake(ROADS)])
    assert [o.title for o, _ in hits] == [WEB + " régionale"]


def test_recurring_calls_predict_next_edition():
    history = [
        fake("Appel à projets innovation numérique jeunes", issuer="Fonds Y", days=d) for d in (400, 40)
    ]
    history.append(fake("Recrutement d'un comptable", issuer="Fonds Y", days=10))
    series = galaxies.recurring_calls(history)
    assert len(series) == 1 and series[0]["cadence_days"] == 360 and len(series[0]["editions"]) == 2


def test_profile_from_examples_reads_sectors_and_terms():
    chosen = [fake(HEALTH + f" {i}", sectors=("sante", "numerique")) for i in range(4)]
    out = galaxies.profile_from_examples(
        chosen, [fake(ROADS, sectors=("btp",)) for _ in range(5)], "organization"
    )
    assert out["sectors"][0] == "sante" and out["keywords_include"] and out["description"]


async def _seed(titles: list[tuple[str, str]], **extra) -> list[uuid.UUID]:
    async with SessionLocal() as session:
        source = await session.scalar(select(Source).where(Source.slug == "tests-galaxies"))
        if source is None:
            source = Source(slug="tests-galaxies", name="Tests", kind="demo")
            session.add(source)
            await session.flush()
        ids = []
        for title, sector in titles:
            opp = Opportunity(
                source_id=source.id,
                external_id=str(uuid.uuid4()),
                content_hash=uuid.uuid4().hex,
                url="https://example.com",
                title=title,
                summary=title,
                description=title,
                issuer="Agence test",
                country="SN",
                sectors=[sector],
                kind=OpportunityKind.tender,
                deadline_at=utcnow() + timedelta(days=20),
                published_at=utcnow(),
                enriched_at=utcnow(),
                **extra,
            )
            session.add(opp)
            await session.flush()
            ids.append(opp.id)
        await session.commit()
        return ids


async def test_triage_watch_and_onboarding_from_map(client: AsyncClient):
    await register(client, "galaxies@example.com")
    assert (await client.put("/api/profile", json=PROFILE)).status_code == 200
    ids = await _seed([(f"{WEB} numéro {i}", "numerique") for i in range(4)])

    suggestion = await client.post(
        "/api/profile/from-galaxies", json={"opportunity_ids": [str(i) for i in ids]}
    )
    assert suggestion.status_code == 200 and "numerique" in suggestion.json()["sectors"]

    dismissed = await client.post(
        "/api/constellation/triage", json={"opportunity_ids": [str(ids[0])], "action": "dismiss"}
    )
    assert dismissed.json() == {"updated": 1}

    watch = await client.post(
        "/api/constellation/watches",
        json={"name": "Plateformes web", "opportunity_ids": [str(i) for i in ids]},
    )
    assert watch.status_code == 201
    [newcomer] = await _seed([(f"{WEB} pour la mairie", "numerique")])

    class Book:
        def step(self, *args, **kwargs):
            pass

    async with SessionLocal() as session:
        assert await apply_watches(session, Book()) >= 1
        match = await session.scalar(select(Match).where(Match.opportunity_id == newcomer))
        assert match is not None and match.method == "galaxie" and "Plateformes web" in match.reasons[0]

    listed = (await client.get("/api/constellation/watches")).json()
    assert listed[0]["hits"] >= 1
    assert (await client.delete(f"/api/constellation/watches/{listed[0]['id']}")).status_code == 204
    assert (await client.get("/api/constellation/blind-spots")).status_code == 200
    assert (await client.get("/api/constellation/calendar")).json()["personal"] is True


async def test_partner_directory_and_contact(client: AsyncClient):
    await register(client, "partenaire-a@example.com")
    await client.put(
        "/api/profile", json={**PROFILE, "organization_name": "Studio A", "skills": ["cartographie SIG"]}
    )
    shown = await client.put(
        "/api/constellation/partners/me", json={"visible": True, "pitch": "SIG et données."}
    )
    assert shown.status_code == 200 and shown.json()["visible"] is True
    me_a = (await client.get("/api/auth/me")).json()["id"]
    await client.post("/api/auth/logout")

    await register(client, "partenaire-b@example.com")
    await client.put("/api/profile", json={**PROFILE, "organization_name": "Studio B"})
    listing = (await client.get("/api/constellation/partners")).json()
    found = next(p for p in listing["items"] if p["id"] == me_a)
    assert found["name"] == "Studio A" and "email" not in found
    assert "cartographie SIG" in found["brings"] and found["shared_sectors"] == ["numerique"]

    message = {"message": "Bonjour, on prépare une réponse à un appel d'offres SIG, ça vous intéresse ?"}
    assert (await client.post(f"/api/constellation/partners/{me_a}/contact", json=message)).status_code == 202
    again = await client.post(f"/api/constellation/partners/{me_a}/contact", json=message)
    assert again.status_code == 409
