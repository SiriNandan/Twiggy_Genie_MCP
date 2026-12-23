from collections.abc import AsyncIterator
import re
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.agent.llm import LLMResponse, build_chat_model, estimate_cost_usd
from backend.app.agent.mcp_client import MCPToolBridge
from backend.app.agent.prompts import build_system_prompt
from backend.app.config import get_settings
from backend.app.db import get_session_factory
from backend.app.models import ChatMessage, ChatSession, User, utcnow
from backend.app.services.cart_service import view_cart_service

MAX_TOOL_ITERATIONS = 8
CONF_REGEX = re.compile(r"conf_[A-Za-z0-9_-]+")


class AgentGraphState(TypedDict):
    contents: list[Any]
    pending_tool_calls: list[dict[str, Any]]
    tool_traces: list[dict[str, Any]]
    final_text: str
    iterations: int
    preview_called_this_turn: bool
    prior_session_had_preview: bool
    input_tokens: int
    output_tokens: int
    latest_order: dict[str, Any] | None


def _extract_session_preview_state(
    prior_messages: list[ChatMessage],
) -> tuple[bool, str | None, bool]:
    had_preview = False
    latest_cid: str | None = None
    pending_hv = False
    for msg in prior_messages:
        for tc in msg.tool_calls or []:
            if tc.get("name") == "preview_order" and isinstance(tc.get("result"), dict):
                cid = tc["result"].get("confirmation_id")
                if cid:
                    had_preview = True
                    latest_cid = cid
                    pending_hv = bool(tc["result"].get("requires_high_value_confirm", False))
        if msg.role == "assistant" and msg.content:
            matches = CONF_REGEX.findall(msg.content)
            if matches:
                had_preview = True
                latest_cid = matches[-1]
    return had_preview, latest_cid, pending_hv


