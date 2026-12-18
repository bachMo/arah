"""Journal public de l'agent, coûts du mois et dons : tout est visible par tous."""

from __future__ import annotations

import json
import logging
from datetime import date

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import SessionDep
from app.core.config import get_settings
from app.core.db import utcnow
from app.core.ratelimit import donation_limit, donation_status_limit
from app.core.security import constant_time_equals, random_ref, sha256_hex
from app.core.text import normalize_phone
from app.models import (
    AgentRun,
    Donation,
    DonationStatus,
    LedgerEntry,
    LedgerKind,
    LlmCall,
    Source,
)
from app.notify.email import send_email
from app.schemas import DonationDeclareIn, DonationIn
from app.services import paydunya

router = APIRouter(tags=["transparence"])
log = logging.getLogger("arah.donations")


def month_start(day: date | None = None) -> date:
    day = day or utcnow().date()
    return day.replace(day=1)


def shift_month(day: date, delta: int) -> date:
    index = day.year * 12 + day.month - 1 + delta
    return date(index // 12, index % 12 + 1, 1)


async def month_totals(session: AsyncSession, month: date) -> dict[str, int]:
    settings = get_settings()
    next_month = shift_month(month, 1)
    ledger = (
        await session.execute(
            select(LedgerEntry.kind, func.coalesce(func.sum(LedgerEntry.amount_xof), 0))
            .where(LedgerEntry.month == month)
            .group_by(LedgerEntry.kind)
        )
    ).all()
    totals = {kind.value: int(amount) for kind, amount in ledger}
    llm_usd = (
        await session.scalar(
            select(func.coalesce(func.sum(LlmCall.cost_usd), 0.0)).where(
                LlmCall.created_at >= month, LlmCall.created_at < next_month
            )
        )
        or 0.0
    )
    llm_xof = round(float(llm_usd) * settings.usd_to_xof)
    costs = totals.get("cost", 0) + llm_xof
    donations = totals.get("donation", 0)
    return {
        "costs_xof": costs,
        "llm_xof": llm_xof,
        "donations_xof": donations,
        # Les dons couvrent d'abord les coûts du mois ; ce qui reste rémunère le travail sur Arah!.
        "work_xof": max(0, donations - costs),
    }


async def llm_lines(session: AsyncSession, month: date) -> list[dict]:
    """Coût de l'IA du mois, détaillé par type d'opération (analyse des offres, brouillons…)."""
    settings = get_settings()
    rows = (
        await session.execute(
            select(LlmCall.purpose, func.count(), func.coalesce(func.sum(LlmCall.cost_usd), 0.0))
            .where(LlmCall.created_at >= month, LlmCall.created_at < shift_month(month, 1))
            .group_by(LlmCall.purpose)
            .order_by(func.sum(LlmCall.cost_usd).desc())
        )
    ).all()
    return [
        {"purpose": purpose, "calls": int(calls), "amount_xof": round(float(cost) * settings.usd_to_xof)}
        for purpose, calls, cost in rows
    ]


@router.get("/transparency")
async def transparency(session: AsyncSession = SessionDep) -> dict:
    settings = get_settings()
    this_month = month_start()
    runs = (await session.scalars(select(AgentRun).order_by(AgentRun.started_at.desc()).limit(15))).all()
    sources = (await session.scalars(select(Source).order_by(Source.name))).all()
    history = []
    for offset in range(5, -1, -1):
        month = shift_month(this_month, -offset)
        history.append({"month": month.strftime("%Y-%m"), **(await month_totals(session, month))})
    cost_lines = (
        await session.scalars(
            select(LedgerEntry)
            .where(LedgerEntry.month == this_month, LedgerEntry.kind == LedgerKind.cost)
            .order_by(LedgerEntry.amount_xof.desc())
        )
    ).all()
    donors = (
        await session.scalars(
            select(Donation)
            .where(Donation.status == DonationStatus.paid, Donation.is_public.is_(True))
            .order_by(Donation.paid_at.desc())
            .limit(12)
        )
    ).all()
    usage = (
        await session.execute(
            select(
                LlmCall.purpose,
                func.count(),
                func.coalesce(func.sum(LlmCall.tokens_in + LlmCall.tokens_out), 0),
                func.coalesce(func.sum(LlmCall.cost_usd), 0.0),
            )
            .where(LlmCall.created_at >= this_month)
            .group_by(LlmCall.purpose)
        )
    ).all()
    current = history[-1]
    return {
        "month": {
            **current,
            "goal_xof": settings.donation_monthly_goal_xof,
            "lines": [{"label": c.label, "amount_xof": c.amount_xof} for c in cost_lines],
            "llm_lines": await llm_lines(session, this_month),
        },
        "history": history,
        "runs": [
            {
                "id": str(r.id),
                "kind": r.kind,
                "trigger": r.trigger,
                "status": r.status.value,
                "started_at": r.started_at.isoformat(),
                "finished_at": r.finished_at.isoformat() if r.finished_at else None,
                "stats": r.stats,
                "steps": r.steps,
                "tokens": r.tokens_in + r.tokens_out,
                "cost_xof": round(r.cost_usd * settings.usd_to_xof),
            }
            for r in runs
        ],
        "sources": [
            {
                "slug": s.slug,
                "name": s.name,
                "kind": s.kind,
                "url": s.url,
                "description": s.description,
                "enabled": s.enabled,
                "last_run_at": s.last_run_at.isoformat() if s.last_run_at else None,
                "last_status": s.last_status,
                "last_found": s.last_found,
            }
            for s in sources
            if s.enabled
        ],
        "donors": [
            {
                "name": d.donor_name or "Anonyme",
                "amount_xof": d.amount_xof,
                "message": d.message,
                "date": d.paid_at.isoformat() if d.paid_at else None,
            }
            for d in donors
        ],
        "llm_usage": [
            {
                "purpose": p,
                "calls": n,
                "tokens": int(t),
                "cost_xof": round(float(c) * settings.usd_to_xof),
            }
            for p, n, t, c in usage
        ],
    }


DIRECT_METHODS = {"wave": "Wave", "orange_money": "Orange Money"}


def mark_paid(
    session: AsyncSession, donation: Donation, amount_xof: int, method: str, *, count: bool = True
) -> None:
    """Passe un don en « reçu » et l'ajoute au compteur public du mois (sauf paiement de test)."""
    donation.status = DonationStatus.paid
    donation.amount_xof = amount_xof
    donation.payment_method = method[:60]
    donation.paid_at = utcnow()
    if not count:
        donation.is_public = False
        return
    session.add(
        LedgerEntry(
            month=month_start(),
            kind=LedgerKind.donation,
            label=f"Don {donation.ref}",
            amount_xof=amount_xof,
            public_name=donation.donor_name if donation.is_public else "",
            message=donation.message,
        )
    )


@router.post("/donations/declare", status_code=201, dependencies=[Depends(donation_limit)])
async def declare_direct(
    payload: DonationDeclareIn, background: BackgroundTasks, session: AsyncSession = SessionDep
) -> dict[str, str]:
    """Le donateur signale un envoi Wave ou Orange Money ; l'administrateur, prévenu par e-mail, le confirme."""
    settings = get_settings()
    numbers = {"wave": settings.donation_wave_number, "orange_money": settings.donation_orange_money_number}
    if not numbers[payload.method]:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Ce moyen de paiement n'est pas disponible.")
    label = DIRECT_METHODS[payload.method]
    donation = Donation(
        ref=random_ref("DIR-"),
        amount_xof=payload.amount_xof,
        donor_name=payload.donor_name.strip(),
        message=payload.message.strip(),
        is_public=payload.is_public,
        payment_method=label,
        payer_phone=normalize_phone(payload.payer_phone),
    )
    session.add(donation)
    await session.commit()
    who = donation.donor_name or "Un donateur anonyme"
    phone = f" depuis le {donation.payer_phone}" if donation.payer_phone else ""
    for admin in settings.admin_emails:
        background.add_task(
            _notify_admin,
            admin,
            f"Don {label} à confirmer : {payload.amount_xof} F CFA",
            headline="Un don est à confirmer",
            intro=(
                f"{who} dit avoir envoyé {payload.amount_xof} F CFA par {label}{phone}. "
                "Vérifie la réception sur ton téléphone, puis confirme le don dans l'administration."
            ),
            job_title=f"{payload.amount_xof} F CFA par {label}",
            company=who,
            note=donation.message,
            action_url=f"{settings.public_url.rstrip('/')}/admin",
            action_label="Confirmer dans l'administration",
        )
    return {"ref": donation.ref, "status": donation.status.value}


async def _notify_admin(to: str, subject: str, **context: object) -> None:
    try:
        await send_email(to, subject, "submission", **context)
    except Exception:
        log.exception("Notification de don impossible")


@router.post("/donations/checkout", dependencies=[Depends(donation_limit)])
async def checkout(payload: DonationIn, session: AsyncSession = SessionDep) -> dict[str, str]:
    settings = get_settings()
    if not settings.paytech_enabled:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le paiement en ligne n'est pas encore activé. Utilise Wave ou Orange Money.",
        )
    donation = Donation(
        ref=random_ref("DON-"),
        amount_xof=payload.amount_xof,
        donor_name=payload.donor_name.strip(),
        message=payload.message.strip(),
        is_public=payload.is_public,
    )
    session.add(donation)
    await session.commit()
    front, api = settings.public_url.rstrip("/"), settings.api_url.rstrip("/")
    body = {
        "item_name": f"Don à {settings.app_name}",
        "item_price": payload.amount_xof,
        "currency": "XOF",
        "ref_command": donation.ref,
        "command_name": f"Don de {payload.amount_xof} F CFA pour faire vivre {settings.app_name}",
        "env": settings.paytech_env,
        "ipn_url": f"{api}/api/donations/ipn",
        "success_url": f"{front}/soutenir?merci=1",
        "cancel_url": f"{front}/soutenir?annule=1",
        "custom_field": json.dumps({"ref": donation.ref}),
    }
    headers = {"API_KEY": settings.paytech_api_key or "", "API_SECRET": settings.paytech_api_secret or ""}
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(
                "https://paytech.sn/api/payment/request-payment", json=body, headers=headers
            )
        data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        log.error("PayTech injoignable : %s", exc)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY, detail="Le service de paiement ne répond pas. Réessaie."
        ) from exc
    if int(data.get("success", 0)) != 1 or not data.get("redirect_url"):
        log.error("PayTech a refusé la demande : %s", str(data)[:300])
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, detail="Le paiement n'a pas pu être initialisé.")
    return {"redirect_url": data["redirect_url"]}


