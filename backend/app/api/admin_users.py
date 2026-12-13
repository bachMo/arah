"""Administration : statistiques de la plateforme, comptes, activité récente.

L'administration voit les métadonnées des comptes (adresse, profil, offres
suivies, dates) mais jamais le contenu privé : ni les lettres rédigées, ni le
détail des pièces du coffre au-delà de leur type et de leur date d'expiration.
"""

from __future__ import annotations

import csv
import io
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import Date, case, cast, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import _send_verification
from app.api.deps import SessionDep, admin_user
from app.core.db import utcnow
from app.models import (
    AgentRun,
    Donation,
    DonationStatus,
    Feedback,
    JobSubmission,
    LlmCall,
    Match,
    MatchStatus,
    NotificationLog,
    Opportunity,
    Preparation,
    Profile,
    Source,
    SubmissionStatus,
    User,
    VaultDocument,
)

router = APIRouter(prefix="/admin", tags=["administration"], dependencies=[Depends(admin_user)])

ENGAGED = (
    MatchStatus.interested,
    MatchStatus.preparing,
    MatchStatus.submitted,
    MatchStatus.won,
    MatchStatus.lost,
)


def _iso(value: datetime | date | None) -> str | None:
    return value.isoformat() if value else None


async def _daily(session: AsyncSession, column: Any, days: int, *where: Any) -> list[dict[str, Any]]:
    """Nombre d'éléments par jour sur les `days` derniers jours (jours vides compris)."""
    start = (utcnow() - timedelta(days=days - 1)).date()
    day = cast(func.timezone("UTC", column), Date)
    rows = (
        await session.execute(
            select(day.label("day"), func.count())
            .where(column >= datetime.combine(start, datetime.min.time(), UTC), *where)
            .group_by("day")
        )
    ).all()
    counts = {row[0]: row[1] for row in rows}
    return [
        {"day": (start + timedelta(days=i)).isoformat(), "count": counts.get(start + timedelta(days=i), 0)}
        for i in range(days)
    ]


async def _count(session: AsyncSession, stmt: Any) -> int:
    return int(await session.scalar(stmt) or 0)


async def _grouped(session: AsyncSession, column: Any, *where: Any) -> dict[str, int]:
    rows = (await session.execute(select(column, func.count()).where(*where).group_by(column))).all()
    return {str(getattr(key, "value", key) if key is not None else "none"): count for key, count in rows}


