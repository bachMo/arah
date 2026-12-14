import httpx
import pytest

from app.sources import DEFAULT_SOURCES, get_adapter
from app.sources.rss import RssAdapter


def _rss(items: str, title: str = "Flux") -> str:
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>{title}</title><link>https://exemple.org</link>
<description>test</description>{items}</channel></rss>"""


def _item(guid: str, title: str, description: str = "", extra: str = "") -> str:
    return (
        f"<item><title>{title}</title><link>https://exemple.org/{guid}</link><guid>{guid}</guid>"
        f"<pubDate>Mon, 14 Dec 2026 10:00:00 +0000</pubDate><description>{description}</description>{extra}</item>"
    )


def _client(routes: dict[str, str]) -> httpx.AsyncClient:
    def handler(request: httpx.Request) -> httpx.Response:
        body = routes.get(str(request.url))
        if body is None:
            return httpx.Response(404)
        return httpx.Response(200, text=body, headers={"content-type": "application/rss+xml"})

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


AFDB = _rss(
    _item(
        "1", "AMI - Bénin - Expert en genre - PRODEFILAV", "Le Gouvernement du Bénin a reçu un financement..."
    )
    + _item("2", "EOI - Kenya - Consultancy for a GIS lab", "The Government of Kenya intends to apply...")
    + _item("3", "Invitation to Bid for Supply of Licenses", "The Bank invites bids for licences.")
)


async def test_west_africa_filter_keeps_only_west_african_items():
    adapter = RssAdapter()
    async with _client({"https://afdb.test/feed": AFDB}) as client:
        items = await adapter.fetch(
            client, "https://afdb.test/feed", {"region": "west_africa", "language": "auto"}
        )
    assert [i.external_id for i in items] == ["1"]
    assert items[0].country == "BJ"
    assert items[0].language == "fr"


async def test_west_africa_filter_can_keep_items_without_country():
    adapter = RssAdapter()
    async with _client({"https://afdb.test/feed": AFDB}) as client:
        items = await adapter.fetch(
            client,
            "https://afdb.test/feed",
            {"region": "west_africa", "keep_unlocated": True, "language": "auto"},
        )
    assert [i.external_id for i in items] == ["1", "3"]
    assert items[1].language == "en"


async def test_several_feeds_survive_one_failure_and_skip_duplicates():
    feed_a = _rss(_item("a", "Grant for NGOs in Senegal") + _item("b", "Fellowship 2027"))
    feed_b = _rss(_item("b", "Fellowship 2027") + _item("c", "Call for proposals in Mali"))
    config = {"urls": ["https://f.test/a", "https://f.test/missing", "https://f.test/b"], "kind": "grant"}
    async with _client({"https://f.test/a": feed_a, "https://f.test/b": feed_b}) as client:
        items = await RssAdapter().fetch(client, "", config)
    assert [i.external_id for i in items] == ["a", "b", "c"]
    assert all(i.kind == "grant" for i in items)


async def test_all_feeds_down_is_an_error():
    async with _client({}) as client:
        with pytest.raises(RuntimeError):
            await RssAdapter().fetch(client, "https://f.test/x", {})


async def test_remote_jobs_keep_worldwide_offers_only():
    feed = _rss(
        _item(
            "1", "Acme: Backend Developer", "Join us from anywhere.", "<region>Anywhere in the World</region>"
        )
        + _item("2", "Omni: US ONLY! Customer Service", "Remote", "<region>Anywhere in the World</region>")
        + _item("3", "Beta: Designer", "Remote role", "<region>USA Only</region>")
    )
    config = {
        "kind": "job",
        "remote": True,
        "field_contains": {"region": ["anywhere"]},
        "exclude_terms": ["us only"],
    }
    async with _client({"https://wwr.test/rss": feed}) as client:
        items = await RssAdapter().fetch(client, "https://wwr.test/rss", config)
    assert [i.external_id for i in items] == ["1"]
    assert items[0].remote is True


def test_default_sources_are_well_formed():
    slugs = [s["slug"] for s in DEFAULT_SOURCES]
    assert len(slugs) == len(set(slugs))
    for spec in DEFAULT_SOURCES:
        assert get_adapter(spec["kind"]) is not None, spec["slug"]
        assert spec["url"].startswith("https://"), spec["slug"]
        for url in (spec.get("config") or {}).get("urls", []):
            assert url.startswith("https://")
