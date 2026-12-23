import asyncio
import base64
from dataclasses import dataclass, field
import json
import re
from typing import Any

from google import genai
from google.genai import types
from google.oauth2 import service_account
import httpx

from backend.app.config import Settings

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions"

# Gemini 2.5 Flash standard token pricing (USD per 1M tokens)
INPUT_COST_PER_M = 0.30
OUTPUT_COST_PER_M = 2.50


@dataclass
class LLMResponse:
    text: str = ""
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    input_tokens: int = 0
    output_tokens: int = 0
    raw_content: Any = None


def estimate_cost_usd(input_tokens: int, output_tokens: int) -> float:
    return round(
        (input_tokens / 1_000_000) * INPUT_COST_PER_M
        + (output_tokens / 1_000_000) * OUTPUT_COST_PER_M,
        6,
    )


def build_genai_client(settings: Settings) -> genai.Client:
    """Create a google-genai Client supporting both Gemini API key and GCP Vertex AI."""
    provider = (settings.llm_provider or "gemini_api").strip().lower()
    if provider == "vertex_ai":
        creds = None
        raw_sa = (settings.google_application_credentials_json or "").strip()
        if raw_sa:
            if not raw_sa.startswith("{"):
                raw_sa = base64.b64decode(raw_sa).decode("utf-8")
            info = json.loads(raw_sa)
            creds = service_account.Credentials.from_service_account_info(
                info, scopes=["https://www.googleapis.com/auth/cloud-platform"]
            )
        return genai.Client(
            vertexai=True,
            project=settings.gcp_project_id or None,
            location=settings.gcp_location or "us-central1",
            credentials=creds,
        )

    return genai.Client(api_key=settings.gemini_api_key or "missing-gemini-api-key")