@router.get("/stats")
async def stats(days: int = Query(default=30, ge=7, le=180), session: AsyncSession = SessionDep) -> dict:
    now = utcnow()
    week, month, period = now - timedelta(days=7), now - timedelta(days=30), now - timedelta(days=days)
    users_total = await _count(session, select(func.count(User.id)))

    users: dict[str, Any] = {
        "total": users_total,
        "verified": await _count(session, select(func.count(User.id)).where(User.is_verified.is_(True))),
        "suspended": await _count(session, select(func.count(User.id)).where(User.is_active.is_(False))),
        "admins": await _count(session, select(func.count(User.id)).where(User.is_admin.is_(True))),
        "new_7d": await _count(session, select(func.count(User.id)).where(User.created_at >= week)),
        "new_30d": await _count(session, select(func.count(User.id)).where(User.created_at >= month)),
        "active_today": await _count(
            session, select(func.count(User.id)).where(User.last_login_at >= now - timedelta(days=1))
        ),
        "active_7d": await _count(session, select(func.count(User.id)).where(User.last_login_at >= week)),
        "active_30d": await _count(session, select(func.count(User.id)).where(User.last_login_at >= month)),
        "with_profile": await _count(session, select(func.count(Profile.user_id))),
        "google": await _count(session, select(func.count(User.id)).where(User.google_sub.is_not(None))),
        "alerts_on": await _count(
            session,
            select(func.count(User.id)).where(
                User.alert_email.is_(True), User.alert_frequency != "off", User.is_verified.is_(True)
            ),
        ),
        "by_kind": await _grouped(session, Profile.profile_kind),
        "by_org_type": await _grouped(session, Profile.org_type, Profile.profile_kind == "organization"),
        "by_locale": await _grouped(session, User.locale),
        "by_frequency": await _grouped(session, User.alert_frequency),
        "signups": await _daily(session, User.created_at, days),
    }
    users["by_kind"]["none"] = max(users_total - users["with_profile"], 0)

    open_filter = or_(Opportunity.deadline_at.is_(None), Opportunity.deadline_at >= now)
    by_source_rows = (
        await session.execute(
            select(Source.name, func.count(Opportunity.id))
            .join(Opportunity, Opportunity.source_id == Source.id)
            .where(Opportunity.created_at >= period)
            .group_by(Source.name)
            .order_by(func.count(Opportunity.id).desc())
        )
    ).all()
    opportunities = {
        "total": await _count(session, select(func.count(Opportunity.id))),
        "open": await _count(session, select(func.count(Opportunity.id)).where(open_filter)),
        "new_7d": await _count(
            session, select(func.count(Opportunity.id)).where(Opportunity.created_at >= week)
        ),
        "by_kind": await _grouped(session, Opportunity.kind, open_filter),
        "by_source": [{"name": name, "count": count} for name, count in by_source_rows],
        "collected": await _daily(session, Opportunity.created_at, days),
    }

    engagement = {
        "matches": await _count(session, select(func.count(Match.id))),
        "notified": await _count(session, select(func.count(Match.id)).where(Match.notified_at.is_not(None))),
        "seen": await _count(session, select(func.count(Match.id)).where(Match.seen_at.is_not(None))),
        "by_status": await _grouped(session, Match.status),
        "feedback": await _grouped(session, Match.feedback, Match.feedback.is_not(None)),
        "engaged_users": await _count(
            session, select(func.count(func.distinct(Match.user_id))).where(Match.status.in_(ENGAGED))
        ),
        "preparations": await _count(session, select(func.count(Preparation.id))),
        "vault_documents": await _count(session, select(func.count(VaultDocument.id))),
        "status_changes": await _daily(session, Match.updated_at, days, Match.status.in_(ENGAGED)),
    }

    runs = (await session.scalars(select(AgentRun).where(AgentRun.started_at >= period))).all()
    emails = sum(int((run.stats or {}).get("emails", 0)) for run in runs)
    reminders = sum(int((run.stats or {}).get("reminders", 0)) for run in runs)
    llm_row = (
        await session.execute(
            select(func.count(LlmCall.id), func.coalesce(func.sum(LlmCall.cost_usd), 0.0)).where(
                LlmCall.created_at >= period
            )
        )
    ).one()
    llm_by_purpose = (
        await session.execute(
            select(LlmCall.purpose, func.count(LlmCall.id), func.coalesce(func.sum(LlmCall.cost_usd), 0.0))
            .where(LlmCall.created_at >= period)
            .group_by(LlmCall.purpose)
            .order_by(func.sum(LlmCall.cost_usd).desc())
        )
    ).all()
    agent = {
        "runs": len(runs),
        "failed_runs": sum(1 for run in runs if run.status.value == "failed"),
        "emails": emails,
        "reminders": reminders,
        "llm_calls": int(llm_row[0]),
        "llm_cost_usd": round(float(llm_row[1]), 4),
        "llm_by_purpose": [
            {"purpose": purpose, "calls": calls, "cost_usd": round(float(cost), 4)}
            for purpose, calls, cost in llm_by_purpose
        ],
        "last_run_at": _iso(max((run.started_at for run in runs), default=None)),
    }

    money = {
        "donations_paid_xof": await _count(
            session,
            select(func.coalesce(func.sum(Donation.amount_xof), 0)).where(
                Donation.status == DonationStatus.paid
            ),
        ),
        "donations_count": await _count(
            session, select(func.count(Donation.id)).where(Donation.status == DonationStatus.paid)
        ),
        "pending_jobs": await _count(
            session,
            select(func.count(JobSubmission.id)).where(JobSubmission.status == SubmissionStatus.pending),
        ),
    }
    return {
        "days": days,
        "users": users,
        "opportunities": opportunities,
        "engagement": engagement,
        "agent": agent,
        "money": money,
    }


# --- Comptes ----------------------------------------------------------------------------------------

UserSort = Literal["created", "last_login", "email", "engagement"]
UserFilter = Literal["all", "verified", "unverified", "suspended", "admin", "no_profile", "inactive"]


