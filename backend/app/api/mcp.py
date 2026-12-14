"""Serveur MCP d'Arah! : les offres ouvertes, accessibles depuis un assistant (Claude, ChatGPT, Cursor, etc.).

Transport « Streamable HTTP » sans session (https://modelcontextprotocol.io) : chaque message JSON-RPC
arrive en POST sur /api/mcp et reçoit sa réponse en JSON. Le serveur est public et en lecture seule :
il ne donne accès qu'aux offres publiques, jamais aux comptes, profils ou documents des utilisateurs.
"""

from __future__ import annotations

import json
import math
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.observatory import market_overview
from app.api.deps import SessionDep
from app.api.opportunities import apply_filters
from app.core.config import get_settings
from app.core.db import utcnow
from app.core.ratelimit import RateLimit
from app.models import AgentRun, Opportunity, Source
from app.taxonomy import (
    CONTRACT_TYPES,
    COUNTRIES,
    OPPORTUNITY_KINDS,
    SECTOR_BY_SLUG,
    SECTORS,
    country_label,
    sector_label,
)

router = APIRouter(tags=["mcp"])

SERVER_VERSION = "1.0.0"
PROTOCOL_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")
MAX_RESULTS = 25

INSTRUCTIONS = (
    "Arah! is a free, open-source opportunity watch for West Africa (Senegal, Côte d'Ivoire, Mali, Burkina Faso, "
    "Guinea, Benin, Togo, Niger, Ghana, Nigeria and their neighbours). Its agent collects every morning calls for "
    "tenders, consultancies, grants, competitions, programmes and jobs from public sources. Use search_opportunities "
    "to find open opportunities, get_opportunity for the full notice, upcoming_deadlines for what closes soon and "
    "list_filters for the accepted values of kind, sector and country. Most notices are in French. Always give the "
    "user the link to the notice and remind them to check the original before applying."
)

_limit = RateLimit(times=120, seconds=60, scope="mcp")


# --- Outils --------------------------------------------------------------------------------------------------

_KIND_ENUM = list(OPPORTUNITY_KINDS)
_SECTOR_ENUM = [s.slug for s in SECTORS]
_COUNTRY_ENUM = [c.code for c in COUNTRIES]

TOOLS: list[dict[str, Any]] = [
    {
        "name": "search_opportunities",
        "title": "Rechercher des offres",
        "description": (
            "Search open opportunities (tenders, consultancies, grants, competitions, programmes, jobs) collected by "
            "Arah! in West Africa. All filters are optional. Returns the most recent matches first, or the closest "
            "deadlines first with sort='deadline'. Query words are matched in French and English text."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Free text, e.g. 'site web', 'solar', 'formation'.",
                },
                "kind": {"type": "string", "enum": _KIND_ENUM, "description": "Type of opportunity."},
                "sector": {
                    "type": "string",
                    "enum": _SECTOR_ENUM,
                    "description": "Sector slug (see list_filters).",
                },
                "country": {
                    "type": "string",
                    "enum": _COUNTRY_ENUM,
                    "description": "ISO 3166 alpha-2 code, e.g. SN, CI, ML. AO = West Africa (regional).",
                },
                "deadline_within_days": {"type": "integer", "minimum": 1, "maximum": 365},
                "remote": {"type": "boolean", "description": "Jobs only: remote positions."},
                "contract": {"type": "string", "enum": list(CONTRACT_TYPES), "description": "Jobs only."},
                "sort": {"type": "string", "enum": ["recent", "deadline"], "default": "recent"},
                "limit": {"type": "integer", "minimum": 1, "maximum": MAX_RESULTS, "default": 10},
                "page": {"type": "integer", "minimum": 1, "maximum": 50, "default": 1},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "get_opportunity",
        "title": "Lire une offre",
        "description": (
            "Full details of one opportunity: summary, full notice text, documents required, eligibility, budget, "
            "deadline, how to apply and links to the Arah! page and to the original notice."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "id": {"type": "string", "description": "Opportunity id returned by the other tools."}
            },
            "required": ["id"],
            "additionalProperties": False,
        },
    },
    {
        "name": "upcoming_deadlines",
        "title": "Dates limites proches",
        "description": "Open opportunities whose deadline falls within the next N days, closest first.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "days": {"type": "integer", "minimum": 1, "maximum": 90, "default": 14},
                "kind": {"type": "string", "enum": _KIND_ENUM},
                "sector": {"type": "string", "enum": _SECTOR_ENUM},
                "country": {"type": "string", "enum": _COUNTRY_ENUM},
                "limit": {"type": "integer", "minimum": 1, "maximum": MAX_RESULTS, "default": 15},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "list_filters",
        "title": "Valeurs des filtres",
        "description": "Accepted values (with French labels) for kind, sector, country and contract filters.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "market_overview",
        "title": "Aperçu du marché",
        "description": (
            "Market overview from the Arah! observatory: open opportunities and amounts at stake, breakdown by "
            "sector, country and type, most active funders and emerging keywords. Optionally for one sector."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {"sector": {"type": "string", "enum": _SECTOR_ENUM}},
            "additionalProperties": False,
        },
    },
    {
        "name": "sources_status",
        "title": "Sources suivies",
        "description": "Public sources watched by the agent, when each was last read and the latest agent run.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
]

