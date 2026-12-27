# Twiggy Genie — System Architecture

## 1. High-Level Topology

Twiggy Genie is an AI-native food commerce platform designed around a single core invariant: **both external MCP assistants (Claude, ChatGPT, Gemini, Cursor, MCP Inspector) and Twiggy's own Genie Web App execute through the exact same Streamable HTTP MCP Server (`/mcp`) and deterministic backend guardrails.**

- **Live Web App (Vercel):** https://twiggy-genie-mcp-seven-rouge.vercel.app
- **Live Commerce API & Agent (Render):** https://twiggy-genie-mcp-usts.onrender.com
- **Live Streamable HTTP MCP Endpoint:** https://twiggy-genie-mcp-usts.onrender.com/mcp

```mermaid
flowchart TD
    ExtMCP["External MCP Clients<br/>(Claude · ChatGPT · Gemini · Cursor · Inspector)"] -->|Streamable HTTP /mcp<br/>Bearer JWT or OAuth 2.1 PKCE| MCP["Twiggy MCP Server<br/>(Stateless Streamable HTTP · 8 Typed Tools)"]
    WebUI["Genie Web App (Vercel)<br/>(Next.js 15 · Bengaluru Tiffin Counter 3-Pane UI)"] -->|REST + SSE /api/* + Bearer JWT| API["FastAPI Commerce, OAuth 2.1 & Agent Layer<br/>(Central CommerceError + Rate Limiter)"]
    API -->|LangGraph · 60s Turn Cap| Agent["Genie Agent Runtime<br/>(Payload Compaction + Strict Confirmation Gate)"]
    Agent -->|Gemini 3.5 Flash-Lite + FallbackChatModel| LLM["Multi-Provider LLM Adapter<br/>(1-Attempt SDK · Jittered Backoff · >15s Fast Exit)"]
    Agent -->|Official MCP Client + User JWT| MCP
    MCP --> Guardrails["Deterministic Guardrail Engine<br/>(Allergens · Diet/Jain · max_total · >Rs.2000 · Sanitizer)"]
    API --> Guardrails
    Guardrails --> DB[("Supabase PostgreSQL (:6543 Pooler) / SQLite")]
```

---

## 2. Deployment & Low-Cost Concurrency Design

| Layer | Hosting | Cost / Concurrency Strategy |
|---|---|---|
| **Database** | **Supabase PostgreSQL** (`:6543` Pooler; SQLite locally) | Connected via `asyncpg` + SQLAlchemy 2 Async (`pool_size=5`, `max_overflow=10`, `pool_pre_ping=True`, `pool_recycle=300`) with **both** `statement_cache_size=0` and SQLAlchemy's `prepared_statement_cache_size=0` disabled for PgBouncer transaction pooling. DB sessions are never held open during LLM/MCP network calls or long-lived SSE order streams (`GET /api/orders/{id}/events`). |
| **Backend + MCP + OAuth 2.1 + Agent** | **Render (Single Web Service)** | Unified async ASGI process serving `/api/*`, `/mcp` (`stateless_http=True`), and RFC 9728 / OAuth 2.1 PKCE + DCR (`/.well-known/*`, `/oauth/*`). Eliminates inter-service cold-start cascades while preserving strict module boundaries (`api`, `mcp_server`, `agent`, `services`, `guardrails`). |
| **Frontend** | **Vercel** (`genie_frontend/`) | Next.js 15 App Router ("Bengaluru Tiffin Counter" design system: 3-pane desktop + `360px` mobile layout, stacked steel tiffin cart, inline bill confirmation, expandable tool traces, and 5-step SSE order tracker). Pre-warms `/health` on mount. |
| **LLM & Failover** | **Gemini 3.5 Flash-Lite (`google-genai`) + Optional Fallback** | Configures `HttpOptions(timeout=24000, retry_options=HttpRetryOptions(attempts=1))` so SDK-internal retries never mask `429`/`503`; pairs app-level `ms`/`s` retry-delay parsing, jittered backoff, `>15s` / daily-quota fast exit, `FallbackChatModel`, `60s` per-turn deadline, payload compaction (`<=5` kitchens, `<=20` menu dishes), and a final tool-less synthesis pass when iteration budget is reached. |

---

## 3. Agent Turn & Strict Confirmation Workflow