def _user_query(q: str, kind: str, state: UserFilter) -> Any:
    matches = (
        select(
            Match.user_id.label("uid"),
            func.count(Match.id).label("matches"),
            func.count(Match.id).filter(Match.status.in_(ENGAGED)).label("engaged"),
            func.count(Match.id).filter(Match.feedback.is_not(None)).label("feedback"),
        )
        .group_by(Match.user_id)
        .subquery()
    )
    preps = (
        select(Preparation.user_id.label("uid"), func.count(Preparation.id).label("preparations"))
        .group_by(Preparation.user_id)
        .subquery()
    )
    vault = (
        select(VaultDocument.user_id.label("uid"), func.count(VaultDocument.id).label("documents"))
        .group_by(VaultDocument.user_id)
        .subquery()
    )
    stmt = (
        select(
            User,
            Profile,
            func.coalesce(matches.c.matches, 0).label("matches"),
            func.coalesce(matches.c.engaged, 0).label("engaged"),
            func.coalesce(matches.c.feedback, 0).label("feedback"),
            func.coalesce(preps.c.preparations, 0).label("preparations"),
            func.coalesce(vault.c.documents, 0).label("documents"),
        )
        .outerjoin(Profile, Profile.user_id == User.id)
        .outerjoin(matches, matches.c.uid == User.id)
        .outerjoin(preps, preps.c.uid == User.id)
        .outerjoin(vault, vault.c.uid == User.id)
    )
    if q.strip():
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(User.email).like(like),
                func.lower(User.full_name).like(like),
                func.lower(func.coalesce(Profile.organization_name, "")).like(like),
                func.lower(func.coalesce(Profile.job_title, "")).like(like),
            )
        )
    if kind == "none":
        stmt = stmt.where(Profile.user_id.is_(None))
    elif kind != "all":
        stmt = stmt.where(Profile.profile_kind == kind)
    filters: dict[str, Any] = {
        "verified": User.is_verified.is_(True),
        "unverified": User.is_verified.is_(False),
        "suspended": User.is_active.is_(False),
        "admin": User.is_admin.is_(True),
        "no_profile": Profile.user_id.is_(None),
        "inactive": or_(User.last_login_at.is_(None), User.last_login_at < utcnow() - timedelta(days=30)),
    }
    if state in filters:
        stmt = stmt.where(filters[state])
    return stmt


def _user_row(user: User, profile: Profile | None, counts: dict[str, int]) -> dict[str, Any]:
    auth = "google" if user.google_sub and not user.password_hash else "password"
    if user.google_sub and user.password_hash:
        auth = "both"
    return {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "locale": user.locale,
        "is_verified": user.is_verified,
        "is_admin": user.is_admin,
        "is_active": user.is_active,
        "auth": auth,
        "created_at": _iso(user.created_at),
        "last_login_at": _iso(user.last_login_at),
        "last_digest_at": _iso(user.last_digest_at),
        "alert_frequency": user.alert_frequency.value,
        "alert_email": user.alert_email,
        "profile": None
        if profile is None
        else {
            "kind": profile.profile_kind,
            "name": profile.organization_name,
            "org_type": profile.org_type,
            "job_title": profile.job_title,
            "sectors": profile.sectors,
            "countries": profile.countries,
        },
        **counts,
    }


@router.get("/users")
async def list_users(
    q: str = "",
    kind: Literal["all", "organization", "candidate", "recruiter", "none"] = "all",
    state: UserFilter = "all",
    sort: UserSort = "created",
    order: Literal["asc", "desc"] = "desc",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=5, le=200),
    session: AsyncSession = SessionDep,
) -> dict[str, Any]:
    stmt = _user_query(q, kind, state)
    total = await _count(session, select(func.count()).select_from(stmt.subquery()))
    rows = (
        await session.execute(_order(stmt, sort, order).offset((page - 1) * page_size).limit(page_size))
    ).all()
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            _user_row(
                user,
                profile,
                {
                    "matches": m,
                    "engaged": e,
                    "feedback": f,
                    "preparations": p,
                    "documents": d,
                },
            )
            for user, profile, m, e, f, p, d in rows
        ],
    }