async def run_agent_turn_stream(
    *,
    asgi_app: Any,
    db: AsyncSession,
    user: User,
    bearer_token: str,
    message: str,
    session_id: str | None = None,
    llm_override: Any = None,
) -> AsyncIterator[dict[str, Any]]:
    """Execute one multi-step LangGraph agent turn over MCP and yield SSE-ready event dicts."""
    user_id = str(user.id)

    session: ChatSession | None = None
    if session_id:
        session = await db.scalar(
            select(ChatSession).where(
                ChatSession.id == session_id, ChatSession.user_id == user_id
            )
        )
    if session is None:
        session = ChatSession(
            user_id=user_id,
            title=message.strip()[:80] or "New Order Chat",
        )
        db.add(session)
        await db.commit()
        await db.refresh(session)

    sid = str(session.id)
    yield {"event": "session", "data": {"session_id": sid}}

    prior_messages = list(
        (
            await db.scalars(
                select(ChatMessage)
                .where(ChatMessage.session_id == sid)
                .order_by(ChatMessage.created_at.asc())
            )
        ).all()
    )
    prior_had_preview, latest_cid, pending_hv = _extract_session_preview_state(prior_messages)
    initial_cart = await view_cart_service(db, user)
    system_prompt = build_system_prompt(
        user,
        latest_confirmation_id=latest_cid,
        current_cart=initial_cart,
        pending_high_value=pending_hv,
    )

    # Persist user message immediately
    user_msg = ChatMessage(session_id=sid, role="user", content=message)
    db.add(user_msg)
    await db.commit()

    history_contents: list[Any] = [
        {"role": m.role, "content": m.content}
        for m in prior_messages[-16:]
        if m.role in ("user", "assistant") and m.content
    ]
    history_contents.append({"role": "user", "content": message})

    llm = llm_override or build_chat_model(get_settings())

    emitted_events: list[dict[str, Any]] = []

    async with MCPToolBridge(asgi_app, bearer_token) as mcp_bridge:
        mcp_tools = await mcp_bridge.list_tools()

        async def agent_node(state: AgentGraphState) -> dict[str, Any]:
            step_resp: LLMResponse = await llm.generate_step(
                system_prompt=system_prompt,
                contents=state["contents"],
                tools=mcp_tools,
            )
            new_contents = list(state["contents"])
            if step_resp.tool_calls:
                if step_resp.raw_content is not None:
                    new_contents.append(step_resp.raw_content)
                else:
                    new_contents.append(
                        {
                            "role": "assistant",
                            "content": f"[Calling tools: {[c['name'] for c in step_resp.tool_calls]}]",
                        }
                    )
            return {
                "contents": new_contents,
                "pending_tool_calls": step_resp.tool_calls,
                "final_text": step_resp.text if not step_resp.tool_calls else state["final_text"],
                "iterations": state["iterations"] + 1,
                "input_tokens": state["input_tokens"] + step_resp.input_tokens,
                "output_tokens": state["output_tokens"] + step_resp.output_tokens,
            }

        async def tools_node(state: AgentGraphState) -> dict[str, Any]:
            tool_results_for_llm: list[dict[str, Any]] = []
            new_traces = list(state["tool_traces"])
            preview_called = state["preview_called_this_turn"]
            latest_order = state["latest_order"]

            for call in state["pending_tool_calls"]:
                t_name = call["name"]
                t_args = dict(call.get("args") or {})
                emitted_events.append(
                    {"event": "tool_start", "data": {"name": t_name, "args": t_args}}
                )

                # Deterministic code-level Turn-Gate:
                # Never allow place_order in the same turn as preview_order or before any prior preview!
                if t_name == "place_order" and (
                    preview_called or not state["prior_session_had_preview"]
                ):
                    result = {
                        "error": "TURN_GATE_BLOCKED",
                        "message": (
                            "Cannot call place_order in the same turn as preview_order or without "
                            "showing a preview in a previous turn. Show the preview to the user and "
                            "wait for their explicit confirmation message."
                        ),
                    }
                else:
                    result = await mcp_bridge.call_tool(t_name, t_args)

                if t_name == "preview_order" and "confirmation_id" in result:
                    preview_called = True
                if t_name == "place_order" and "id" in result and "error" not in result:
                    latest_order = result
                    emitted_events.append({"event": "order_update", "data": result})

                trace_entry = {"name": t_name, "args": t_args, "result": result}
                new_traces.append(trace_entry)
                tool_results_for_llm.append({"name": t_name, "result": result})
                emitted_events.append({"event": "tool_end", "data": trace_entry})

                if t_name in ("add_to_cart", "view_cart") and "items" in result:
                    emitted_events.append({"event": "cart_update", "data": result})
                elif t_name == "place_order" and "id" in result and "error" not in result:
                    cart_snapshot = await mcp_bridge.call_tool("view_cart", {})
                    emitted_events.append({"event": "cart_update", "data": cart_snapshot})

            new_contents = list(state["contents"])
            new_contents.append({"role": "user", "tool_results": tool_results_for_llm})
            return {
                "contents": new_contents,
                "pending_tool_calls": [],
                "tool_traces": new_traces,
                "preview_called_this_turn": preview_called,
                "latest_order": latest_order,
            }

        def should_continue(state: AgentGraphState) -> str:
            if state["pending_tool_calls"] and state["iterations"] < MAX_TOOL_ITERATIONS:
                return "tools"
            return END

        workflow = StateGraph(AgentGraphState)
        workflow.add_node("agent", agent_node)
        workflow.add_node("tools", tools_node)
        workflow.set_entry_point("agent")
        workflow.add_conditional_edges("agent", should_continue, {"tools": "tools", END: END})
        workflow.add_edge("tools", "agent")
        compiled = workflow.compile()

        init_state: AgentGraphState = {
            "contents": history_contents,
            "pending_tool_calls": [],
            "tool_traces": [],
            "final_text": "",
            "iterations": 0,
            "preview_called_this_turn": False,
            "prior_session_had_preview": prior_had_preview,
            "input_tokens": 0,
            "output_tokens": 0,
            "latest_order": None,
        }

        final_state: AgentGraphState = init_state
        async for chunk in compiled.astream(init_state, stream_mode="values"):
            final_state = chunk
            while emitted_events:
                yield emitted_events.pop(0)

    reply_text = final_state["final_text"].strip() or "I've updated your order details. Let me know how you'd like to proceed!"

    # Stream text chunks smoothly for SSE clients (G1)
    chunk_size = 48
    for idx in range(0, len(reply_text), chunk_size):
        yield {"event": "token", "data": {"delta": reply_text[idx : idx + chunk_size]}}

    async with get_session_factory()() as save_db:
        assistant_msg = ChatMessage(
            session_id=sid,
            role="assistant",
            content=reply_text,
            tool_calls=final_state["tool_traces"],
        )
        save_db.add(assistant_msg)
        sess_obj = await save_db.get(ChatSession, sid)
        if sess_obj is not None:
            sess_obj.updated_at = utcnow()
        await save_db.commit()

        refreshed_user = await save_db.get(User, user_id)
        cart_now = (
            await view_cart_service(save_db, refreshed_user)
            if refreshed_user is not None
            else {"items": [], "subtotal": 0, "estimated_total": 0}
        )

    usage = {
        "input_tokens": final_state["input_tokens"],
        "output_tokens": final_state["output_tokens"],
        "total_tokens": final_state["input_tokens"] + final_state["output_tokens"],
        "estimated_cost_usd": estimate_cost_usd(
            final_state["input_tokens"], final_state["output_tokens"]
        ),
        "tool_call_count": len(final_state["tool_traces"]),
    }

    yield {
        "event": "done",
        "data": {
            "session_id": sid,
            "reply": reply_text,
            "tool_calls": final_state["tool_traces"],
            "cart": cart_now,
            "latest_order": final_state["latest_order"],
            "usage": usage,
        },
    }
