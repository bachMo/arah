from httpx import AsyncClient

from app.core.text import html_to_text
from app.sources.worldbank import WorldBankAdapter


def test_html_to_text_keeps_paragraphs_lists_and_headings():
    html = (
        "<p><strong>Closing Date:</strong> 15 January 2027</p>"
        "<h3>Scope of services</h3>"
        "<ul><li><p>Prepare budgets</p></li><li>Monitor execution</li></ul>"
        "<p>Forum&#8217;s award<br>Second line</p>"
    )
    assert html_to_text(html) == (
        "Closing Date: 15 January 2027\n\n## Scope of services\n\n• Prepare budgets\n• Monitor execution\n\n"
        "Forum’s award\nSecond line"
    )


def test_html_to_text_converts_markdown():
    text = html_to_text(
        "### How to apply\n\nSend your **CV** to [this form](https://example.org/apply)\n- one\n- two"
    )
    assert text == "## How to apply\n\nSend your CV to this form (https://example.org/apply)\n• one\n• two"


def test_world_bank_notice_keeps_structure():
    notice = {
        "id": "OP00001",
        "notice_type": "Request for Expression of Interest",
        "project_ctry_name": "Senegal",
        "project_name": "Projet énergie",
        "procurement_method_name": "Individual Consultant Selection",
        "bid_reference_no": "SN-123",
        "bid_description": "Recrutement d'un consultant",
        "notice_text": "<p>OBJECTIVES</p><p>The consultant will help.</p>",
    }
    item = WorldBankAdapter()._convert(notice, {"senegal"})
    assert item is not None
    assert item.description.startswith(
        "Projet : Projet énergie\nMéthode : Individual Consultant Selection\nRéférence : SN-123\n\nOBJECTIVES"
    )


async def test_validation_errors_are_in_french(client: AsyncClient):
    missing = await client.get("/api/opportunities/pas-un-identifiant")
    assert missing.status_code == 404 and "n'existe pas" in missing.json()["detail"]
    bad_token = await client.post("/api/auth/verify", json={"token": "x"})
    assert bad_token.status_code == 422 and "lien n'est pas valide" in bad_token.json()["detail"]