def _order(stmt: Any, sort: UserSort, order: Literal["asc", "desc"]) -> Any:
    if sort == "engagement":
        key: Any = func.coalesce(stmt.selected_columns.engaged, 0)
    elif sort == "last_login":
        key = User.last_login_at
    elif sort == "email":
        key = User.email
    else:
        key = User.created_at
    key = key.desc().nulls_last() if order == "desc" else key.asc().nulls_first()
    return stmt.order_by(key, User.created_at.desc())


@router.get("/users.csv")
async def export_users(session: AsyncSession = SessionDep) -> Response:
    rows = (await session.execute(_order(_user_query("", "all", "all"), "created", "desc"))).all()
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";")
    writer.writerow(
        [
            "email",
            "nom",
            "langue",
            "type de profil",
            "structure / poste",
            "confirmé",
            "suspendu",
            "admin",
            "connexion",
            "inscrit le",
            "dernière connexion",
            "alertes",
            "offres proposées",
            "offres suivies",
            "préparations",
            "pièces au coffre",
        ]
    )
    for user, profile, matches, engaged, _feedback, preparations, documents in rows:
        writer.writerow(
            [
                user.email,
                user.full_name,
                user.locale,
                profile.profile_kind if profile else "",
                (profile.organization_name or profile.job_title) if profile else "",
                "oui" if user.is_verified else "non",
                "oui" if not user.is_active else "non",
                "oui" if user.is_admin else "non",
                "Google" if user.google_sub else "mot de passe",
                f"{user.created_at:%Y-%m-%d %H:%M}",
                f"{user.last_login_at:%Y-%m-%d %H:%M}" if user.last_login_at else "",
                user.alert_frequency.value if user.alert_email else "off",
                matches,
                engaged,
                preparations,
                documents,
            ]
        )
    filename = f"arah-comptes-{utcnow():%Y-%m-%d}.csv"
    return Response(
        "﻿" + buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def _get_user(session: AsyncSession, user_id: uuid.UUID) -> User:
    user = await session.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Compte introuvable.")
    return user


@router.get("/users/{user_id}")
async def user_detail(user_id: uuid.UUID, session: AsyncSession = SessionDep) -> dict[str, Any]:
    user = await _get_user(session, user_id)
    profile = await session.get(Profile, user.id)
    match_rows = (
        await session.execute(
            select(Match, Opportunity)
            .join(Opportunity, Opportunity.id == Match.opportunity_id)
            .where(Match.user_id == user.id)
            .order_by(
                case((Match.status.in_(ENGAGED), 0), else_=1),
                Match.updated_at.desc(),
            )
            .limit(60)
        )
    ).all()
    counts = await session.execute(
        select(
            func.count(Match.id),
            func.count(Match.id).filter(Match.status.in_(ENGAGED)),
            func.count(Match.id).filter(Match.feedback == Feedback.relevant),
            func.count(Match.id).filter(Match.feedback == Feedback.not_relevant),
            func.count(Match.id).filter(Match.notified_at.is_not(None)),
        ).where(Match.user_id == user.id)
    )
    total, engaged, liked, disliked, notified = counts.one()
    preparations = (
        await session.execute(
            select(Preparation, Opportunity.title)
            .join(Opportunity, Opportunity.id == Preparation.opportunity_id)
            .where(Preparation.user_id == user.id)
            .order_by(Preparation.updated_at.desc())
        )
    ).all()
    documents = (
        await session.scalars(
            select(VaultDocument)
            .where(VaultDocument.user_id == user.id)
            .order_by(VaultDocument.created_at.desc())
        )
    ).all()
    notifications = (
        await session.scalars(
            select(NotificationLog)
            .where(NotificationLog.user_id == user.id)
            .order_by(NotificationLog.created_at.desc())
            .limit(30)
        )
    ).all()
    llm = (
        await session.execute(
            select(func.count(LlmCall.id), func.coalesce(func.sum(LlmCall.cost_usd), 0.0)).where(
                LlmCall.user_id == user.id
            )
        )
    ).one()
    submissions = (
        await session.scalars(
            select(JobSubmission)
            .where(JobSubmission.user_id == user.id)
            .order_by(JobSubmission.created_at.desc())
        )
    ).all()
    row = _user_row(
        user,
        profile,
        {
            "matches": total,
            "engaged": engaged,
            "feedback": liked + disliked,
            "preparations": len(preparations),
            "documents": len(documents),
        },
    )
    row.update(
        {
            "alert_min_score": user.alert_min_score,
            "reminders_enabled": user.reminders_enabled,
            "whatsapp": bool(user.whatsapp_number),
            "liked": liked,
            "disliked": disliked,
            "notified": notified,
            "llm_calls": int(llm[0]),
            "llm_cost_usd": round(float(llm[1]), 4),
            "profile_detail": None
            if profile is None
            else {
                "kind": profile.profile_kind,
                "name": profile.organization_name,
                "org_type": profile.org_type,
                "job_title": profile.job_title,
                "description": profile.description,
                "sectors": profile.sectors,
                "skills": profile.skills,
                "countries": profile.countries,
                "keywords_include": profile.keywords_include,
                "keywords_exclude": profile.keywords_exclude,
                "opportunity_kinds": profile.opportunity_kinds,
                "contract_types": profile.contract_types,
                "experience_level": profile.experience_level,
                "remote_ok": profile.remote_ok,
                "budget_min": profile.budget_min,
                "budget_max": profile.budget_max,
                "team_size": profile.team_size,
                "updated_at": _iso(profile.updated_at),
            },
            "matches_list": [
                {
                    "id": str(match.id),
                    "opportunity_id": str(opp.id),
                    "title": opp.title,
                    "issuer": opp.issuer,
                    "kind": opp.kind.value,
                    "score": match.score,
                    "status": match.status.value,
                    "feedback": match.feedback.value if match.feedback else None,
                    "notified_at": _iso(match.notified_at),
                    "seen_at": _iso(match.seen_at),
                    "updated_at": _iso(match.updated_at),
                    "deadline_at": _iso(opp.deadline_at),
                }
                for match, opp in match_rows
            ],
            "preparations_list": [
                {
                    "opportunity_id": str(prep.opportunity_id),
                    "title": title,
                    "method": prep.method,
                    "validated_at": _iso(prep.validated_at),
                    "updated_at": _iso(prep.updated_at),
                }
                for prep, title in preparations
            ],
            "documents_list": [
                {"doc_type": doc.doc_type, "label": doc.label, "expires_on": _iso(doc.expires_on)}
                for doc in documents
            ],
            "notifications_list": [
                {"kind": n.kind, "channel": n.channel, "created_at": _iso(n.created_at)}
                for n in notifications
            ],
            "submissions_list": [
                {
                    "id": str(s.id),
                    "title": s.title,
                    "company": s.company,
                    "status": s.status.value,
                    "created_at": _iso(s.created_at),
                }
                for s in submissions
            ],
        }
    )
    return row


class UserPatch(BaseModel):
    is_verified: bool | None = None
    is_admin: bool | None = None
    is_active: bool | None = None


@router.patch("/users/{user_id}")
async def update_user(
    user_id: uuid.UUID,
    payload: UserPatch,
    me: User = Depends(admin_user),
    session: AsyncSession = SessionDep,
) -> dict[str, str]:
    user = await _get_user(session, user_id)
    if user.id == me.id and (payload.is_admin is False or payload.is_active is False):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail="Tu ne peux pas retirer tes propres droits ni suspendre ton compte.",
        )
    if payload.is_verified is not None:
        user.is_verified = payload.is_verified
    if payload.is_admin is not None:
        user.is_admin = payload.is_admin
    if payload.is_active is not None and payload.is_active != user.is_active:
        user.is_active = payload.is_active
        if not payload.is_active:
            # Déconnecte toutes les sessions ouvertes.
            user.session_version += 1
    await session.commit()
    return {"detail": "Compte mis à jour."}


