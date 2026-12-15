from httpx import AsyncClient

from app.core.config import get_settings
from app.services.payment_notices import normalize_phone, parse_notice
from tests.test_donations import as_admin

TOKEN = "jeton-de-relais-assez-long-0123456789"


def test_reads_wave_and_orange_money_receipts():
    wave = parse_notice("Vous avez reçu 2 500F de Fatou Ndiaye (77 123 45 67).", "com.wave.personal")
    assert wave and wave.method == "wave" and wave.amount_xof == 2500
    assert wave.phone == "771234567" and wave.name == "Fatou Ndiaye"

    om = parse_notice(
        "Vous avez recu un transfert de 5000.00 FCFA du 781234567. Ref: MP251215.1043.A12345. "
        "Nouveau solde: 120 350.00 FCFA.",
        "OrangeMoney",
    )
    assert om and om.method == "orange_money" and om.amount_xof == 5000
    assert om.phone == "781234567" and om.reference.startswith("MP251215")

    # Les envois, paiements et messages sans rapport sont ignorés.
    assert parse_notice("Vous avez envoyé 1 000F à Awa", "Wave") is None
    assert parse_notice("Ton code de connexion est 482913", "Google") is None
    assert parse_notice("Rendez-vous demain à 10h", "+221771234567") is None


def test_normalizes_senegalese_numbers():
    assert normalize_phone("+221 78 372 72 98") == "783727298"
    assert normalize_phone("00221783727298") == "783727298"
    assert normalize_phone("78-372-72-98") == "783727298"
    assert normalize_phone("12345") == ""


async def test_relay_confirms_a_declared_donation(client: AsyncClient, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "donation_wave_number", "+221 78 372 72 98")
    monkeypatch.setattr(settings, "donation_relay_token", TOKEN)

    before = (await client.get("/api/transparency")).json()["month"]["donations_xof"]
    declared = await client.post(
        "/api/donations/declare",
        json={"amount_xof": 1750, "method": "wave", "donor_name": "Moussa", "payer_phone": "77 555 44 33"},
    )
    assert declared.json()["status"] == "pending"
    ref = declared.json()["ref"]

    unauthorized = await client.post("/api/donations/relay", json={"text": "x"})
    assert unauthorized.status_code == 401

    headers = {"Authorization": f"Bearer {TOKEN}"}
    ignored = await client.post(
        "/api/donations/relay", json={"app": "WhatsApp", "text": "On se voit ce soir ?"}, headers=headers
    )
    assert ignored.json()["status"] == "ignored"

    body = {
        "app": "com.wave.personal",
        "title": "Wave",
        "text": "Vous avez reçu 1 750F de Moussa Sow (775554433)",
    }
    res = await client.post("/api/donations/relay", json=body, headers=headers)
    assert res.json()["status"] == "matched"
    assert (await client.post("/api/donations/relay", json=body, headers=headers)).json()[
        "status"
    ] == "duplicate"

    assert (await client.get(f"/api/donations/{ref}")).json()["status"] == "paid"
    after = (await client.get("/api/transparency")).json()["month"]["donations_xof"]
    assert after == before + 1750


async def test_transfer_received_before_the_declaration(client: AsyncClient, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "donation_orange_money_number", "+221 78 372 72 98")
    monkeypatch.setattr(settings, "donation_relay_token", TOKEN)
    sms = {
        "sender": "OrangeMoney",
        "message": "Vous avez recu un transfert de 3333.00 FCFA du 761112233. Ref: MP251215.2210.B999",
    }
    res = await client.post("/api/donations/relay", json=sms, headers={"X-Relay-Token": TOKEN})
    assert res.json()["status"] == "unmatched"

    declared = await client.post(
        "/api/donations/declare",
        json={"amount_xof": 3333, "method": "orange_money", "payer_phone": "+221761112233"},
    )
    assert declared.json()["status"] == "paid"


async def test_unknown_transfer_can_be_recorded_by_the_admin(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(get_settings(), "donation_relay_token", TOKEN)
    sms = {"sender": "Wave", "text": "Vous avez reçu 4 321F de Ibou Fall"}
    assert (
        await client.post("/api/donations/relay", json=sms, headers={"Authorization": f"Bearer {TOKEN}"})
    ).json()["status"] == "unmatched"

    await as_admin(client, "relais-admin@example.com")
    overview = (await client.get("/api/admin/overview")).json()
    assert overview["relay"]["enabled"] and overview["relay"]["last_notice_at"]
    notice = next(n for n in overview["payment_notices"] if n["amount_xof"] == 4321)
    before = (await client.get("/api/transparency")).json()["month"]["donations_xof"]
    assert (await client.post(f"/api/admin/payment-notices/{notice['id']}/record")).status_code == 200
    assert (await client.post(f"/api/admin/payment-notices/{notice['id']}/record")).status_code == 404
    after = (await client.get("/api/transparency")).json()["month"]["donations_xof"]
    assert after == before + 4321


async def test_relay_is_closed_without_token(client: AsyncClient, monkeypatch):
    monkeypatch.setattr(get_settings(), "donation_relay_token", None)
    res = await client.post("/api/donations/relay", json={"text": "Vous avez reçu 1 000F"})
    assert res.status_code == 404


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
