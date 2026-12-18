"""Coûts de l'IA pour l'administration : chaque appel, son coût réel et son usage."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import Date as SqlDate
from sqlalchemy import case, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import SessionDep, admin_user
from app.core.config import get_settings
from app.core.db import utcnow
from app.models import LlmCall, User

router = APIRouter(prefix="/admin", tags=["administration"], dependencies=[Depends(admin_user)])

Status = Literal["all", "ok", "failed", "estimated"]


def _filters(since: datetime, purpose: str, model: str, status: Status) -> list[Any]:
    where: list[Any] = [LlmCall.created_at >= since]
    if purpose:
        where.append(LlmCall.purpose == purpose)
    if model:
        where.append(LlmCall.model == model)
    if status == "ok":
        where.append(LlmCall.ok.is_(True))
    elif status == "failed":
        where.append(LlmCall.ok.is_(False))
    elif status == "estimated":
        where.append(LlmCall.cost_estimated.is_(True))
    return where


@router.get("/llm-costs")
async def llm_costs(
    days: int = Query(default=30, ge=1, le=365),
    purpose: str = Query(default="", max_length=40),
    model: str = Query(default="", max_length=120),
    status: Status = "all",
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = SessionDep,
) -> dict[str, Any]:
    rate = get_settings().usd_to_xof
    start = (utcnow() - timedelta(days=days - 1)).date()
    since = datetime.combine(start, datetime.min.time(), UTC)
    where = _filters(since, purpose, model, status)
    failed = func.sum(case((LlmCall.ok.is_(False), 1), else_=0))
    estimated = func.sum(case((LlmCall.cost_estimated.is_(True), 1), else_=0))
    cost = func.coalesce(func.sum(LlmCall.cost_usd), 0.0)

    t = (
        await session.execute(
            select(
                func.count(LlmCall.id),
                failed,
                estimated,
                cost,
                func.coalesce(func.sum(LlmCall.tokens_in), 0),
                func.coalesce(func.sum(LlmCall.tokens_out), 0),
                func.coalesce(func.avg(LlmCall.duration_ms), 0),
            ).where(*where)
        )
    ).one()
    calls_n = int(t[0])
    total_usd = float(t[3])

    day = cast(func.timezone("UTC", LlmCall.created_at), SqlDate)
    daily_rows = (
        await session.execute(select(day.label("day"), func.count(), cost).where(*where).group_by("day"))
    ).all()
    by_day = {row[0]: (int(row[1]), float(row[2])) for row in daily_rows}
    daily = []
    for i in range(days):
        d: date = start + timedelta(days=i)
        n, usd = by_day.get(d, (0, 0.0))
        daily.append(
            {"day": d.isoformat(), "calls": n, "cost_usd": round(usd, 6), "cost_xof": round(usd * rate)}
        )

    purpose_rows = (
        await session.execute(
            select(
                LlmCall.purpose,
                func.count(),
                failed,
                cost,
                func.coalesce(func.avg(LlmCall.duration_ms), 0),
                func.coalesce(func.avg(LlmCall.tokens_in + LlmCall.tokens_out), 0),
            )
            .where(*where)
            .group_by(LlmCall.purpose)
            .order_by(cost.desc())
        )
    ).all()
    model_rows = (
        await session.execute(
            select(LlmCall.model, func.count(), cost)
            .where(*where)
            .group_by(LlmCall.model)
            .order_by(cost.desc())
        )
    ).all()
    rows = (
        await session.execute(
            select(LlmCall, User.email)
            .outerjoin(User, User.id == LlmCall.user_id)
            .where(*where)
            .order_by(LlmCall.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    month_start = utcnow().date().replace(day=1)
    month_usd = float(
        await session.scalar(
            select(cost).where(LlmCall.created_at >= datetime.combine(month_start, datetime.min.time(), UTC))
        )
        or 0.0
    )
    return {
        "usd_to_xof": rate,
        "days": days,
        "totals": {
            "calls": calls_n,
            "failed": int(t[1] or 0),
            "estimated": int(t[2] or 0),
            "cost_usd": round(total_usd, 6),
            "cost_xof": round(total_usd * rate),
            "avg_cost_usd": round(total_usd / calls_n, 6) if calls_n else 0.0,
            "tokens_in": int(t[4]),
            "tokens_out": int(t[5]),
            "avg_ms": int(t[6] or 0),
        },
        "month": {"cost_usd": round(month_usd, 6), "cost_xof": round(month_usd * rate)},
        "daily": daily,
        "by_purpose": [
            {
                "purpose": p,
                "calls": int(n),
                "failed": int(f or 0),
                "cost_usd": round(float(c), 6),
                "cost_xof": round(float(c) * rate),
                "avg_cost_usd": round(float(c) / n, 6) if n else 0.0,
                "avg_ms": int(ms or 0),
                "avg_tokens": int(tok or 0),
            }
            for p, n, f, c, ms, tok in purpose_rows
        ],
        "by_model": [
            {"model": m, "calls": int(n), "cost_usd": round(float(c), 6), "cost_xof": round(float(c) * rate)}
            for m, n, c in model_rows
        ],
        "calls": [
            {
                "id": str(call.id),
                "created_at": call.created_at.isoformat(),
                "purpose": call.purpose,
                "provider": call.provider,
                "model": call.model,
                "tokens_in": call.tokens_in,
                "tokens_out": call.tokens_out,
                "cost_usd": round(call.cost_usd, 6),
                "cost_xof": round(call.cost_usd * rate, 1),
                "cost_estimated": call.cost_estimated,
                "generation_id": call.generation_id,
                "duration_ms": call.duration_ms,
                "ok": call.ok,
                "error": call.error[:300],
                "user_id": str(call.user_id) if call.user_id else None,
                "user_email": email,
                "run_id": str(call.run_id) if call.run_id else None,
            }
            for call, email in rows
        ],
        "filtered_calls": calls_n,
    }