@router.post("/donations/ipn")
async def paytech_ipn(request: Request, session: AsyncSession = SessionDep) -> dict[str, str]:
    settings = get_settings()
    if not settings.paytech_enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    form = await request.form()
    key_ok = constant_time_equals(
        str(form.get("api_key_sha256", "")), sha256_hex(settings.paytech_api_key or "")
    )
    secret_ok = constant_time_equals(
        str(form.get("api_secret_sha256", "")), sha256_hex(settings.paytech_api_secret or "")
    )
    if not (key_ok and secret_ok):
        log.warning("Notification PayTech rejetée : signature invalide.")
        raise HTTPException(status.HTTP_403_FORBIDDEN)
    ref = str(form.get("ref_command", ""))
    donation = await session.scalar(select(Donation).where(Donation.ref == ref))
    if donation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    event = str(form.get("type_event", ""))
    if event == "sale_complete" and donation.status != DonationStatus.paid:
        amount = int(
            float(str(form.get("final_item_price") or form.get("item_price") or donation.amount_xof))
        )
        mark_paid(session, donation, amount, str(form.get("payment_method", "")))
    elif event == "sale_canceled" and donation.status == DonationStatus.pending:
        donation.status = DonationStatus.cancelled
    await session.commit()
    return {"status": "ok"}


