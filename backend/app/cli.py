"""Commandes d'exploitation.

python -m app.cli run            lance la veille complète maintenant
python -m app.cli reminders      envoie les rappels du jour
python -m app.cli digest         envoie les résumés en attente (ignore la fréquence)
python -m app.cli llm-check      vérifie la connexion au fournisseur de modèles
python -m app.cli full-text      complète les annonces déjà en base dont le texte est tronqué
python -m app.cli refresh-briefs refait le résumé « En bref » des offres encore ouvertes (IA)
python -m app.cli sources-check  lit chaque source sans rien enregistrer et affiche ce qu'elle renvoie
python -m app.cli source list    affiche l'état de chaque source
python -m app.cli source off SLUG / source on SLUG   met une source en pause ou la relance
python -m app.cli make-admin EMAIL
python -m app.cli add-cost "VPS" 6500 [AAAA-MM]
"""

from __future__ import annotations

import argparse
import asyncio
from datetime import date

from sqlalchemy import func, select

from app.core.db import SessionLocal, engine
from app.core.logging import setup_logging


async def _run() -> None:
    from app.agent.pipeline import run_daily

    run = await run_daily("cli")
    if run is None:
        print("Une veille est déjà en cours.")
        return
    print(f"Veille terminée ({run.status.value}).")
    for step in run.steps:
        print(f"  [{step['agent']}] {step['message']}")


async def _reminders() -> None:
    from app.agent.pipeline import run_reminders

    run = await run_reminders("cli")
    print("Rappels envoyés." if run else "Une exécution est déjà en cours.")


async def _digest() -> None:
    from app.agent.pipeline import send_digests

    async with SessionLocal() as session:
        sent = await send_digests(session, force=True)
    print(f"{sent} résumé(s) envoyé(s).")


async def _llm_check() -> None:
    from app.llm.service import get_llm

    try:
        print(await get_llm().ping())
    except Exception as exc:
        print(f"Échec : {exc}")


async def _full_text(limit: int) -> None:
    import httpx

    from app.core.config import get_settings
    from app.core.text import html_to_text
    from app.models import Opportunity, Source
    from app.sources.fulltext import fetch_article_text, looks_truncated

    settings = get_settings()
    async with SessionLocal() as session:
        rows = (
            await session.scalars(
                select(Opportunity)
                .join(Source, Source.id == Opportunity.source_id)
                .where(Source.kind == "rss", Opportunity.url != "")
                .order_by(Opportunity.created_at.desc())
                .limit(limit)
            )
        ).all()
        updated = cleaned = 0
        async with httpx.AsyncClient(
            timeout=settings.source_timeout_seconds, follow_redirects=True
        ) as client:
            for opp in rows:
                current = html_to_text(opp.description)
                if current != opp.description:
                    opp.description = current
                    cleaned += 1
                if not looks_truncated(current):
                    continue
                full = await fetch_article_text(client, opp.url)
                if len(full) > len(current):
                    opp.description = full[:60_000]
                    updated += 1
                    if updated % 20 == 0:
                        await session.commit()
        await session.commit()
    print(f"{len(rows)} annonce(s) vérifiée(s) : {updated} complétée(s), {cleaned} nettoyée(s).")


async def _sources_check(only: str | None) -> None:
    import logging

    import httpx

    from app.core.config import get_settings
    from app.sources import DEFAULT_SOURCES, get_adapter
    from app.taxonomy import country_label

    logging.getLogger("app.sources").setLevel(logging.WARNING)
    settings = get_settings()
    specs = [s for s in DEFAULT_SOURCES if not only or s["slug"] == only]
    if only and not specs:
        print(f"Aucune source « {only} ». Slugs : {', '.join(s['slug'] for s in DEFAULT_SOURCES)}")
        return
    ok = 0
    async with httpx.AsyncClient(timeout=settings.source_timeout_seconds, follow_redirects=True) as client:
        for spec in specs:
            required = spec.get("requires_setting")
            if required and not getattr(settings, required, None):
                print(f"-  {spec['name']} : désactivée ({required.upper()} manquant)")
                continue
            adapter = get_adapter(spec["kind"])
            if adapter is None:
                print(f"✗  {spec['name']} : type inconnu ({spec['kind']})")
                continue
            try:
                items = await adapter.fetch(client, spec["url"], dict(spec.get("config") or {}))
            except Exception as exc:
                print(f"✗  {spec['name']} : {exc.__class__.__name__} {str(exc)[:160]}")
                continue
            ok += 1
            print(f"✓  {spec['name']} : {len(items)} offre(s)")
            for item in items[:3]:
                where = country_label(item.country) if item.country else "pays non précisé"
                print(f"     · {item.title[:90]} ({where}, {item.language})")
    print(f"\n{ok}/{len(specs)} source(s) joignable(s).")


