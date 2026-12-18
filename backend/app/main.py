from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.agent.pipeline import ensure_sources
from app.api import (
    account,
    admin,
    admin_llm,
    admin_users,
    auth,
    galaxies,
    jobs,
    mcp,
    opportunities,
    prepare,
    profile,
    public,
    radar,
    transparency,
)
from app.core.config import get_settings
from app.core.db import SessionLocal, engine
from app.core.logging import setup_logging
from app.core.security import CSRF_HEADER, SESSION_COOKIE

log = logging.getLogger("arah")
CSRF_EXEMPT = {
    "/api/donations/ipn",
    "/api/donations/paydunya/ipn",
    "/api/alerts/unsubscribe",
    "/api/mcp",
}


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    setup_logging()
    settings = get_settings()
    async with SessionLocal() as session:
        await ensure_sources(session)
    scheduler = None
    if settings.scheduler_enabled:
        from app.scheduler import build_scheduler

        scheduler = build_scheduler()
        scheduler.start()
    log.info(
        "%s démarré (%s) · IA : %s",
        settings.app_name,
        settings.environment,
        f"{settings.llm_provider} / {settings.model_fast}"
        if settings.llm_enabled
        else "désactivée (mode règles)",
    )
    yield
    if scheduler:
        scheduler.shutdown(wait=False)
    await engine.dispose()


def french_validation_message(err: dict[str, Any], field: str) -> str:
    """Messages de validation en français, lisibles par tout le monde."""
    kind = str(err.get("type", ""))
    ctx = err.get("ctx") or {}
    message = str(err.get("msg", ""))
    if field.split(".")[-1] == "token":
        return "Ce lien n'est pas valide ou a expiré. Demande-en un nouveau."
    if "email" in message.lower() and kind.startswith("value_error"):
        return "Adresse e-mail invalide."
    if kind == "value_error":
        return message.removeprefix("Value error, ") or "Valeur invalide."
    if kind == "missing":
        return "Ce champ est obligatoire."
    if kind == "string_too_short":
        return f"Trop court : au moins {ctx.get('min_length', 1)} caractères."
    if kind == "string_too_long":
        return f"Trop long : au plus {ctx.get('max_length')} caractères."
    if kind in ("int_parsing", "float_parsing", "int_type", "float_type", "decimal_parsing"):
        return "Un nombre est attendu."
    if kind in ("greater_than", "greater_than_equal"):
        return "Valeur trop petite."
    if kind in ("less_than", "less_than_equal"):
        return "Valeur trop grande."
    if kind in ("enum", "literal_error"):
        return "Valeur non autorisée."
    if kind.startswith("uuid"):
        return "Identifiant invalide."
    if kind.startswith(("date", "datetime")):
        return "Date invalide."
    if kind in ("too_long",):
        return "Trop d'éléments."
    if kind in ("json_invalid", "model_attributes_type", "dict_type"):
        return "Requête invalide."
    return "Valeur invalide."


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=f"{settings.app_name} API",
        version="0.1.0",
        description="API de la plateforme open source de veille d'appels d'offres et de financements.",
        lifespan=lifespan,
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )

    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "Authorization", CSRF_HEADER],
    )

    @app.middleware("http")
    async def security(request: Request, call_next):
        # Protection CSRF : toute écriture authentifiée par cookie doit venir du site (en-tête personnalisé).
        if (
            request.method in {"POST", "PUT", "PATCH", "DELETE"}
            and request.url.path.startswith("/api/")
            and request.url.path not in CSRF_EXEMPT
            and SESSION_COOKIE in request.cookies
            and not request.headers.get("authorization")
            and request.headers.get(CSRF_HEADER) != "web"
        ):
            return JSONResponse(
                {"detail": "Requête refusée (en-tête de sécurité manquant)."}, status.HTTP_403_FORBIDDEN
            )
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if settings.is_production:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        raw = exc.errors()
        # Un identifiant mal formé dans l'adresse (lien tronqué, copié à moitié) : c'est une page introuvable.
        if any(err.get("loc", ("",))[0] == "path" for err in raw):
            return JSONResponse(
                {"detail": "Cette page n'existe pas ou plus. Le lien est peut-être incomplet."},
                status.HTTP_404_NOT_FOUND,
            )
        errors = []
        for err in raw:
            field = ".".join(str(p) for p in err.get("loc", []) if p not in ("body", "query", "path"))
            errors.append({"field": field, "message": french_validation_message(err, field)})
        first = errors[0]["message"] if errors else "Données invalides."
        return JSONResponse({"detail": first, "errors": errors}, status.HTTP_422_UNPROCESSABLE_CONTENT)

    for module in (
        public,
        auth,
        profile,
        opportunities,
        radar,
        prepare,
        account,
        transparency,
        admin,
        admin_users,
        admin_llm,
        jobs,
        mcp,
        galaxies,
    ):
        app.include_router(module.router, prefix="/api")
    return app


app = create_app()