def _flatten(payload: object, prefix: str = "") -> dict[str, str]:
    """Aplatit le corps reçu : les prestataires n'envoient pas tous le même format."""
    out: dict[str, str] = {}
    if isinstance(payload, dict):
        for key, value in payload.items():
            out.update(_flatten(value, f"{prefix}{str(key).lower()}."))
    elif isinstance(payload, list):
        for value in payload[:5]:
            out.update(_flatten(value, prefix))
    elif payload is not None:
        out[prefix.rstrip(".")] = str(payload)
    return out


def _pick(fields: dict[str, str], names: tuple[str, ...]) -> str:
    for key, value in fields.items():
        if key.rsplit(".", 1)[-1] in names and value.strip():
            return value.strip()
    return ""


# --- État d'un don et paiement en ligne PayDunya ---------------------------------------------------


async def _sync_paydunya(session: AsyncSession, donation: Donation) -> None:
    """Relit l'état de la facture chez PayDunya et met le don à jour."""
    if donation.status != DonationStatus.pending or not donation.provider_ref:
        return
    try:
        state = await paydunya.invoice_status(donation.provider_ref)
    except paydunya.PayDunyaError:
        return
    if state.ref and state.ref != donation.ref:
        log.warning("Facture PayDunya %s : référence inattendue.", donation.provider_ref)
        return
    test = get_settings().paydunya_mode != "live"
    if state.status == "completed":
        method = f"PayDunya · {state.method}" + (" (test)" if test else "")
        mark_paid(session, donation, state.amount_xof or donation.amount_xof, method, count=not test)
    elif state.status in {"cancelled", "failed", "expired"}:
        donation.status = DonationStatus.cancelled
    await session.commit()