for _tool in TOOLS:
    _tool["annotations"] = {
        "title": _tool["title"],
        "readOnlyHint": True,
        "destructiveHint": False,
        "idempotentHint": True,
        "openWorldHint": False,
    }


class ToolError(Exception):
    """Erreur montrée au modèle (mauvais argument, offre introuvable), pas une panne du serveur."""


def _iso(value: datetime | None) -> str | None:
    return value.astimezone(UTC).date().isoformat() if value else None


def _page_url(opp: Opportunity) -> str:
    return f"{get_settings().public_url.rstrip('/')}/offre/{opp.id}"


def _brief(opp: Opportunity, now: datetime) -> dict[str, Any]:
    days_left = math.ceil((opp.deadline_at - now).total_seconds() / 86_400) if opp.deadline_at else None
    item: dict[str, Any] = {
        "id": str(opp.id),
        "title": opp.title,
        "issuer": opp.issuer,
        "kind": opp.kind.value,
        "kind_label": OPPORTUNITY_KINDS.get(opp.kind.value, opp.kind.value),
        "country": opp.country,
        "country_label": country_label(opp.country) or None,
        "sectors": [sector_label(s) for s in opp.sectors],
        "deadline": _iso(opp.deadline_at),
        "days_left": days_left,
        "budget_xof": opp.budget_xof,
        "summary": opp.summary,
        "summary_translations": opp.summary_i18n or None,
        "arah_url": _page_url(opp),
        "source_url": opp.url or None,
    }
    if opp.kind.value == "job":
        item.update(
            contract=CONTRACT_TYPES.get(opp.contract_type or "", opp.contract_type),
            location=opp.location or None,
            remote=opp.remote,
        )
    return item


def _arg(args: dict[str, Any], name: str, allowed: list[str] | None = None) -> str | None:
    value = args.get(name)
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise ToolError(f"'{name}' must be a string.")
    if allowed is not None and value not in allowed:
        raise ToolError(f"Unknown {name} '{value}'. Call list_filters for accepted values.")
    return value


def _int(args: dict[str, Any], name: str, default: int, low: int, high: int) -> int:
    value = args.get(name, default)
    if isinstance(value, bool) or not isinstance(value, int | float):
        raise ToolError(f"'{name}' must be an integer.")
    return max(low, min(high, int(value)))


async def _search(session: AsyncSession, args: dict[str, Any]) -> dict[str, Any]:
    query_text = _arg(args, "query")
    limit = _int(args, "limit", 10, 1, MAX_RESULTS)
    page = _int(args, "page", 1, 1, 50)
    deadline = args.get("deadline_within_days")
    base = apply_filters(
        select(Opportunity).where(Opportunity.is_demo.is_(False)),
        q=query_text.strip()[:120] if query_text else None,
        sector=_arg(args, "sector", _SECTOR_ENUM),
        country=_arg(args, "country", _COUNTRY_ENUM),
        kind=_arg(args, "kind", _KIND_ENUM),
        contract=_arg(args, "contract", list(CONTRACT_TYPES)),
        remote=bool(args.get("remote")) or None,
        open_only=True,
        deadline_within=_int(args, "deadline_within_days", 30, 1, 365) if deadline is not None else None,
        budget_min=None,
    )
    total = await session.scalar(select(func.count()).select_from(base.subquery())) or 0
    if args.get("sort") == "deadline":
        base = base.order_by(Opportunity.deadline_at.asc().nulls_last(), Opportunity.created_at.desc())
    else:
        base = base.order_by(func.coalesce(Opportunity.published_at, Opportunity.created_at).desc())
    rows = (await session.scalars(base.offset((page - 1) * limit).limit(limit))).all()
    now = utcnow()
    return {
        "total": total,
        "page": page,
        "pages": max(1, math.ceil(total / limit)),
        "results": [_brief(o, now) for o in rows],
    }