@router.post("/users/{user_id}/resend-verification", status_code=202)
async def resend_verification(
    user_id: uuid.UUID, background: BackgroundTasks, session: AsyncSession = SessionDep
) -> dict[str, str]:
    user = await _get_user(session, user_id)
    if user.is_verified:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Cette adresse est déjà confirmée.")
    background.add_task(_send_verification, user)
    return {"detail": "E-mail de confirmation renvoyé."}


@router.delete("/users/{user_id}", status_code=204)
async def delete_user(
    user_id: uuid.UUID, me: User = Depends(admin_user), session: AsyncSession = SessionDep
) -> Response:
    user = await _get_user(session, user_id)
    if user.id == me.id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, detail="Supprime ton propre compte depuis tes réglages."
        )
    await session.execute(delete(User).where(User.id == user.id))
    await session.commit()
    return Response(status_code=204)


# --- Activité ---------------------------------------------------------------------------------------


@router.get("/activity")
async def activity(
    limit: int = Query(default=80, ge=10, le=300), session: AsyncSession = SessionDep
) -> list[dict]:
    """Fil des derniers événements : inscriptions, offres suivies, préparations, dons, veilles."""
    events: list[dict[str, Any]] = []
    for user in (await session.scalars(select(User).order_by(User.created_at.desc()).limit(limit))).all():
        events.append(
            {
                "at": _iso(user.created_at),
                "type": "signup",
                "user": {"id": str(user.id), "email": user.email, "name": user.full_name},
                "detail": "Google" if user.google_sub else "",
            }
        )
    status_rows = (
        await session.execute(
            select(Match, User.email, User.full_name, Opportunity.title, Opportunity.id)
            .join(User, User.id == Match.user_id)
            .join(Opportunity, Opportunity.id == Match.opportunity_id)
            .where(or_(Match.status.in_(ENGAGED), Match.feedback.is_not(None)))
            .order_by(Match.updated_at.desc())
            .limit(limit)
        )
    ).all()
    for match, email, name, title, opp_id in status_rows:
        events.append(
            {
                "at": _iso(match.updated_at),
                "type": "status" if match.status in ENGAGED else "feedback",
                "user": {"id": str(match.user_id), "email": email, "name": name},
                "status": match.status.value,
                "feedback": match.feedback.value if match.feedback else None,
                "opportunity": {"id": str(opp_id), "title": title},
            }
        )
    prep_rows = (
        await session.execute(
            select(Preparation, User.email, User.full_name, Opportunity.title)
            .join(User, User.id == Preparation.user_id)
            .join(Opportunity, Opportunity.id == Preparation.opportunity_id)
            .order_by(Preparation.created_at.desc())
            .limit(limit)
        )
    ).all()
    for prep, email, name, title in prep_rows:
        events.append(
            {
                "at": _iso(prep.created_at),
                "type": "preparation",
                "user": {"id": str(prep.user_id), "email": email, "name": name},
                "opportunity": {"id": str(prep.opportunity_id), "title": title},
                "detail": prep.method,
            }
        )
    for doc, email, name in (
        await session.execute(
            select(VaultDocument, User.email, User.full_name)
            .join(User, User.id == VaultDocument.user_id)
            .order_by(VaultDocument.created_at.desc())
            .limit(limit // 2)
        )
    ).all():
        events.append(
            {
                "at": _iso(doc.created_at),
                "type": "document",
                "user": {"id": str(doc.user_id), "email": email, "name": name},
                "detail": doc.doc_type,
            }
        )
    for sub in (
        await session.scalars(
            select(JobSubmission).order_by(JobSubmission.created_at.desc()).limit(limit // 2)
        )
    ).all():
        events.append(
            {
                "at": _iso(sub.created_at),
                "type": "job_post",
                "detail": f"{sub.title} · {sub.company}",
                "status": sub.status.value,
            }
        )
    for don in (
        await session.scalars(
            select(Donation)
            .where(Donation.status == DonationStatus.paid)
            .order_by(Donation.paid_at.desc())
            .limit(limit // 2)
        )
    ).all():
        events.append(
            {
                "at": _iso(don.paid_at or don.created_at),
                "type": "donation",
                "amount_xof": don.amount_xof,
                "detail": don.donor_name if don.is_public else "",
            }
        )
    for run in (
        await session.scalars(select(AgentRun).order_by(AgentRun.started_at.desc()).limit(limit // 2))
    ).all():
        events.append(
            {
                "at": _iso(run.finished_at or run.started_at),
                "type": "run",
                "status": run.status.value,
                "detail": run.kind,
                "stats": run.stats or {},
            }
        )
    events = [e for e in events if e["at"]]
    events.sort(key=lambda e: e["at"], reverse=True)
    return events[:limit]
