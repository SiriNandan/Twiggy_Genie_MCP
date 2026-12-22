import base64
from dataclasses import dataclass, field
import json
from typing import Any

from google import genai
from google.genai import types
from google.oauth2 import service_account

from backend.app.config import Settings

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