async def _get(session: AsyncSession, args: dict[str, Any]) -> dict[str, Any]:
    raw = _arg(args, "id")
    try:
        opp_id = uuid.UUID(str(raw))
    except ValueError as exc:
        raise ToolError("'id' must be an opportunity id returned by search_opportunities.") from exc
    opp = await session.get(Opportunity, opp_id)
    if opp is None or opp.is_demo:
        raise ToolError("This opportunity does not exist or has been removed.")
    detail = _brief(opp, utcnow())
    detail.update(
        language=opp.language,
        published=_iso(opp.published_at),
        budget={"amount": opp.budget_amount, "currency": opp.budget_currency} if opp.budget_amount else None,
        documents_required=opp.documents_required,
        eligibility=opp.eligibility,
        keywords=opp.keywords,
        how_to_apply=opp.apply_info or None,
        full_text=(opp.description or "")[:8000],
        full_text_truncated=len(opp.description or "") > 8000,
    )
    return detail


async def _deadlines(session: AsyncSession, args: dict[str, Any]) -> dict[str, Any]:
    days = _int(args, "days", 14, 1, 90)
    limit = _int(args, "limit", 15, 1, MAX_RESULTS)
    base = apply_filters(
        select(Opportunity).where(Opportunity.is_demo.is_(False)),
        q=None,
        sector=_arg(args, "sector", _SECTOR_ENUM),
        country=_arg(args, "country", _COUNTRY_ENUM),
        kind=_arg(args, "kind", _KIND_ENUM),
        open_only=True,
        deadline_within=days,
        budget_min=None,
    ).order_by(Opportunity.deadline_at.asc())
    rows = (await session.scalars(base.limit(limit))).all()
    now = utcnow()
    return {"days": days, "results": [_brief(o, now) for o in rows]}


def _filters() -> dict[str, Any]:
    return {
        "kinds": [{"value": k, "label": v} for k, v in OPPORTUNITY_KINDS.items()],
        "sectors": [{"value": s.slug, "label": s.label} for s in SECTORS],
        "countries": [{"value": c.code, "label": c.label} for c in COUNTRIES],
        "contracts": [{"value": k, "label": v} for k, v in CONTRACT_TYPES.items()],
    }


async def _overview(session: AsyncSession, args: dict[str, Any]) -> dict[str, Any]:
    sector = _arg(args, "sector", _SECTOR_ENUM)
    data = await market_overview(session, sector)
    totals = dict(data.get("totals") or {})
    totals.pop("users", None)  # donnée interne, sans intérêt pour un assistant
    return {
        "sector": SECTOR_BY_SLUG[sector].label if sector else None,
        "totals": totals,
        "by_sector": data.get("by_sector", [])[:12],
        "by_country": data.get("by_country", [])[:12],
        "by_kind": data.get("by_kind", []),
        "top_issuers": data.get("top_issuers", [])[:10],
        "emerging_keywords": data.get("emerging_keywords", [])[:10],
        "monthly": data.get("monthly", []),
    }


async def _sources(session: AsyncSession) -> dict[str, Any]:
    sources = (
        await session.scalars(
            select(Source).where(Source.enabled.is_(True), Source.kind != "demo").order_by(Source.name)
        )
    ).all()
    run = await session.scalar(
        select(AgentRun).where(AgentRun.kind == "veille").order_by(AgentRun.started_at.desc()).limit(1)
    )
    return {
        "sources": [
            {
                "name": s.name,
                "url": s.url or None,
                "description": s.description,
                "last_read": s.last_run_at.isoformat(timespec="minutes") if s.last_run_at else None,
                "status": s.last_status or "not yet read",
                "last_found": s.last_found,
            }
            for s in sources
        ],
        "latest_run": {
            "started_at": run.started_at.isoformat(timespec="minutes"),
            "status": run.status.value,
            "stats": run.stats,
        }
        if run
        else None,
    }