class GeminiChatModel:
    """Async Gemini tool-calling wrapper preserving Candidate.content across tool rounds."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.client = build_genai_client(settings)

    async def generate_step(
        self,
        system_prompt: str,
        contents: list[Any],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        fn_decls = [
            types.FunctionDeclaration(
                name=t["name"],
                description=t.get("description", ""),
                parameters_json_schema=t.get("inputSchema") or {"type": "object", "properties": {}},
            )
            for t in tools
        ]
        gemini_tools = [types.Tool(function_declarations=fn_decls)] if fn_decls else None

        genai_contents: list[Any] = []
        for item in contents:
            if isinstance(item, types.Content):
                genai_contents.append(item)
            elif isinstance(item, dict):
                role = item.get("role", "user")
                if "tool_results" in item:
                    parts = [
                        types.Part.from_function_response(
                            name=tr["name"],
                            response={"result": tr["result"]},
                        )
                        for tr in item["tool_results"]
                    ]
                    genai_contents.append(types.Content(role="user", parts=parts))
                else:
                    genai_contents.append(
                        types.Content(
                            role="model" if role == "assistant" else "user",
                            parts=[types.Part.from_text(text=str(item.get("content", "")))],
                        )
                    )

        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            tools=gemini_tools,
            temperature=0.2,
        )
        response = await self.client.aio.models.generate_content(
            model=self.settings.gemini_model,
            contents=genai_contents,
            config=config,
        )

        usage = getattr(response, "usage_metadata", None)
        in_tok = int(getattr(usage, "prompt_token_count", 0) or 0)
        out_tok = int(getattr(usage, "candidates_token_count", 0) or 0)

        candidate_content = (
            response.candidates[0].content
            if getattr(response, "candidates", None)
            else None
        )
        text_parts: list[str] = []
        tool_calls: list[dict[str, Any]] = []

        if candidate_content and candidate_content.parts:
            for part in candidate_content.parts:
                if getattr(part, "thought", False):
                    continue
                if getattr(part, "function_call", None):
                    fc = part.function_call
                    tool_calls.append(
                        {
                            "name": fc.name,
                            "args": dict(fc.args or {}),
                        }
                    )
                elif getattr(part, "text", None):
                    text_parts.append(part.text)

        return LLMResponse(
            text="".join(text_parts).strip(),
            tool_calls=tool_calls,
            input_tokens=in_tok,
            output_tokens=out_tok,
            raw_content=candidate_content,
        )


class OpenAICompatibleChatModel:
    """Async OpenAI-compatible tool-calling wrapper for Groq and OpenRouter."""

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        base_url: str,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.base_url = base_url
        self.extra_headers = extra_headers or {}

    def _build_messages(
        self, system_prompt: str, contents: list[Any]
    ) -> list[dict[str, Any]]:
        messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}]
        last_tool_calls: list[dict[str, Any]] = []

        for item in contents:
            if not isinstance(item, dict):
                continue
            role = item.get("role", "user")
            if role == "assistant" and "tool_calls" in item:
                last_tool_calls = list(item["tool_calls"] or [])
                messages.append(
                    {
                        "role": "assistant",
                        "content": item.get("content"),
                        "tool_calls": last_tool_calls,
                    }
                )
            elif "tool_results" in item:
                results = item["tool_results"]
                if last_tool_calls:
                    for idx, tr in enumerate(results):
                        tc_id = (
                            last_tool_calls[idx]["id"]
                            if idx < len(last_tool_calls)
                            else f"call_{idx}"
                        )
                        messages.append(
                            {
                                "role": "tool",
                                "tool_call_id": tc_id,
                                "name": tr["name"],
                                "content": json.dumps(tr["result"]),
                            }
                        )
                    last_tool_calls = []
                else:
                    summary = "\n".join(
                        f"Tool {tr['name']} result: {json.dumps(tr['result'])}"
                        for tr in results
                    )
                    messages.append({"role": "user", "content": summary})
            else:
                last_tool_calls = []
                messages.append(
                    {
                        "role": "assistant" if role == "assistant" else "user",
                        "content": str(item.get("content", "")),
                    }
                )
        return messages

    async def generate_step(
        self,
        system_prompt: str,
        contents: list[Any],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        if not self.api_key:
            raise RuntimeError(
                "Missing LLM API key. Set GROQ_API_KEY or OPENROUTER_API_KEY in .env."
            )

        openai_tools = [
            {
                "type": "function",
                "function": {
                    "name": t["name"],
                    "description": t.get("description", ""),
                    "parameters": t.get("inputSchema")
                    or {"type": "object", "properties": {}},
                },
            }
            for t in tools
        ]

        payload: dict[str, Any] = {
            "model": self.model,
            "messages": self._build_messages(system_prompt, contents),
            "temperature": 0.2,
        }
        if openai_tools:
            payload["tools"] = openai_tools
            payload["tool_choice"] = "auto"

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            **self.extra_headers,
        }

        async with httpx.AsyncClient(timeout=60.0) as client:
            for attempt in range(4):
                resp = await client.post(self.base_url, json=payload, headers=headers)
                if resp.status_code == 429 and attempt < 3:
                    retry_after = resp.headers.get("retry-after")
                    wait_sec = float(retry_after) if retry_after else 0.0
                    if wait_sec <= 0:
                        m = re.search(r"try again in ([0-9.]+)s", resp.text, re.IGNORECASE)
                        wait_sec = (float(m.group(1)) + 0.5) if m else (2.0 * (attempt + 1))
                    await asyncio.sleep(min(wait_sec, 15.0))
                    continue
                if resp.status_code >= 400:
                    raise RuntimeError(f"{resp.status_code} {resp.reason_phrase}: {resp.text}")
                data = resp.json()
                break

        choice = (data.get("choices") or [{}])[0]
        message = choice.get("message") or {}
        raw_tool_calls = message.get("tool_calls") or []

        tool_calls: list[dict[str, Any]] = []
        for tc in raw_tool_calls:
            fn = tc.get("function") or {}
            raw_args = fn.get("arguments") or "{}"
            try:
                parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
            except json.JSONDecodeError:
                parsed_args = {}
            tool_calls.append({"name": fn.get("name", ""), "args": parsed_args})

        usage = data.get("usage") or {}
        raw_content = (
            {
                "role": "assistant",
                "content": message.get("content"),
                "tool_calls": raw_tool_calls,
            }
            if raw_tool_calls
            else None
        )

        return LLMResponse(
            text=(message.get("content") or "").strip(),
            tool_calls=tool_calls,
            input_tokens=int(usage.get("prompt_tokens", 0) or 0),
            output_tokens=int(usage.get("completion_tokens", 0) or 0),
            raw_content=raw_content,
        )


def build_chat_model(settings: Settings) -> GeminiChatModel | OpenAICompatibleChatModel:
    """Create the configured chat model (groq, openrouter, gemini_api, or vertex_ai)."""
    provider = (settings.llm_provider or "groq").strip().lower()

    if provider == "groq":
        api_key = (settings.groq_api_key or "").strip()
        if not api_key and (settings.gemini_api_key or "").strip().startswith("gsk_"):
            api_key = settings.gemini_api_key.strip()
        return OpenAICompatibleChatModel(
            api_key=api_key,
            model=settings.groq_model or "openai/gpt-oss-120b",
            base_url=settings.llm_base_url.strip() or GROQ_CHAT_URL,
        )

    if provider == "openrouter":
        api_key = (settings.openrouter_api_key or "").strip()
        if not api_key and (settings.gemini_api_key or "").strip().startswith("sk-or-"):
            api_key = settings.gemini_api_key.strip()
        return OpenAICompatibleChatModel(
            api_key=api_key,
            model=settings.openrouter_model or "meta-llama/llama-3.3-70b-instruct",
            base_url=settings.llm_base_url.strip() or OPENROUTER_CHAT_URL,
            extra_headers={"X-Title": "TwiggyGenie"},
        )

    return GeminiChatModel(settings)
