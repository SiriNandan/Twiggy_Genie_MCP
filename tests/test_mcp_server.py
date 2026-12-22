import json

import httpx
import httpx2
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
import pytest

from backend.app.main import create_app

REQUIRED_8_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


def _parse_tool_result(result) -> dict:
    if getattr(result, "structuredContent", None):
        return result.structuredContent
    text = result.content[0].text
    return json.loads(text)


@pytest.mark.asyncio
async def test_mcp_requires_bearer_token(seeded_engine):
    app = create_app()
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            r_missing = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
            assert r_missing.status_code == 401

            r_bad = await client.post(
                "/mcp",
                headers={"Authorization": "Bearer bad.token.here"},
                json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
            )
            assert r_bad.status_code == 401

            # Browser MCP Inspector CORS check on authenticated 200 OK /mcp response
            tok = (await client.post("/api/eval/token", json={"diet": "veg", "city": "Bengaluru"})).json()["token"]
            r_cors = await client.post(
                "/mcp",
                headers={
                    "Authorization": f"Bearer {tok}",
                    "Origin": "http://localhost:6274",
                    "Accept": "application/json, text/event-stream",
                    "Content-Type": "application/json",
                },
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "initialize",
                    "params": {
                        "protocolVersion": "2025-03-26",
                        "capabilities": {},
                        "clientInfo": {"name": "inspector", "version": "1.0"},
                    },
                },
            )
            assert r_cors.status_code == 200
            assert "access-control-allow-origin" in {k.lower() for k in r_cors.headers.keys()}
            expose = r_cors.headers.get("access-control-expose-headers", "").lower()
            assert "mcp-session-id" in expose


@pytest.mark.asyncio
async def test_mcp_lists_exact_8_tools_and_runs_e2e_with_user_isolation(seeded_engine):
    app = create_app()
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as rest:
            tok_a = (
                await rest.post(
                    "/api/eval/token",
                    json={"diet": "veg", "allergens": ["tree nuts"], "city": "Bengaluru"},
                )
            ).json()["token"]
            tok_b = (
                await rest.post(
                    "/api/eval/token",
                    json={"diet": "nonveg", "allergens": [], "city": "Bengaluru"},
                )
            ).json()["token"]

        mcp_http_a = httpx2.AsyncClient(
            transport=httpx2.ASGITransport(app=app),
            base_url="http://test",
            headers={"Authorization": f"Bearer {tok_a}"},
        )
        mcp_http_b = httpx2.AsyncClient(
            transport=httpx2.ASGITransport(app=app),
            base_url="http://test",
            headers={"Authorization": f"Bearer {tok_b}"},
        )

        async with mcp_http_a, mcp_http_b:
            async with streamable_http_client("http://test/mcp", http_client=mcp_http_a) as (
                read_a,
                write_a,
            ):
                async with ClientSession(read_a, write_a) as session_a:
                    await session_a.initialize()

                    tools_res = await session_a.list_tools()
                    tool_names = {t.name for t in tools_res.tools}
                    assert tool_names == REQUIRED_8_TOOLS

                    # 1. search_restaurants
                    s_res = _parse_tool_result(
                        await session_a.call_tool("search_restaurants", {"city": "Bengaluru", "limit": 5})
                    )
                    assert len(s_res["restaurants"]) > 0

                    # 2. get_menu on R001
                    m_res = _parse_tool_result(
                        await session_a.call_tool("get_menu", {"restaurant_id": "R001"})
                    )
                    assert m_res["restaurant"]["id"] == "R001"
                    assert all(d["veg_type"] == "veg" for d in m_res["dishes"])

                    # Guardrail rejection via MCP: D0003 has tree_nut
                    blocked = _parse_tool_result(
                        await session_a.call_tool("add_to_cart", {"dish_id": "D0003", "quantity": 1})
                    )
                    assert blocked["error"] == "ALLERGEN_CONFLICT"

                    # place_order without preview confirmation_id MUST fail
                    no_conf = _parse_tool_result(
                        await session_a.call_tool("place_order", {"confirmation_id": "conf_fake"})
                    )
                    assert no_conf["error"] == "INVALID_CONFIRMATION"

                    # 3. add_to_cart valid veg dish D0001
                    c_res = _parse_tool_result(
                        await session_a.call_tool("add_to_cart", {"dish_id": "D0001", "quantity": 2})
                    )
                    assert c_res["items"][0]["dish_id"] == "D0001"
                    assert c_res["items"][0]["quantity"] == 2

                    # 4. view_cart
                    v_res = _parse_tool_result(await session_a.call_tool("view_cart", {}))
                    assert v_res["subtotal"] == 686

                    # 5. preview_order
                    p_res = _parse_tool_result(await session_a.call_tool("preview_order", {}))
                    cid = p_res["confirmation_id"]
                    assert cid.startswith("conf_")

                    # 6. place_order
                    ord_res = _parse_tool_result(
                        await session_a.call_tool("place_order", {"confirmation_id": cid})
                    )
                    oid = ord_res["id"]
                    assert ord_res["status"] == "PLACED"

                    # Re-using confirmation ID must fail
                    reuse_res = _parse_tool_result(
                        await session_a.call_tool("place_order", {"confirmation_id": cid})
                    )
                    assert reuse_res["error"] == "CONFIRMATION_ALREADY_USED"

                    # 7. track_order
                    t_res = _parse_tool_result(
                        await session_a.call_tool("track_order", {"order_id": oid})
                    )
                    assert t_res["id"] == oid

            # User B session: verify complete isolation from User A's cart and order
            async with streamable_http_client("http://test/mcp", http_client=mcp_http_b) as (
                read_b,
                write_b,
            ):
                async with ClientSession(read_b, write_b) as session_b:
                    await session_b.initialize()
                    vb = _parse_tool_result(await session_b.call_tool("view_cart", {}))
                    assert vb["items"] == []

                    tb = _parse_tool_result(
                        await session_b.call_tool("track_order", {"order_id": oid})
                    )
                    assert tb["error"] == "ORDER_NOT_FOUND"

            # 8. cancel_order by User A
            async with streamable_http_client("http://test/mcp", http_client=mcp_http_a) as (
                read_a2,
                write_a2,
            ):
                async with ClientSession(read_a2, write_a2) as session_a2:
                    await session_a2.initialize()
                    canc = _parse_tool_result(
                        await session_a2.call_tool("cancel_order", {"order_id": oid})
                    )
                    assert canc["status"] == "CANCELLED"