async def call_tool(session: AsyncSession, name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "search_opportunities":
        return await _search(session, args)
    if name == "get_opportunity":
        return await _get(session, args)
    if name == "upcoming_deadlines":
        return await _deadlines(session, args)
    if name == "list_filters":
        return _filters()
    if name == "market_overview":
        return await _overview(session, args)
    if name == "sources_status":
        return await _sources(session)
    raise KeyError(name)


# --- Protocole JSON-RPC --------------------------------------------------------------------------------------


def _result(msg_id: Any, result: dict[str, Any]) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "result": result}


def _error(msg_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "error": {"code": code, "message": message}}


async def handle_message(session: AsyncSession, message: Any) -> dict[str, Any] | None:
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or "method" not in message:
        return _error(message.get("id") if isinstance(message, dict) else None, -32600, "Invalid Request")
    method = message["method"]
    msg_id = message.get("id")
    params = message.get("params") or {}
    if msg_id is None:  # notification (notifications/initialized, notifications/cancelled…) : pas de réponse
        return None
    if not isinstance(params, dict):
        return _error(msg_id, -32602, "Invalid params")

    if method == "initialize":
        asked = params.get("protocolVersion")
        return _result(
            msg_id,
            {
                "protocolVersion": asked if asked in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0],
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {
                    "name": "arah",
                    "title": "Arah! — veille d'opportunités en Afrique de l'Ouest",
                    "version": SERVER_VERSION,
                    "websiteUrl": get_settings().public_url,
                },
                "instructions": INSTRUCTIONS,
            },
        )
    if method == "ping":
        return _result(msg_id, {})
    if method == "tools/list":
        return _result(msg_id, {"tools": TOOLS})
    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        if not isinstance(name, str) or not isinstance(args, dict):
            return _error(msg_id, -32602, "Invalid params")
        try:
            data = await call_tool(session, name, args)
        except KeyError:
            return _error(msg_id, -32602, f"Unknown tool: {name}")
        except ToolError as exc:
            return _result(msg_id, {"content": [{"type": "text", "text": str(exc)}], "isError": True})
        text = json.dumps(data, ensure_ascii=False, indent=1, default=str)
        return _result(msg_id, {"content": [{"type": "text", "text": text}], "structuredContent": data})
    if method in ("resources/list", "prompts/list"):
        key = method.split("/")[0]
        return _result(msg_id, {key: []})
    return _error(msg_id, -32601, f"Method not found: {method}")


@router.post("/mcp", dependencies=[Depends(_limit)], include_in_schema=False)
async def mcp_endpoint(request: Request, session: AsyncSession = SessionDep) -> Response:
    try:
        payload = json.loads(await request.body())
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JSONResponse(_error(None, -32700, "Parse error"), status.HTTP_400_BAD_REQUEST)
    if isinstance(payload, list):  # lots de messages (versions 2025-03-26 et antérieures)
        replies = [r for r in [await handle_message(session, m) for m in payload] if r is not None]
        return JSONResponse(replies) if replies else Response(status_code=status.HTTP_202_ACCEPTED)
    reply = await handle_message(session, payload)
    if reply is None:
        return Response(status_code=status.HTTP_202_ACCEPTED)
    return JSONResponse(reply)


@router.get("/mcp", include_in_schema=False)
async def mcp_info() -> Response:
    # Pas de flux SSE côté serveur : un client MCP reçoit 405, un humain reçoit une explication.
    return JSONResponse(
        {
            "name": "Arah! MCP",
            "transport": "streamable-http",
            "url": f"{get_settings().public_url.rstrip('/')}/api/mcp",
            "tools": [t["name"] for t in TOOLS],
            "docs": f"{get_settings().public_url.rstrip('/')}/mcp",
        },
        status.HTTP_405_METHOD_NOT_ALLOWED,
        headers={"Allow": "POST"},
    )


@router.delete("/mcp", include_in_schema=False)
async def mcp_close() -> Response:
    return Response(status_code=status.HTTP_405_METHOD_NOT_ALLOWED, headers={"Allow": "POST"})
