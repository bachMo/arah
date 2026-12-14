from datetime import timedelta

from httpx import AsyncClient

from app.core.db import SessionLocal, utcnow
from app.models import Opportunity, OpportunityKind, Source


async def _rpc(client: AsyncClient, method: str, params: dict | None = None, msg_id: int = 1) -> dict:
    body = {"jsonrpc": "2.0", "id": msg_id, "method": method}
    if params is not None:
        body["params"] = params
    response = await client.post("/api/mcp", json=body, headers={"X-Arah-Client": ""})
    assert response.status_code == 200, response.text
    return response.json()


async def _seed() -> str:
    async with SessionLocal() as session:
        source = Source(
            slug="mcp-test", name="Test MCP", kind="rss", url="https://exemple.org/feed", config={}
        )
        session.add(source)
        await session.flush()
        now = utcnow()
        real = Opportunity(
            source_id=source.id,
            external_id="mcp-1",
            content_hash="mcp-1",
            title="Création d'une plateforme web pour une coopérative solaire",
            issuer="Agence solaire du Sénégal",
            country="SN",
            kind=OpportunityKind.tender,
            sectors=["numerique", "energie"],
            description="Avis d'appel d'offres pour la conception d'une plateforme web. Date limite : dans 5 jours.",
            summary="Plateforme web de suivi des installations solaires.",
            deadline_at=now + timedelta(days=5),
            published_at=now,
            documents_required=["NINEA"],
            enriched_at=now,
        )
        demo = Opportunity(
            source_id=source.id,
            external_id="mcp-2",
            content_hash="mcp-2",
            title="Plateforme web de démonstration solaire",
            issuer="Démo",
            country="SN",
            kind=OpportunityKind.tender,
            description="Démo",
            deadline_at=now + timedelta(days=5),
            is_demo=True,
            enriched_at=now,
        )
        session.add_all([real, demo])
        await session.commit()
        return str(real.id)


async def test_mcp_handshake_and_tools(client: AsyncClient):
    init = await _rpc(client, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}})
    assert init["result"]["protocolVersion"] == "2025-06-18"
    assert init["result"]["capabilities"] == {"tools": {"listChanged": False}}
    old = await _rpc(client, "initialize", {"protocolVersion": "1999-01-01"})
    assert old["result"]["protocolVersion"] == "2025-06-18"

    notified = await client.post("/api/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"})
    assert notified.status_code == 202

    tools = (await _rpc(client, "tools/list"))["result"]["tools"]
    names = {t["name"] for t in tools}
    assert {"search_opportunities", "get_opportunity", "upcoming_deadlines", "list_filters"} <= names
    assert all(t["annotations"]["readOnlyHint"] for t in tools)
    assert (await _rpc(client, "ping"))["result"] == {}
    assert (await _rpc(client, "nope"))["error"]["code"] == -32601


async def test_mcp_search_and_read_hide_demo_offers(client: AsyncClient):
    opp_id = await _seed()
    found = await _rpc(
        client,
        "tools/call",
        {
            "name": "search_opportunities",
            "arguments": {"query": "plateforme", "country": "SN", "kind": "tender"},
        },
    )
    data = found["result"]["structuredContent"]
    ids = [r["id"] for r in data["results"]]
    assert opp_id in ids
    assert all(r["title"] != "Plateforme web de démonstration solaire" for r in data["results"])
    first = next(r for r in data["results"] if r["id"] == opp_id)
    assert first["arah_url"].endswith(f"/offre/{opp_id}")
    assert first["days_left"] in (5, 6)

    soon = await _rpc(client, "tools/call", {"name": "upcoming_deadlines", "arguments": {"days": 7}})
    assert opp_id in [r["id"] for r in soon["result"]["structuredContent"]["results"]]

    detail = await _rpc(client, "tools/call", {"name": "get_opportunity", "arguments": {"id": opp_id}})
    assert detail["result"]["structuredContent"]["documents_required"] == ["NINEA"]
    assert "plateforme web" in detail["result"]["content"][0]["text"]


async def test_mcp_tool_errors_are_reported_to_the_model(client: AsyncClient):
    bad = await _rpc(client, "tools/call", {"name": "search_opportunities", "arguments": {"country": "XX"}})
    assert bad["result"]["isError"] is True
    missing = await _rpc(
        client,
        "tools/call",
        {"name": "get_opportunity", "arguments": {"id": "00000000-0000-0000-0000-000000000000"}},
    )
    assert missing["result"]["isError"] is True
    unknown = await _rpc(client, "tools/call", {"name": "delete_everything", "arguments": {}})
    assert unknown["error"]["code"] == -32602

    filters = await _rpc(client, "tools/call", {"name": "list_filters", "arguments": {}})
    assert any(c["value"] == "SN" for c in filters["result"]["structuredContent"]["countries"])
    status = await _rpc(client, "tools/call", {"name": "sources_status", "arguments": {}})
    assert "sources" in status["result"]["structuredContent"]
    overview = await _rpc(client, "tools/call", {"name": "market_overview", "arguments": {}})
    assert "totals" in overview["result"]["structuredContent"]


async def test_mcp_transport_edges(client: AsyncClient):
    assert (await client.get("/api/mcp")).status_code == 405
    broken = await client.post("/api/mcp", content=b"{not json", headers={"content-type": "application/json"})
    assert broken.status_code == 400
    assert broken.json()["error"]["code"] == -32700
    batch = await client.post(
        "/api/mcp",
        json=[{"jsonrpc": "2.0", "id": 1, "method": "ping"}, {"jsonrpc": "2.0", "method": "notifications/x"}],
    )
    assert batch.json() == [{"jsonrpc": "2.0", "id": 1, "result": {}}]