async def _source(action: str, slug: str | None) -> None:
    from app.models import Source

    async with SessionLocal() as session:
        if action == "list":
            sources = (
                await session.scalars(select(Source).where(Source.kind != "demo").order_by(Source.name))
            ).all()
            for s in sources:
                state = "active" if s.enabled else "en pause"
                print(f"{s.slug:32} {state:9} {s.last_status:8} {s.last_found:>4} offre(s)  {s.name}")
            return
        if not slug:
            print("Précise le slug de la source, par exemple : source off afri-carrieres")
            return
        source = await session.scalar(select(Source).where(Source.slug == slug))
        if source is None:
            print(f"Aucune source « {slug} ». Lance « source list » pour voir les slugs.")
            return
        source.enabled = action == "on"
        await session.commit()
    print(f"{source.name} : {'active' if action == 'on' else 'en pause'}.")


async def _make_admin(email: str) -> None:
    from app.models import User

    async with SessionLocal() as session:
        user = await session.scalar(select(User).where(func.lower(User.email) == email.lower()))
        if user is None:
            print("Aucun compte avec cette adresse. Inscris-toi d'abord sur le site.")
            return
        user.is_admin = True
        user.is_verified = True
        await session.commit()
    print(f"{email} est maintenant administrateur.")


async def _add_cost(label: str, amount: int, month: str | None) -> None:
    from app.models import LedgerEntry, LedgerKind

    day = date.fromisoformat(f"{month}-01") if month else date.today().replace(day=1)
    async with SessionLocal() as session:
        session.add(LedgerEntry(month=day, kind=LedgerKind.cost, label=label, amount_xof=amount))
        await session.commit()
    print(f"Coût ajouté : {label} · {amount} F CFA ({day:%m/%Y}).")


async def _refresh_briefs(limit: int) -> None:
    from sqlalchemy import or_

    from app.agent.enrich import enrich_with_llm
    from app.core.db import utcnow
    from app.llm.service import BudgetExceeded, get_llm
    from app.models import Opportunity

    llm = get_llm()
    if not llm.enabled:
        print("Aucun fournisseur d'IA configuré : rien à faire.")
        return
    async with SessionLocal() as session:
        rows = (
            await session.scalars(
                select(Opportunity)
                .where(
                    Opportunity.apply_steps == [],
                    Opportunity.is_demo.is_(False),
                    or_(Opportunity.deadline_at.is_(None), Opportunity.deadline_at >= utcnow()),
                )
                .order_by(Opportunity.deadline_at.asc().nulls_last(), Opportunity.created_at.desc())
                .limit(limit)
            )
        ).all()
        done = failures = 0
        for opp in rows:
            try:
                ok = await enrich_with_llm(session, llm, opp)
            except BudgetExceeded:
                print("Plafond quotidien de dépenses IA atteint : relance la commande demain.")
                break
            if ok:
                done += 1
                failures = 0
                if done % 10 == 0:
                    await session.commit()
            else:
                failures += 1
                # Plusieurs échecs d'affilée : crédits épuisés ou fournisseur en panne, inutile d'insister.
                if failures >= 5:
                    print("5 échecs d'affilée : vérifie tes crédits chez le fournisseur d'IA, puis relance.")
                    break
                await asyncio.sleep(2)
        await session.commit()
    print(f"{done} résumé(s) refait(s) sur {len(rows)} offre(s) ouverte(s).")


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="Commandes d'Arah!")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("run")
    sub.add_parser("reminders")
    sub.add_parser("digest")
    sub.add_parser("llm-check")
    full = sub.add_parser("full-text")
    full.add_argument("--limit", type=int, default=500)
    briefs = sub.add_parser("refresh-briefs")
    briefs.add_argument("--limit", type=int, default=200)
    check = sub.add_parser("sources-check")
    check.add_argument("slug", nargs="?")
    source = sub.add_parser("source")
    source.add_argument("action", choices=["on", "off", "list"])
    source.add_argument("slug", nargs="?")
    admin = sub.add_parser("make-admin")
    admin.add_argument("email")
    cost = sub.add_parser("add-cost")
    cost.add_argument("label")
    cost.add_argument("amount", type=int)
    cost.add_argument("month", nargs="?")
    args = parser.parse_args()
    setup_logging()

    async def dispatch() -> None:
        try:
            if args.command == "run":
                await _run()
            elif args.command == "reminders":
                await _reminders()
            elif args.command == "digest":
                await _digest()
            elif args.command == "llm-check":
                await _llm_check()
            elif args.command == "full-text":
                await _full_text(args.limit)
            elif args.command == "refresh-briefs":
                await _refresh_briefs(args.limit)
            elif args.command == "sources-check":
                await _sources_check(args.slug)
            elif args.command == "source":
                await _source(args.action, args.slug)
            elif args.command == "make-admin":
                await _make_admin(args.email)
            elif args.command == "add-cost":
                await _add_cost(args.label, args.amount, args.month)
        finally:
            await engine.dispose()

    asyncio.run(dispatch())


if __name__ == "__main__":
    main()
