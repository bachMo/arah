"""Constellation utile : angles morts, tri par galaxie, galaxies suivies, mémoire des appels, partenaires."""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent import galaxies
from app.agent.matching import OpportunityData, ProfileData, score_match
from app.agent.pipeline import _candidate_opportunities, first_match_for_user
from app.api.deps import SessionDep, current_user_optional, verified_user
from app.core.config import get_settings
from app.core.db import utcnow
from app.core.i18n import tr
from app.models import (
    Feedback,
    GalaxyWatch,
    Match,
    MatchStatus,
    Opportunity,
    PartnerContact,
    Profile,
    User,
)
from app.notify.email import send_email

router = APIRouter(prefix="/constellation", tags=["constellation"])

ENGAGED = [MatchStatus.interested, MatchStatus.preparing, MatchStatus.submitted, MatchStatus.won]


def _profile_or_400(user: User) -> Profile:
    if user.profile is None or user.profile.profile_kind == "recruiter":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, detail="Règle d'abord ton profil pour utiliser cette fonction."
        )
    return user.profile


async def _scores(session: AsyncSession, user_id: uuid.UUID) -> dict[uuid.UUID, int]:
    rows = await session.execute(select(Match.opportunity_id, Match.score).where(Match.user_id == user_id))
    return {opp_id: score for opp_id, score in rows.all()}


async def _liked(session: AsyncSession, user_id: uuid.UUID) -> list[Opportunity]:
    return list(
        (
            await session.scalars(
                select(Opportunity)
                .join(Match, Match.opportunity_id == Opportunity.id)
                .where(
                    Match.user_id == user_id,
                    or_(Match.feedback == Feedback.relevant, Match.status.in_(ENGAGED), Match.score >= 75),
                )
                .order_by(Match.updated_at.desc())
                .limit(40)
            )
        ).all()
    )


# ---------------------------------------------------------------------------
# Angles morts
# ---------------------------------------------------------------------------


@router.get("/blind-spots")
async def blind_spots(user: User = Depends(verified_user), session: AsyncSession = SessionDep) -> dict:
    profile = _profile_or_400(user)
    candidates = await _candidate_opportunities(session, limit=900)
    items = galaxies.blind_spots(
        profile, candidates, await _scores(session, user.id), await _liked(session, user.id)
    )
    return {"items": items, "scanned": len(candidates)}


class BlindSpotIn(BaseModel):
    kind: Literal["sector", "country", "opportunity_kind", "exclude", "keyword"]
    value: str = Field(min_length=1, max_length=120)


@router.post("/blind-spots/apply")
async def apply_blind_spot(
    payload: BlindSpotIn,
    background: BackgroundTasks,
    user: User = Depends(verified_user),
    session: AsyncSession = SessionDep,
) -> dict:
    profile = _profile_or_400(user)
    error = galaxies.apply_blind_spot(profile, payload.kind, payload.value.strip())
    if error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=error)
    await session.commit()
    background.add_task(first_match_for_user, user.id)
    return {"detail": "Profil mis à jour : ton radar se recalcule."}


# ---------------------------------------------------------------------------
# Tri par galaxie
# ---------------------------------------------------------------------------


class TriageIn(BaseModel):
    opportunity_ids: list[uuid.UUID] = Field(min_length=1, max_length=400)
    action: Literal["priority", "dismiss", "reset"]


@router.post("/triage")
async def triage(
    payload: TriageIn,
    background: BackgroundTasks,
    user: User = Depends(verified_user),
    session: AsyncSession = SessionDep,
) -> dict:
    profile = _profile_or_400(user)
    pdata = ProfileData.from_model(profile)
    opps = (
        await session.scalars(select(Opportunity).where(Opportunity.id.in_(payload.opportunity_ids)))
    ).all()
    existing = {
        m.opportunity_id: m
        for m in (
            await session.scalars(
                select(Match).where(
                    Match.user_id == user.id, Match.opportunity_id.in_(payload.opportunity_ids)
                )
            )
        ).all()
    }
    now = utcnow()
    updated = 0
    for opp in opps:
        match = existing.get(opp.id)
        if match is None:
            if payload.action == "reset":
                continue
            result = score_match(pdata, OpportunityData.from_model(opp))
            match = Match(
                user_id=user.id,
                opportunity_id=opp.id,
                score=result.score,
                rules_score=result.score,
                reasons=result.reasons,
                criteria=result.criteria,
                risks=result.risks,
                method="règles",
                notified_at=now,
                seen_at=now,
            )
            session.add(match)
        if payload.action == "priority":
            match.feedback = Feedback.relevant
            if match.status == MatchStatus.ignored:
                match.status = MatchStatus.new
        elif payload.action == "dismiss":
            match.feedback = Feedback.not_relevant
            if match.status == MatchStatus.new:
                match.status = MatchStatus.ignored
        else:
            match.feedback = None
            if match.status == MatchStatus.ignored:
                match.status = MatchStatus.new
        updated += 1
    await session.commit()
    # Les retours changent le poids des secteurs et des mots : le radar se recalcule.
    background.add_task(first_match_for_user, user.id)
    return {"updated": updated}


