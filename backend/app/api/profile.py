from __future__ import annotations

import uuid
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.galaxies import profile_from_examples
from app.agent.pipeline import _candidate_opportunities, first_match_for_user
from app.agent.profile_extract import ProfileSuggestion, suggest_profile
from app.api.deps import SessionDep, verified_user
from app.core.documents import UnreadableDocument, document_text
from app.core.ratelimit import llm_limit
from app.llm.service import BudgetExceeded, get_llm
from app.models import AlertFrequency, Match, MatchStatus, Opportunity, Profile, User
from app.schemas import DescribeIn, ProfileIn, ProfileOut

router = APIRouter(prefix="/profile", tags=["profil"])


@router.get("", response_model=ProfileOut | None)
async def get_profile(user: User = Depends(verified_user)) -> Profile | None:
    return user.profile


@router.put("", response_model=ProfileOut)
async def save_profile(
    payload: ProfileIn,
    background: BackgroundTasks,
    user: User = Depends(verified_user),
    session: AsyncSession = SessionDep,
) -> Profile:
    if payload.budget_min and payload.budget_max and payload.budget_min > payload.budget_max:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Le montant minimum dépasse le maximum."
        )
    profile = user.profile
    if profile is None:
        profile = Profile(user_id=user.id)
        session.add(profile)
    becomes_recruiter = payload.profile_kind == "recruiter" and profile.profile_kind != "recruiter"
    for field, value in payload.model_dump().items():
        setattr(profile, field, value)
    if becomes_recruiter:
        # Plus d'opportunités à suivre : on retire celles que l'utilisateur n'a pas touchées, et les alertes.
        await session.execute(
            delete(Match).where(
                Match.user_id == user.id, Match.status == MatchStatus.new, Match.feedback.is_(None)
            )
        )
        user.alert_frequency = AlertFrequency.off
    await session.commit()
    await session.refresh(profile)
    if payload.profile_kind != "recruiter":
        background.add_task(first_match_for_user, user.id)
    return profile


@router.post("/suggest", response_model=ProfileSuggestion, dependencies=[Depends(llm_limit)])
async def suggest(
    payload: DescribeIn, user: User = Depends(verified_user), session: AsyncSession = SessionDep
) -> ProfileSuggestion:
    try:
        suggestion = await suggest_profile(
            session, get_llm(), payload.description, user_id=user.id, profile_kind=payload.profile_kind
        )
    except BudgetExceeded as exc:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)) from exc
    await session.commit()
    return suggestion


class FromGalaxiesIn(BaseModel):
    opportunity_ids: list[uuid.UUID] = Field(min_length=3, max_length=600)
    profile_kind: Literal["organization", "candidate"] = "organization"


@router.post("/from-galaxies", response_model=ProfileSuggestion)
async def from_galaxies(
    payload: FromGalaxiesIn, user: User = Depends(verified_user), session: AsyncSession = SessionDep
) -> ProfileSuggestion:
    """Premier profil construit à partir des galaxies choisies sur la carte, pour qui ne sait pas se décrire."""
    chosen = list(
        (await session.scalars(select(Opportunity).where(Opportunity.id.in_(payload.opportunity_ids)))).all()
    )
    if len(chosen) < 3:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Choisis au moins une galaxie un peu fournie."
        )
    corpus = await _candidate_opportunities(session, limit=900)
    return ProfileSuggestion(**profile_from_examples(chosen, corpus, payload.profile_kind)).sanitized()


MAX_CV_BYTES = 5 * 1024 * 1024


@router.post("/import", response_model=ProfileSuggestion, dependencies=[Depends(llm_limit)])
async def import_document(
    document: UploadFile = File(...),
    profile_kind: str = Form(default="candidate"),
    user: User = Depends(verified_user),
    session: AsyncSession = SessionDep,
) -> ProfileSuggestion:
    """Préremplit le profil à partir d'un CV ou d'un profil LinkedIn exporté en PDF.

    Le document est lu en mémoire puis oublié : seul le profil proposé est renvoyé.
    """
    content = await document.read(MAX_CV_BYTES + 1)
    if len(content) > MAX_CV_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, detail="Le fichier dépasse 5 Mo.")
    try:
        text = document_text(document.filename or "", content)
    except UnreadableDocument as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if len(text) < 80:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Aucun texte lisible dans ce document (c'est peut-être un scan). Décris ton parcours à la place.",
        )
    kind = profile_kind if profile_kind in {"candidate", "organization"} else "candidate"
    try:
        suggestion = await suggest_profile(
            session, get_llm(), text, user_id=user.id, profile_kind=kind, from_document=True
        )
    except BudgetExceeded as exc:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)) from exc
    await session.commit()
    return suggestion