```mermaid
stateDiagram-v2
    [*] --> LoadSession: POST /api/chat or /api/chat/stream
    LoadSession --> HydrateState: Load last 16 msgs + check adjacent-turn preview + detect failed-turn retry
    HydrateState --> AgentNode: Build compact hardened prompt + discover 8 typed MCP tools

    AgentNode --> EndTurn: No tool_calls
    AgentNode --> FinalSynthesis: iterations >= 8 (tool-less summary call)
    AgentNode --> ToolsNode: Pending tool_calls (within 60s turn deadline)

    ToolsNode --> BlockPlaceOrder: tool == place_order AND NOT (adjacent_preview AND is_clear_order_confirmation AND NOT cart_mutated)
    ToolsNode --> DedupeRetryAdd: tool == add_to_cart AND exact repeat of failed turn (set_quantity=true)
    ToolsNode --> InvokeMCP: Validated MCP tool call (pins preview confirmation_id on place_order)

    BlockPlaceOrder --> AgentNode: Return TURN_GATE_BLOCKED
    DedupeRetryAdd --> InvokeMCP: Call /mcp with User Bearer JWT
    InvokeMCP --> AgentNode: Emit full trace to UI + send compacted result to LLM

    FinalSynthesis --> SaveAndStream
    EndTurn --> SaveAndStream: Stream 48-char SSE chunks + persist ChatMessage + emit usage
    SaveAndStream --> [*]
```

---