# ---------------------------------------------------------------------------
# Galaxies suivies
# ---------------------------------------------------------------------------


class WatchIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    opportunity_ids: list[uuid.UUID] = Field(min_length=2, max_length=200)


def _watch_out(watch: GalaxyWatch) -> dict:
    return {
        "id": str(watch.id),
        "name": watch.name,
        "examples": len(watch.example_ids),
        "example_ids": [str(i) for i in watch.example_ids],
        "hits": watch.hits,
        "created_at": watch.created_at.isoformat() if watch.created_at else None,
        "last_checked_at": watch.last_checked_at.isoformat() if watch.last_checked_at else None,
    }


@router.get("/watches")
async def list_watches(user: User = Depends(verified_user), session: AsyncSession = SessionDep) -> list[dict]:
    rows = (
        await session.scalars(
            select(GalaxyWatch).where(GalaxyWatch.user_id == user.id).order_by(GalaxyWatch.created_at.desc())
        )
    ).all()
    return [_watch_out(w) for w in rows]


@router.post("/watches", status_code=201)
async def create_watch(
    payload: WatchIn, user: User = Depends(verified_user), session: AsyncSession = SessionDep
) -> dict:
    _profile_or_400(user)
    count = await session.scalar(
        select(func.count()).select_from(GalaxyWatch).where(GalaxyWatch.user_id == user.id)
    )
    if (count or 0) >= 12:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Tu suis déjà 12 galaxies : arrête d'en suivre une avant.",
        )
    known = set(
        (
            await session.scalars(select(Opportunity.id).where(Opportunity.id.in_(payload.opportunity_ids)))
        ).all()
    )
    if len(known) < 2:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Cette galaxie est trop petite pour être suivie."
        )
    watch = GalaxyWatch(
        user_id=user.id, name=payload.name.strip(), example_ids=list(known), last_checked_at=utcnow()
    )
    session.add(watch)
    await session.commit()
    await session.refresh(watch)
    return _watch_out(watch)


@router.delete("/watches/{watch_id}", status_code=204)
async def delete_watch(
    watch_id: uuid.UUID, user: User = Depends(verified_user), session: AsyncSession = SessionDep
):
    watch = await session.get(GalaxyWatch, watch_id)
    if watch is None or watch.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Galaxie introuvable.")
    await session.delete(watch)
    await session.commit()


# ---------------------------------------------------------------------------
# Mémoire des appels
# ---------------------------------------------------------------------------


def _brief(opp: Opportunity, score: int | None) -> dict:
    return {
        "id": str(opp.id),
        "title": opp.title,
        "issuer": opp.issuer,
        "kind": opp.kind.value,
        "deadline": opp.deadline_at.isoformat() if opp.deadline_at else None,
        "score": score,
    }


@router.get("/calendar")
async def calendar(
    user: User | None = Depends(current_user_optional), session: AsyncSession = SessionDep
) -> dict:
    settings = get_settings()
    now = utcnow()
    since = now - timedelta(days=430)
    query = select(Opportunity).where(
        or_(Opportunity.published_at >= since, Opportunity.created_at >= since),
    )
    if not settings.demo_data:
        query = query.where(Opportunity.is_demo.is_(False))
    history = list((await session.scalars(query.limit(5000))).all())
    oldest = min((o.published_at or o.created_at for o in history), default=now)
    personal = bool(user and user.is_verified and user.profile)
    scores = await _scores(session, user.id) if personal and user else {}

    series = galaxies.recurring_calls(history, now=now)
    for item in series:
        best = max((scores.get(uuid.UUID(i), 0) for i in item["member_ids"]), default=0)
        item["score"] = best or None
        item["for_you"] = best >= 50
        del item["member_ids"]
    if personal:
        series.sort(key=lambda s: (not s["for_you"], s["expected_at"]))

    closed = [o for o in history if o.deadline_at and now - timedelta(days=75) <= o.deadline_at < now]
    if personal:
        closed = [o for o in closed if scores.get(o.id, 0) >= 50]
        closed.sort(key=lambda o: -scores.get(o.id, 0))
    else:
        closed.sort(key=lambda o: -(o.budget_xof or 0))
    return {
        "personal": personal,
        "history_days": max(0, (now - oldest).days),
        "series": series[:60],
        "recent_closed": [_brief(o, scores.get(o.id)) for o in closed[:12]],
    }