@router.get("/donations/{ref}", dependencies=[Depends(donation_status_limit)])
async def donation_state(ref: str, session: AsyncSession = SessionDep) -> dict[str, str | int]:
    """État d'un don, consulté par la page du donateur pendant qu'il patiente."""
    donation = await session.scalar(select(Donation).where(Donation.ref == ref[:64]))
    if donation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    if donation.ref.startswith("PDY-") and get_settings().paydunya_enabled:
        await _sync_paydunya(session, donation)
    return {"ref": donation.ref, "status": donation.status.value, "amount_xof": donation.amount_xof}


@router.post("/donations/paydunya", dependencies=[Depends(donation_limit)])
async def paydunya_checkout(payload: DonationIn, session: AsyncSession = SessionDep) -> dict[str, str]:
    settings = get_settings()
    if not settings.paydunya_enabled:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="Le paiement en ligne n'est pas activé."
        )
    donation = Donation(
        ref=random_ref("PDY-"),
        amount_xof=payload.amount_xof,
        donor_name=payload.donor_name.strip(),
        message=payload.message.strip(),
        is_public=payload.is_public,
        payment_method="PayDunya",
    )
    session.add(donation)
    await session.flush()
    front, api = settings.public_url.rstrip("/"), settings.api_url.rstrip("/")
    try:
        invoice = await paydunya.create_invoice(
            ref=donation.ref,
            amount_xof=payload.amount_xof,
            description=f"Don pour faire vivre {settings.app_name}",
            return_url=f"{front}/soutenir?don={donation.ref}",
            cancel_url=f"{front}/soutenir?annule=1",
            callback_url=f"{api}/api/donations/paydunya/ipn",
        )
    except paydunya.PayDunyaError as exc:
        await session.rollback()
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    donation.provider_ref = invoice.token
    await session.commit()
    return {"redirect_url": invoice.checkout_url, "ref": donation.ref}


@router.post("/donations/paydunya/ipn")
async def paydunya_ipn(request: Request, session: AsyncSession = SessionDep) -> dict[str, str]:
    """Notification de PayDunya. Seul le jeton de facture est lu : l'état est relu chez PayDunya."""
    if not get_settings().paydunya_enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    if "json" in request.headers.get("content-type", ""):
        try:
            fields = _flatten(await request.json())
        except ValueError:
            fields = {}
    else:
        fields = {
            k.lower().replace("[", ".").replace("]", ""): str(v) for k, v in (await request.form()).items()
        }
    token = _pick(fields, ("token", "invoice_token"))
    donation = (
        await session.scalar(select(Donation).where(Donation.provider_ref == token[:120])) if token else None
    )
    if donation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    await _sync_paydunya(session, donation)
    return {"status": "ok"}
