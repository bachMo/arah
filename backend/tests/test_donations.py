from httpx import AsyncClient
from sqlalchemy import update

from app.core.config import get_settings
from app.core.db import SessionLocal
from app.core.text import normalize_phone
from app.models import User

PASSWORD = "Motdepasse!2026"


async def as_admin(client: AsyncClient, email: str) -> None:
    client.cookies.clear()
    res = await client.post(
        "/api/auth/register", json={"email": email, "password": PASSWORD, "full_name": "Admin Dons"}
    )
    assert res.status_code == 201, res.text
    async with SessionLocal() as session:
        await session.execute(update(User).where(User.email == email).values(is_admin=True))
        await session.commit()


async def test_direct_donation_is_counted_once_confirmed(client: AsyncClient, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "donation_wave_number", "+221 78 372 72 98")
    monkeypatch.setattr(settings, "donation_orange_money_number", None)

    config = (await client.get("/api/config")).json()
    assert config["donations"]["wave"] == "+221 78 372 72 98"

    refused = await client.post("/api/donations/declare", json={"amount_xof": 2500, "method": "orange_money"})
    assert refused.status_code == 400

    before = (await client.get("/api/transparency")).json()["month"]["donations_xof"]
    declared = await client.post(
        "/api/donations/declare",
        json={"amount_xof": 2500, "method": "wave", "donor_name": "Fatou", "message": "Courage !"},
    )
    assert declared.status_code == 201
    assert declared.json()["ref"].startswith("DIR-")
    # Rien ne compte avant la confirmation.
    assert (await client.get("/api/transparency")).json()["month"]["donations_xof"] == before

    await as_admin(client, "dons-admin@example.com")
    pending = (await client.get("/api/admin/overview")).json()["pending_donations"]
    don = next(d for d in pending if d["ref"] == declared.json()["ref"])
    assert don["method"] == "Wave" and don["amount_xof"] == 2500

    confirmed = await client.post(f"/api/admin/donations/{don['id']}/confirm", json={"amount_xof": 3000})
    assert confirmed.status_code == 200
    again = await client.post(f"/api/admin/donations/{don['id']}/confirm", json={})
    assert again.status_code == 404

    public = (await client.get("/api/transparency")).json()
    assert public["month"]["donations_xof"] == before + 3000
    assert any(d["name"] == "Fatou" for d in public["donors"])


async def test_direct_donation_can_be_rejected(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(get_settings(), "donation_orange_money_number", "+221 78 372 72 98")
    declared = await client.post(
        "/api/donations/declare", json={"amount_xof": 1000, "method": "orange_money"}
    )
    assert declared.status_code == 201

    await as_admin(client, "dons-admin2@example.com")
    pending = (await client.get("/api/admin/overview")).json()["pending_donations"]
    don = next(d for d in pending if d["ref"] == declared.json()["ref"])
    assert don["method"] == "Orange Money"
    assert (await client.post(f"/api/admin/donations/{don['id']}/reject")).status_code == 200
    pending = (await client.get("/api/admin/overview")).json()["pending_donations"]
    assert all(d["id"] != don["id"] for d in pending)


async def test_declare_validates_input(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(get_settings(), "donation_wave_number", "+221 78 372 72 98")
    # Aucun minimum : même 100 F CFA sont les bienvenus.
    res = await client.post("/api/donations/declare", json={"amount_xof": 100, "method": "wave"})
    assert res.status_code == 201
    res = await client.post("/api/donations/declare", json={"amount_xof": 0, "method": "wave"})
    assert res.status_code == 422
    res = await client.post("/api/donations/declare", json={"amount_xof": 1000, "method": "paypal"})
    assert res.status_code == 422


def test_normalizes_senegalese_numbers():
    assert normalize_phone("+221 78 372 72 98") == "783727298"
    assert normalize_phone("00221783727298") == "783727298"
    assert normalize_phone("78-372-72-98") == "783727298"
    assert normalize_phone("12345") == ""


async def test_declared_phone_is_shown_to_the_admin(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(get_settings(), "donation_wave_number", "+221 78 372 72 98")
    declared = await client.post(
        "/api/donations/declare",
        json={"amount_xof": 640, "method": "wave", "payer_phone": "+221 77 555 44 33"},
    )
    assert declared.status_code == 201 and declared.json()["status"] == "pending"
    await as_admin(client, "dons-admin3@example.com")
    pending = (await client.get("/api/admin/overview")).json()["pending_donations"]
    assert next(d for d in pending if d["ref"] == declared.json()["ref"])["payer_phone"] == "775554433"


async def test_paydunya_test_payment_is_not_counted(client: AsyncClient, monkeypatch):
    from app.services import paydunya

    settings = get_settings()
    for key in ("paydunya_master_key", "paydunya_private_key", "paydunya_token"):
        monkeypatch.setattr(settings, key, "test-cle")
    monkeypatch.setattr(settings, "paydunya_mode", "test")
    calls: dict[str, str] = {}

    async def fake_create(**kwargs):
        calls["ref"] = kwargs["ref"]
        assert kwargs["amount_xof"] == 150
        return paydunya.Invoice(
            token="tok-123", checkout_url="https://app.paydunya.com/sandbox-checkout/invoice/tok-123"
        )

    async def fake_status(token):
        assert token == "tok-123"
        return paydunya.InvoiceStatus(
            status="completed", amount_xof=150, ref=calls["ref"], method="wave-senegal"
        )

    monkeypatch.setattr(paydunya, "create_invoice", fake_create)
    monkeypatch.setattr(paydunya, "invoice_status", fake_status)

    assert (await client.get("/api/config")).json()["donations"]["paydunya"] == "test"
    before = (await client.get("/api/transparency")).json()["month"]["donations_xof"]
    res = await client.post("/api/donations/paydunya", json={"amount_xof": 150, "donor_name": "Test"})
    assert res.status_code == 200 and res.json()["redirect_url"].startswith("https://")

    ipn = await client.post("/api/donations/paydunya/ipn", data={"data[invoice][token]": "tok-123"})
    assert ipn.status_code == 200
    state = (await client.get(f"/api/donations/{res.json()['ref']}")).json()
    assert state["status"] == "paid"
    # Paiement de démonstration : rien n'entre dans le compteur public.
    public = (await client.get("/api/transparency")).json()
    assert public["month"]["donations_xof"] == before
    assert all(d["name"] != "Test" for d in public["donors"])