# ---------------------------------------------------------------------------
# Partenaires
# ---------------------------------------------------------------------------


class PartnerSettingsIn(BaseModel):
    visible: bool
    pitch: str = Field(default="", max_length=400)


class ContactIn(BaseModel):
    message: str = Field(min_length=20, max_length=1500)
    opportunity_id: uuid.UUID | None = None


def _partner_eligible(user: User) -> bool:
    return bool(user.profile and user.profile.profile_kind == "organization")


@router.get("/partners")
async def partners(
    opportunity_id: uuid.UUID | None = None,
    user: User = Depends(verified_user),
    session: AsyncSession = SessionDep,
) -> dict:
    opportunity = await session.get(Opportunity, opportunity_id) if opportunity_id else None
    if opportunity_id and opportunity is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Offre introuvable.")
    others = (
        await session.scalars(
            select(Profile)
            .join(User, User.id == Profile.user_id)
            .where(
                Profile.partner_visible.is_(True),
                Profile.profile_kind == "organization",
                Profile.user_id != user.id,
                User.is_active.is_(True),
                User.is_verified.is_(True),
            )
            .limit(500)
        )
    ).all()
    me = user.profile
    return {
        "me": {
            "eligible": _partner_eligible(user),
            "visible": bool(me and me.partner_visible),
            "pitch": me.partner_pitch if me else "",
            "name": me.organization_name if me else "",
        },
        "opportunity": {"id": str(opportunity.id), "title": opportunity.title} if opportunity else None,
        "total": len(others),
        "items": galaxies.rank_partners(me, list(others), opportunity)[:30],
    }


@router.put("/partners/me")
async def partner_settings(
    payload: PartnerSettingsIn, user: User = Depends(verified_user), session: AsyncSession = SessionDep
) -> dict:
    if not _partner_eligible(user) or user.profile is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail="L'annuaire des partenaires est réservé aux structures (pas aux candidats).",
        )
    if payload.visible and not user.profile.organization_name.strip():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Indique le nom de ta structure dans ton profil pour apparaître.",
        )
    user.profile.partner_visible = payload.visible
    user.profile.partner_pitch = payload.pitch.strip()
    await session.commit()
    return {"visible": user.profile.partner_visible, "pitch": user.profile.partner_pitch}


@router.post("/partners/{partner_id}/contact", status_code=202)
async def contact_partner(
    partner_id: uuid.UUID,
    payload: ContactIn,
    user: User = Depends(verified_user),
    session: AsyncSession = SessionDep,
) -> dict:
    if partner_id == user.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Tu ne peux pas te contacter toi-même.")
    if user.profile is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, detail="Règle d'abord ton profil pour contacter une structure."
        )
    recipient = await session.get(User, partner_id)
    if (
        recipient is None
        or not recipient.is_active
        or recipient.profile is None
        or not recipient.profile.partner_visible
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Cette structure n'est plus dans l'annuaire.")
    now = utcnow()
    sent_today = await session.scalar(
        select(func.count())
        .select_from(PartnerContact)
        .where(PartnerContact.sender_id == user.id, PartnerContact.created_at >= now - timedelta(days=1))
    )
    if (sent_today or 0) >= 5:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Tu as déjà envoyé 5 demandes aujourd'hui. Réessaie demain.",
        )
    duplicate = await session.scalar(
        select(PartnerContact.id).where(
            PartnerContact.sender_id == user.id,
            PartnerContact.recipient_id == partner_id,
            PartnerContact.created_at >= now - timedelta(days=7),
        )
    )
    if duplicate:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail="Tu as déjà contacté cette structure cette semaine. Attends sa réponse.",
        )
    opportunity = await session.get(Opportunity, payload.opportunity_id) if payload.opportunity_id else None
    settings = get_settings()
    sender = user.profile.organization_name or user.full_name or user.email
    locale = recipient.locale
    sent = await send_email(
        recipient.email,
        tr(locale, "Proposition de partenariat · {sender}", sender=sender),
        "partner",
        locale=locale,
        reply_to=user.email,
        sender=sender,
        sender_email=user.email,
        message=payload.message.strip(),
        opportunity_title=opportunity.title if opportunity else "",
        opportunity_url=f"{settings.public_url.rstrip('/')}/offre/{opportunity.id}" if opportunity else "",
    )
    if not sent:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="L'e-mail n'a pas pu partir. Réessaie dans un moment."
        )
    # On garde une trace de la demande : elle sert à limiter les envois répétés.
    session.add(
        PartnerContact(
            sender_id=user.id,
            recipient_id=partner_id,
            opportunity_id=opportunity.id if opportunity else None,
            message=payload.message.strip(),
        )
    )
    await session.commit()
    return {"detail": "Message envoyé. La réponse arrivera directement dans ta boîte mail."}
