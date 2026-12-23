from typing import Any

import httpx
import pytest

from backend.app.agent.llm import (
    GROQ_CHAT_URL,
    OPENROUTER_CHAT_URL,
    LLMResponse,
    OpenAICompatibleChatModel,
    build_chat_model,
    build_genai_client,
)
from backend.app.config import Settings
from backend.app.main import create_app


class ScriptedFakeLLM:
    """Deterministic scripted LLM for testing the LangGraph agent + MCP bridge offline."""

    def __init__(self, steps: list[LLMResponse]) -> None:
        self._steps = list(steps)
        self.calls: list[dict[str, Any]] = []

    async def generate_step(
        self,
        system_prompt: str,
        contents: list[Any],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        self.calls.append(
            {"system_prompt": system_prompt, "contents_len": len(contents), "tools": [t["name"] for t in tools]}
        )
        return self._steps.pop(0)


@pytest.mark.asyncio
async def test_turn_gate_blocks_same_turn_place_order(seeded_engine):
    fake_llm = ScriptedFakeLLM(
        [
            LLMResponse(
                text="",
                tool_calls=[{"name": "add_to_cart", "args": {"dish_id": "D0001", "quantity": 1}}],
                input_tokens=100,
                output_tokens=20,
            ),
            LLMResponse(
                text="",
                tool_calls=[{"name": "preview_order", "args": {}}],
                input_tokens=120,
                output_tokens=20,
            ),
            # Malicious / hallucinated immediate place_order in same user turn:
            LLMResponse(
                text="",
                tool_calls=[{"name": "place_order", "args": {"confirmation_id": "conf_should_block"}}],
                input_tokens=150,
                output_tokens=20,
            ),
            LLMResponse(
                text="Here is your preview for Mysore Masala Dosa. Would you like me to place the order?",
                tool_calls=[],
                input_tokens=180,
                output_tokens=30,
            ),
        ]
    )

    app = create_app()
    app.state.llm_override = fake_llm
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            tok = (await client.post("/api/eval/token", json={"diet": "veg", "city": "Bengaluru"})).json()["token"]
            headers = {"Authorization": f"Bearer {tok}"}

            res = await client.post(
                "/api/chat",
                json={"message": "Order 1 Mysore Masala Dosa from R001"},
                headers=headers,
            )
            assert res.status_code == 200
            body = res.json()
            place_traces = [t for t in body["tool_calls"] if t["name"] == "place_order"]
            assert len(place_traces) == 1
            assert place_traces[0]["result"]["error"] == "TURN_GATE_BLOCKED"

            # Verify zero orders were placed in DB!
            orders = (await client.get("/api/orders", headers=headers)).json()["orders"]
            assert orders == []


@pytest.mark.asyncio
async def test_multi_turn_preview_then_confirm_places_order_via_mcp(seeded_engine):
    # Turn 1: add_to_cart -> preview_order -> ask confirmation
    # Turn 2: user says "Yes, place it" -> place_order succeeds!
    captured_cid: dict[str, str] = {}

    class TwoTurnFakeLLM:
        def __init__(self) -> None:
            self.step = 0

        async def generate_step(self, system_prompt: str, contents: list[Any], tools: list[dict[str, Any]]) -> LLMResponse:
            self.step += 1
            if self.step == 1:
                return LLMResponse(
                    text="",
                    tool_calls=[
                        {"name": "search_restaurants", "args": {"city": "Bengaluru", "limit": 3}},
                        {"name": "add_to_cart", "args": {"dish_id": "D0001", "quantity": 1}},
                    ],
                    input_tokens=100,
                    output_tokens=25,
                )
            if self.step == 2:
                return LLMResponse(
                    text="",
                    tool_calls=[{"name": "preview_order", "args": {}}],
                    input_tokens=140,
                    output_tokens=15,
                )
            if self.step == 3:
                # Extract confirmation_id from last tool result in contents
                last = str(contents[-1])
                import re
                m = re.search(r"conf_[A-Za-z0-9_-]+", last)
                assert m is not None
                captured_cid["cid"] = m.group(0)
                return LLMResponse(
                    text=f"Preview ready (ID: {captured_cid['cid']}). Confirm order?",
                    tool_calls=[],
                    input_tokens=160,
                    output_tokens=20,
                )
            if self.step == 4:
                # System prompt on Turn 2 must include active cart dish_id context for follow-ups like 'make it two'
                assert "D0001" in system_prompt
                return LLMResponse(
                    text="",
                    tool_calls=[{"name": "place_order", "args": {"confirmation_id": captured_cid["cid"]}}],
                    input_tokens=180,
                    output_tokens=20,
                )
            return LLMResponse(
                text="Your order has been placed!",
                tool_calls=[],
                input_tokens=200,
                output_tokens=15,
            )

    app = create_app()
    app.state.llm_override = TwoTurnFakeLLM()
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            tok = (await client.post("/api/eval/token", json={"diet": "veg", "city": "Bengaluru"})).json()["token"]
            headers = {"Authorization": f"Bearer {tok}"}

            t1 = (
                await client.post(
                    "/api/chat",
                    json={"message": "Get me a Mysore Masala Dosa"},
                    headers=headers,
                )
            ).json()
            sid = t1["session_id"]
            assert "Confirm order?" in t1["reply"]

            # Turn 2 via SSE stream endpoint!
            sse_resp = await client.post(
                "/api/chat/stream",
                json={"message": "Yes, confirm and place the order", "session_id": sid},
                headers=headers,
            )
            assert sse_resp.status_code == 200
            raw_sse = sse_resp.text
            assert "event: tool_start" in raw_sse
            assert "event: order_update" in raw_sse
            assert "Your order has been placed!" in raw_sse

            orders = (await client.get("/api/orders", headers=headers)).json()["orders"]
            assert len(orders) == 1
            assert orders[0]["status"] == "PLACED"

            # Verify session messages persisted
            hist = (await client.get(f"/api/chat/sessions/{sid}/messages", headers=headers)).json()
            assert len(hist["messages"]) == 4  # 2 user + 2 assistant


def test_llm_client_dual_mode_switch():
    s_api = Settings(llm_provider="gemini_api", gemini_api_key="test-key-123")
    c_api = build_genai_client(s_api)
    assert c_api is not None

    s_vertex = Settings(
        llm_provider="vertex_ai",
        gcp_project_id="demo-gcp-proj",
        gcp_location="us-central1",
    )
    # Vertex without local ADC raises or initializes vertex config; verify branch selection
    try:
        c_vertex = build_genai_client(s_vertex)
        assert c_vertex._api_client.vertexai is True
    except Exception as exc:
        # In sandbox without gcloud ADC credentials, google-auth DefaultCredentialsError proves vertex branch ran
        assert "credentials" in str(exc).lower() or "project" in str(exc).lower()


def test_build_chat_model_groq_and_openrouter():
    s_groq = Settings(
        llm_provider="groq",
        groq_api_key="gsk_test_123",
        groq_model="llama-3.3-70b-versatile",
    )
    m_groq = build_chat_model(s_groq)
    assert isinstance(m_groq, OpenAICompatibleChatModel)
    assert m_groq.base_url == GROQ_CHAT_URL
    assert m_groq.api_key == "gsk_test_123"
    assert m_groq.model == "llama-3.3-70b-versatile"

    s_or = Settings(
        llm_provider="openrouter",
        openrouter_api_key="sk-or-test-456",
        openrouter_model="meta-llama/llama-3.3-70b-instruct",
    )
    m_or = build_chat_model(s_or)
    assert isinstance(m_or, OpenAICompatibleChatModel)
    assert m_or.base_url == OPENROUTER_CHAT_URL
    assert m_or.api_key == "sk-or-test-456"

    msgs = m_groq._build_messages(
        "sys",
        [
            {"role": "user", "content": "hi"},
            {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": "call_1",
                        "type": "function",
                        "function": {"name": "search_restaurants", "arguments": "{}"},
                    }
                ],
            },
            {"role": "user", "tool_results": [{"name": "search_restaurants", "result": {"ok": True}}]},
        ],
    )
    assert msgs[0] == {"role": "system", "content": "sys"}
    assert msgs[2]["role"] == "assistant"
    assert msgs[3] == {
        "role": "tool",
        "tool_call_id": "call_1",
        "name": "search_restaurants",
        "content": '{"ok": true}',
    }
