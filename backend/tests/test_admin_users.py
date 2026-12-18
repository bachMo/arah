from httpx import AsyncClient
from sqlalchemy import update

from app.core.db import SessionLocal
from app.core.i18n import tr
from app.models import LlmCall, User
from app.notify.email import render

PASSWORD = "Motdepasse!2026"


async def signup(client: AsyncClient, email: str, locale: str = "fr") -> dict:
    client.cookies.clear()
    res = await client.post(
        "/api/auth/register",
        json={"email": email, "password": PASSWORD, "full_name": "Awa Ndiaye", "locale": locale},
    )
    assert res.status_code == 201, res.text
    return res.json()


async def login(client: AsyncClient, email: str):
    client.cookies.clear()
    return await client.post("/api/auth/login", json={"email": email, "password": PASSWORD})


async def test_locale_is_saved_and_can_change(client: AsyncClient):
    user = await signup(client, "locale@example.com", "es")
    assert user["locale"] == "es"
    changed = await client.put("/api/auth/locale", json={"locale": "en"})
    assert changed.status_code == 200 and changed.json()["locale"] == "en"
    assert (await client.put("/api/auth/locale", json={"locale": "de"})).status_code == 422


def test_emails_follow_the_account_language():
    html, text = render(
        "verify", locale="en", subject="x", name="Awa", action_url="https://araah.site/verifier"
    )
    assert "Welcome, Awa!" in html and 'lang="en"' in html and "Confirm my address" in html
    assert "Welcome, Awa!" in text
    html_es, _ = render("reset", locale="es", subject="x", action_url="https://araah.site/r")
    assert "Nueva contraseña" in html_es
    assert tr("fr", "Ouvrir mon radar") == "Ouvrir mon radar"
    assert tr("xx", "Ouvrir mon radar") == "Ouvrir mon radar"


async def test_admin_sees_accounts_and_can_suspend(client: AsyncClient):
    member = await signup(client, "membre@example.com")
    await signup(client, "chef@example.com")
    async with SessionLocal() as session:
        await session.execute(update(User).where(User.email == "chef@example.com").values(is_admin=True))
        await session.commit()

    stats = await client.get("/api/admin/stats")
    assert stats.status_code == 200
    body = stats.json()
    assert body["users"]["total"] >= 2 and len(body["users"]["signups"]) == 30

    listed = await client.get("/api/admin/users", params={"q": "membre@"})
    assert listed.status_code == 200
    assert [u["email"] for u in listed.json()["items"]] == ["membre@example.com"]

    detail = await client.get(f"/api/admin/users/{member['id']}")
    assert detail.status_code == 200 and detail.json()["email"] == "membre@example.com"

    csv = await client.get("/api/admin/users.csv")
    assert csv.status_code == 200 and "membre@example.com" in csv.text

    assert (await client.get("/api/admin/activity")).status_code == 200
    async with SessionLocal() as session:
        session.add(
            LlmCall(
                purpose="enrich", provider="openrouter", model="x/y", cost_usd=0.01, generation_id="gen-1"
            )
        )
        session.add(
            LlmCall(
                purpose="write", provider="openrouter", model="x/y", cost_usd=0.002, ok=False, error="boom"
            )
        )
        await session.commit()
    costs = (await client.get("/api/admin/llm-costs", params={"days": 7})).json()
    assert costs["totals"]["calls"] >= 2 and costs["totals"]["failed"] >= 1
    assert costs["by_purpose"][0]["purpose"] == "enrich" and len(costs["daily"]) == 7
    assert any(c["generation_id"] == "gen-1" for c in costs["calls"])
    failed = (await client.get("/api/admin/llm-costs", params={"status": "failed"})).json()
    assert all(not c["ok"] for c in failed["calls"])
    public = (await client.get("/api/transparency")).json()["month"]
    assert "work_xof" in public and any(line["purpose"] == "enrich" for line in public["llm_lines"])

    me = (await client.get("/api/auth/me")).json()
    refused = await client.patch(f"/api/admin/users/{me['id']}", json={"is_active": False})
    assert refused.status_code == 400

    suspended = await client.patch(f"/api/admin/users/{member['id']}", json={"is_active": False})
    assert suspended.status_code == 200
    blocked = await login(client, "membre@example.com")
    assert blocked.status_code == 403

    await login(client, "chef@example.com")
    await client.patch(f"/api/admin/users/{member['id']}", json={"is_active": True})
    assert (await login(client, "membre@example.com")).status_code == 200


async def test_admin_user_routes_are_protected(client: AsyncClient):
    await signup(client, "visiteur-admin@example.com")
    assert (await client.get("/api/admin/users")).status_code == 403
    assert (await client.get("/api/admin/stats")).status_code == 403
    assert (await client.get("/api/admin/llm-costs")).status_code == 403
