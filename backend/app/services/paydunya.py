"""Paiement en ligne par PayDunya (Wave, Orange Money, Free Money, carte).

Le mode « test » utilise l'environnement de démonstration de PayDunya : aucun argent ne circule,
ce qui permet de valider tout le parcours avant d'activer le compte marchand. L'état d'un paiement
est toujours relu chez PayDunya avec nos clés : une notification reçue ne suffit jamais à elle seule.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

import httpx

from app.core.config import get_settings

log = logging.getLogger("arah.paydunya")


class PayDunyaError(RuntimeError):
    pass


@dataclass(frozen=True)
class Invoice:
    token: str
    checkout_url: str


@dataclass(frozen=True)
class InvoiceStatus:
    status: str  # pending, completed, cancelled, failed
    amount_xof: int | None
    ref: str
    method: str


def _base() -> str:
    mode = get_settings().paydunya_mode
    return "https://app.paydunya.com/api/v1" if mode == "live" else "https://app.paydunya.com/sandbox-api/v1"


def _headers() -> dict[str, str]:
    s = get_settings()
    return {
        "PAYDUNYA-MASTER-KEY": s.paydunya_master_key or "",
        "PAYDUNYA-PRIVATE-KEY": s.paydunya_private_key or "",
        "PAYDUNYA-TOKEN": s.paydunya_token or "",
        "Content-Type": "application/json",
    }


async def _call(method: str, path: str, json: dict | None = None) -> dict:
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.request(method, f"{_base()}{path}", json=json, headers=_headers())
        return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        log.error("PayDunya injoignable : %s", exc)
        raise PayDunyaError("Le service de paiement ne répond pas.") from exc


async def create_invoice(
    *, ref: str, amount_xof: int, description: str, return_url: str, cancel_url: str, callback_url: str
) -> Invoice:
    s = get_settings()
    body = {
        "invoice": {"total_amount": amount_xof, "description": description},
        "store": {"name": s.app_name, "website_url": s.public_url},
        "actions": {"return_url": return_url, "cancel_url": cancel_url, "callback_url": callback_url},
        "custom_data": {"ref": ref},
    }
    data = await _call("POST", "/checkout-invoice/create", body)
    url = str(data.get("response_text") or "")
    if str(data.get("response_code")) != "00" or not url.startswith("http") or not data.get("token"):
        log.error("PayDunya a refusé la facture : %s", str(data)[:300])
        raise PayDunyaError("Le paiement n'a pas pu être initialisé.")
    return Invoice(token=str(data["token"]), checkout_url=url)


async def invoice_status(token: str) -> InvoiceStatus:
    data = await _call("GET", f"/checkout-invoice/confirm/{token}")
    if str(data.get("response_code")) != "00":
        raise PayDunyaError("Facture introuvable chez PayDunya.")
    invoice = data.get("invoice") or {}
    custom = data.get("custom_data") or {}
    customer = data.get("customer") or {}
    try:
        amount = int(float(invoice.get("total_amount")))
    except (TypeError, ValueError):
        amount = None
    return InvoiceStatus(
        status=str(data.get("status") or "pending").lower(),
        amount_xof=amount,
        ref=str(custom.get("ref") or ""),
        method=str(customer.get("payment_method") or data.get("payment_method") or "PayDunya")[:60],
    )
