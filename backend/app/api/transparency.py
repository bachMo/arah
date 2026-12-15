"""Journal public de l'agent, coûts du mois et dons : tout est visible par tous."""

from __future__ import annotations

import json
import logging
from datetime import date, timedelta

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import SessionDep
from app.core.config import get_settings
from app.core.db import utcnow
from app.core.ratelimit import donation_limit, donation_status_limit
from app.core.security import constant_time_equals, random_ref, sha256_hex
from app.models import (
    AgentRun,
    Donation,
    DonationStatus,
    LedgerEntry,
    LedgerKind,
    LlmCall,
    NoticeStatus,
    PaymentNotice,
    Source,
)
from app.notify.email import send_email
from app.schemas import DonationDeclareIn, DonationIn
from app.services import paydunya
from app.services.payment_notices import fingerprint, normalize_phone, parse_notice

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
    return {
        "costs_xof": totals.get("cost", 0) + llm_xof,
        "llm_xof": llm_xof,
        "donations_xof": totals.get("donation", 0),
    }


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
    """Le donateur signale un envoi Wave ou Orange Money.

    Le don est confirmé tout seul dès que la notification de réception correspondante arrive du
    téléphone du projet ; sinon l'administrateur le confirme à la main.
    """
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
    await session.flush()
    # Le transfert est peut-être déjà arrivé avant que le donateur ne revienne sur le site.
    notice = await _notice_for(session, donation, payload.method)
    if notice is not None:
        _settle(session, notice, donation)
    await session.commit()
    if donation.status == DonationStatus.paid:
        return {"ref": donation.ref, "status": donation.status.value}
    who = donation.donor_name or "Un donateur anonyme"
    for admin in settings.admin_emails:
        background.add_task(
            _notify_admin,
            admin,
            f"Don {label} à confirmer : {payload.amount_xof} F CFA",
            headline="Un don est à confirmer",
            intro=f"{who} dit avoir envoyé un don par {label}. Vérifie sa réception, puis confirme-le.",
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


# --- Vérification automatique des transferts Wave et Orange Money ----------------------------------

MATCH_WINDOW = timedelta(hours=24)
METHOD_KEYS = {label: key for key, label in DIRECT_METHODS.items()}


def _settle(session: AsyncSession, notice: PaymentNotice, donation: Donation) -> None:
    """Rattache une notification reçue au don déclaré et le compte."""
    notice.status = NoticeStatus.matched
    notice.donation_id = donation.id
    if not donation.payer_phone and notice.payer_phone:
        donation.payer_phone = notice.payer_phone
    mark_paid(session, donation, notice.amount_xof or donation.amount_xof, donation.payment_method)


def _phone_fits(notice_phone: str, donation_phone: str) -> bool:
    return not (notice_phone and donation_phone) or notice_phone == donation_phone


async def _donation_for(session: AsyncSession, notice: PaymentNotice) -> tuple[Donation | None, bool]:
    """Don déclaré qui correspond à la notification ; le booléen signale plusieurs candidats."""
    if notice.amount_xof is None:
        return None, False
    candidates = (
        await session.scalars(
            select(Donation)
            .where(
                Donation.status == DonationStatus.pending,
                Donation.ref.startswith("DIR-"),
                Donation.payment_method == DIRECT_METHODS[notice.method],
                Donation.amount_xof == notice.amount_xof,
                Donation.created_at >= utcnow() - MATCH_WINDOW,
            )
            .order_by(Donation.created_at)
        )
    ).all()
    same_phone = [d for d in candidates if notice.payer_phone and d.payer_phone == notice.payer_phone]
    if same_phone:
        return same_phone[0], False
    open_ones = [d for d in candidates if _phone_fits(notice.payer_phone, d.payer_phone)]
    if len(open_ones) == 1:
        return open_ones[0], False
    return None, len(open_ones) > 1


async def _notice_for(session: AsyncSession, donation: Donation, method: str) -> PaymentNotice | None:
    """Notification déjà reçue, encore libre, qui correspond au don qu'on vient de déclarer."""
    notices = (
        await session.scalars(
            select(PaymentNotice)
            .where(
                PaymentNotice.status.in_([NoticeStatus.unmatched, NoticeStatus.ambiguous]),
                PaymentNotice.method == method,
                PaymentNotice.amount_xof == donation.amount_xof,
                PaymentNotice.created_at >= utcnow() - MATCH_WINDOW,
            )
            .order_by(PaymentNotice.created_at)
        )
    ).all()
    same_phone = [n for n in notices if donation.payer_phone and n.payer_phone == donation.payer_phone]
    if same_phone:
        return same_phone[0]
    fitting = [n for n in notices if _phone_fits(n.payer_phone, donation.payer_phone)]
    return fitting[0] if len(fitting) == 1 else None


def _relay_authorized(request: Request) -> bool:
    token = get_settings().donation_relay_token or ""
    given = request.headers.get("authorization", "")
    given = given[7:] if given.lower().startswith("bearer ") else given
    given = given or request.headers.get("x-relay-token", "") or request.query_params.get("token", "")
    return bool(token) and constant_time_equals(given.strip(), token)


def _flatten(payload: object, prefix: str = "") -> dict[str, str]:
    """Aplatit le corps reçu : chaque application de relais a son propre format."""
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


@router.post("/donations/relay")
async def relay(request: Request, session: AsyncSession = SessionDep) -> dict[str, str]:
    """Reçoit un SMS ou une notification du téléphone qui encaisse les dons.

    Seuls les messages de réception Wave ou Orange Money sont conservés ; tout autre message
    est ignoré sans être enregistré.
    """
    if not get_settings().relay_enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    if not _relay_authorized(request):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED)
    if "json" in request.headers.get("content-type", ""):
        try:
            body: object = await request.json()
        except ValueError:
            body = {}
    else:
        body = dict(await request.form())
    fields = _flatten(body)
    title = _pick(fields, ("title", "subject"))
    text = _pick(fields, ("text", "message", "body", "content", "msg", "sms", "bigtext", "ticker"))
    sender = _pick(fields, ("sender", "from", "app", "package", "packagename", "appname", "address", "phone"))
    when = _pick(fields, ("timestamp", "time", "date", "received_at", "receivedat", "sent_at"))
    full = f"{title}. {text}" if title and title not in text else text
    parsed = parse_notice(full, sender)
    if parsed is None:
        return {"status": "ignored"}

    digest = fingerprint(full, sender, when)
    if await session.scalar(select(PaymentNotice.id).where(PaymentNotice.fingerprint == digest)):
        return {"status": "duplicate"}
    notice = PaymentNotice(
        method=parsed.method,
        amount_xof=parsed.amount_xof,
        payer_phone=parsed.phone,
        payer_name=parsed.name,
        reference=parsed.reference,
        sender=sender[:120],
        raw_text=full[:2000],
        fingerprint=digest,
    )
    session.add(notice)
    await session.flush()
    donation, ambiguous = await _donation_for(session, notice)
    if donation is not None:
        _settle(session, notice, donation)
    elif ambiguous:
        notice.status = NoticeStatus.ambiguous
    await session.commit()
    if donation is not None:
        log.info("Don %s confirmé automatiquement (%s F CFA).", donation.ref, notice.amount_xof)
    return {"status": notice.status.value}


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