## 4. Database Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o| CARTS : "1:1 active cart (unique user_id)"
    USERS ||--o{ ORDER_CONFIRMATIONS : "generates"
    USERS ||--o{ ORDERS : "places"
    USERS ||--o{ CHAT_SESSIONS : "owns"

    RESTAURANTS ||--o{ DISHES : "1:N menu (25/rest)"
    RESTAURANTS ||--o{ CARTS : "referenced by"
    RESTAURANTS ||--o{ ORDERS : "fulfills"

    CARTS ||--o{ CART_ITEMS : "1:N line items"
    DISHES ||--o{ CART_ITEMS : "referenced in"

    CARTS ||--o{ ORDER_CONFIRMATIONS : "version-bound snapshot"
    ORDER_CONFIRMATIONS ||--o| ORDERS : "1:1 single-use redemption"

    ORDERS ||--o{ ORDER_ITEMS : "1:N historical price snapshot"
    DISHES ||--o{ ORDER_ITEMS : "copied at purchase time"

    CHAT_SESSIONS ||--o{ CHAT_MESSAGES : "1:N transcript"
```

---

## 5. Deterministic Guardrails & Backend Contracts

LLMs are probabilistic and never trusted as the sole enforcement boundary. Every safety and transactional rule runs deterministically in Python/SQL inside `backend/app/guardrails/`, `backend/app/services/`, and `backend/app/agent/graph.py`:

1. **Allergen Normalization & 7-Group Dish-Name Fallback (`guardrails/allergens.py`)**:
   - Normalizes plural/synonym inputs (`"peanuts" -> "peanut"`, `"tree nuts" -> "tree_nut"`, `"prawns" -> "shellfish"`, `"milk" -> "dairy"`, `"naan" -> "gluten"`).
   - Verified across all 3,000 dataset dishes (`2,125` explicitly tagged, `875` safe plain dishes with `allergens: []`, `0` untagged allergen-named dishes) and backed up by word-boundary regexes across all 7 canonical allergen classes.
2. **Dietary & Jain Matrix (`guardrails/diet.py`)**:
   - Enforces `veg`, `jain` (`veg_type == "veg"` AND `jain_friendly == True`), `eggetarian`, and `nonveg` (including UI alias `all -> nonveg`) across search, menu, cart, preview, and order placement.
3. **Spice Phrase Parsing, Dish-First Ranking, All-In `max_total` Budget & Empty-Search Reasons (`services/catalog_service.py`)**:
   - Extracts taste/negation phrases before text matching (`"not very spicy"` -> `max_spice=2`; `"very spicy"` -> `min_spice=4`; `"spicy"`/`"teekha"` -> `min_spice=3`; protects `"hot coffee"`/`"hot tea"`/`"hot soup"`).
   - Weights dish-name and cuisine matches `10×` above restaurant-name matches so synthetic dataset names (e.g., `R031 "Biryani Express 31"` serving Desserts) never outrank kitchens actually serving the requested dish.
   - Enforces `max_total` against `subtotal + 5% GST + Rs. 29 delivery` (free `>= Rs. 500`) in both `search_restaurants` and `get_menu`, and returns `empty_reason` + safe `suggestion` (never advising relaxing diet/allergens) when 0 results match.
4. **Closed Restaurant Protection (`guardrails/validator.py`)**:
   - Rejects any cart addition, preview, or order placement when `restaurant.is_open == False` (`RESTAURANT_CLOSED`).
5. **Typed MCP Contracts & Error Shape (`mcp_server/server.py`, `schemas/`)**:
   - All 8 MCP tools expose concrete Pydantic v2 `outputSchema` models and return domain errors as `CallToolResult(is_error=True, structured_content={"error": code, "message": message})`.
6. **Dual MCP Authentication — Bearer JWT & OAuth 2.1 PKCE (`mcp_server/auth.py`, `api/oauth.py`, `api/eval.py`)**:
   - Supports direct `Authorization: Bearer <jwt>` issued by `POST /api/eval/token` or `/api/auth/login` (for automated evaluators, MCP Inspector, Cursor, and Genie's `MCPToolBridge`).
   - Also implements RFC 9728 Protected Resource Metadata (`/.well-known/oauth-protected-resource`), OAuth 2.1 Authorization Server Metadata (`/.well-known/oauth-authorization-server`), Dynamic Client Registration (`POST /oauth/register`), 1-screen login/demo consent (`GET`/`POST /oauth/authorize`), and `S256` PKCE token exchange (`POST /oauth/token`) so hosted assistants (Claude Web, ChatGPT Connectors, Gemini) connect natively.
7. **Atomic Confirmation-ID State Machine & Strict Chat Confirmation Gate (`services/order_service.py`, `agent/graph.py`)**:
   - `preview_order` snapshots the cart and generates a single-use `conf_<token>` bound to `(user_id, cart_id, cart.version)` with a 10-minute TTL; any cart edit increments `cart.version` (`CONFIRMATION_INVALIDATED`), and concurrent redemptions use atomic `UPDATE ... WHERE used_at IS NULL` (`CONFIRMATION_ALREADY_USED`).
   - In Genie Chat, `place_order` is allowed **only** when the **immediately preceding `assistant` turn** showed an active preview, no cart edit occurred this turn, and `is_clear_order_confirmation(message)` confirms an unambiguous yes (`"yes"`, `"confirm"`, `"haan"`) without negations (`"no"`, `"wait"`) or conditional edits (`"yes but remove the naan"`), pinning the exact `confirmation_id` from that preview.
   - Orders above Rs. 2,000 require a dedicated second confirmation (`HIGH_VALUE_CONFIRMATION_REQUIRED` -> `high_value_confirmed=True`).
8. **Prompt-Injection Defense, Error Sanitization & Rate Limiting (`guardrails/sanitizer.py`, `agent/prompts.py`, `main.py`, `api/deps.py`)**:
   - Strips directive sentences from all 8 injected dataset restaurant descriptions; locks `delivery_address` strictly to `users.delivery_address`; hardens `prompts.py` against prompt-leak/off-topic requests while matching English/Hinglish style.
   - Centralizes `CommerceError` and unexpected `Exception` handling in `main.py`, sanitizes all chat/stream failures to `{code, message}` (never raw `str(exc)`), and enforces per-IP sliding-window rate limits across `/api/auth/register`, `/api/auth/login`, `/api/chat*`, and `/api/eval/token`.
9. **Canonical Delivery ETA (`services/eta.py`)**:
   - Great-circle Haversine distance `dist_km` with `travel_minutes = max(5, round(dist_km * 2.2))` (`2.2 min/km`, ~27.3 km/h effective urban speed, 5-minute floor).
   - Dish ETA = `prep_minutes + travel_minutes`; restaurant summary ETA = `min(eligible dish.prep_minutes) + travel_minutes`; cart/order ETA = `max(cart_item.prep_minutes) + travel_minutes`.

---

## 6. Key Trade-Offs & Known Limitations

- **Modular Monolith vs. Split Microservices:** Hosting `/api/*`, `/mcp`, OAuth 2.1, and the LangGraph agent in one async ASGI service avoids free-tier cold-start cascades and extra network hops while keeping the agent strictly decoupled through `MCPToolBridge` (`httpx2.ASGITransport` over JSON-RPC `/mcp`).
- **Render Free-Tier Cold Start (~30–45s after 15 min idle):** On Render's free tier, the backend container spins down after 15 minutes of inactivity. `OnboardingView.tsx` fires an immediate background `GET /health` ping when a visitor lands on the page so the backend wakes up while they choose a demo or sign-in option.
- **External MCP Confirmation Boundary:** The MCP server guarantees that `place_order` cannot succeed without an unexpired, unredeemed, cart-version-valid `confirmation_id` from `preview_order` (plus `high_value_confirmed=True` above Rs. 2,000). However, for third-party MCP hosts calling `/mcp` directly, the server cannot see the external chat UI transcript—so an external host's model could invoke `preview_order` and then `place_order` sequentially unless the external host enforces tool-approval UX on its side.
- **In-Memory Sliding-Window Rate Limiter & Stateless OAuth Client IDs:** `SlidingWindowRateLimiter` is per-process and OAuth DCR issues stateless signed authorization/refresh tokens (`JWT_SECRET`), which fits single-instance Render deployment cleanly with zero Redis dependency; multi-replica horizontal deployments would back rate-limit counters and client revocations with Redis/Postgres.
