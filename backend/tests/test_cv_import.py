import io
import zipfile

from httpx import AsyncClient

from app.agent.enrich import EnrichmentOut, apply_llm
from app.core.documents import UnreadableDocument, document_text
from app.models import Opportunity
from tests.test_api import register

CV = (
    "Awa Ndiaye\nComptable confirmée\nawa@example.com · +221 77 000 00 00\n\n"
    "Expérience\n2021-2025 : Comptable, Cabinet Diallo & Associés, Dakar. Déclarations fiscales, OHADA, Sage.\n"
    "2019-2021 : Assistante comptable, PME de distribution, Thiès.\n\n"
    "Compétences : comptabilité OHADA, fiscalité, Sage, Excel, audit interne.\n"
    "Recherche : CDI ou CDD au Sénégal, ouverte au télétravail."
)


def docx(text: str) -> bytes:
    paragraphs = "".join(f"<w:p><w:r><w:t>{line}</w:t></w:r></w:p>" for line in text.splitlines())
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr(
            "word/document.xml",
            f'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{paragraphs}</w:body></w:document>',
        )
    return buffer.getvalue()


def test_reads_word_and_text_documents():
    assert "Comptable confirmée" in document_text("cv.docx", docx(CV))
    assert document_text("cv.txt", CV.encode()) == CV
    try:
        document_text("photo.png", b"\x89PNG....")
    except UnreadableDocument:
        pass
    else:
        raise AssertionError("un PNG ne doit pas être accepté")


async def test_import_prefills_a_candidate_profile(client: AsyncClient):
    await register(client, "cv-import@example.com")
    res = await client.post(
        "/api/profile/import",
        files={
            "document": (
                "cv.docx",
                docx(CV),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
        data={"profile_kind": "candidate"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["profile_kind"] == "candidate"
    assert body["description"].startswith("Awa Ndiaye")
    assert "SN" in body["countries"]


async def test_import_rejects_empty_or_unknown_files(client: AsyncClient):
    await register(client, "cv-import-2@example.com")
    empty = await client.post("/api/profile/import", files={"document": ("cv.txt", b"Bonjour", "text/plain")})
    assert empty.status_code == 422
    image = await client.post("/api/profile/import", files={"document": ("cv.png", b"\x89PNG", "image/png")})
    assert image.status_code == 400


def test_brief_keeps_steps_and_translations():
    opp = Opportunity(title="Appel à projets", description="…", summary="", sectors=[], keywords=[])
    data = EnrichmentOut(
        summary="Subvention pour les jeunes entreprises agricoles du Sénégal.",
        eligibility=["Entreprise de moins de 3 ans", "Siège au Sénégal"],
        eligibility_en=["Company under 3 years old", "Based in Senegal"],
        apply_steps=["Créer un compte sur le portail", "Déposer le dossier avant la date limite"],
        apply_steps_en=["Create an account on the portal", "Submit the file before the deadline"],
    )
    apply_llm(opp, data, "test")
    assert opp.apply_steps == ["Créer un compte sur le portail", "Déposer le dossier avant la date limite"]
    assert opp.brief_i18n["en"]["steps"][0] == "Create an account on the portal"
    assert "es" not in opp.brief_i18n


def test_enrichment_accepts_paragraphs_instead_of_lists():
    from app.agent.enrich import EnrichmentOut

    data = EnrichmentOut.model_validate(
        {
            "eligibility": "Jeunes diplômés. Basé à Dakar ou à Abidjan.",
            "apply_steps": "- Créer un compte\n- Envoyer le dossier",
            "eligibility_en": None,
        }
    )
    assert data.eligibility == ["Jeunes diplômés.", "Basé à Dakar ou à Abidjan."]
    assert data.apply_steps == ["Créer un compte", "Envoyer le dossier"]
    assert data.eligibility_en == []
