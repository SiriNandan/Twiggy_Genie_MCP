# Twiggy Genie — System Architecture

## 1. High-Level Topology

Twiggy Genie is an AI-native food commerce platform designed around a single core invariant: **both external MCP assistants (Claude Desktop, Cursor, ChatGPT, Gemini, MCP Inspector) and Twiggy's own Genie Web App execute through the exact same Streamable HTTP MCP Server (`/mcp`) and deterministic backend guardrails.**

```mermaid
flowchart TD
    ExtMCP["External MCP Clients<br/>(Claude / Cursor / MCP Inspector)"] -->|Streamable HTTP /mcp + Bearer JWT| MCP["Twiggy MCP Server<br/>(Stateless Streamable HTTP · 8 Tools)"]
    WebUI["Genie Web App<br/>(Next.js + Tailwind on Vercel)"] -->|REST + SSE /api/* + Bearer JWT| API["FastAPI Commerce & Agent Layer<br/>(Hosted on Render)"]
    API -->|LangGraph + Gemini 2.5 Flash| Agent["Genie Agent Runtime<br/>(Code-Level Turn-Gate)"]
    Agent -->|Official MCP Client + User JWT| MCP
    MCP --> Guardrails["Deterministic Guardrail Engine<br/>(Allergens · Diet/Jain · Open Status · >Rs.2000 · Sanitizer)"]
    API --> Guardrails
    Guardrails --> DB[("Supabase PostgreSQL<br/>(Transaction Pooler · Port 6543)")]
```

---

## 2. Deployment & Low-Cost Concurrency Design

| Layer | Hosting | Cost / Concurrency Strategy |
|---|---|---|
| **Database** | **Supabase PostgreSQL** | Connected via `asyncpg` + SQLAlchemy 2 Async using Supabase's **Transaction Pooler** (`statement_cache_size=0`, `pool_size=5`, `max_overflow=10`). DB sessions are never held open during LLM/MCP network calls, allowing dozens of concurrent streaming users within free-tier connection limits. |
| **Backend + MCP + Agent** | **Render (Single Web Service)** | Unified async ASGI process serving `/api/*` and `/mcp` (`stateless_http=True`). Eliminates inter-service cold-start cascades on Render's free tier while preserving clean modular separation (`commerce`, `mcp_server`, `agent`). |
| **Frontend** | **Vercel** | Next.js 15 App Router streaming SSE directly from Render (`/api/chat/stream` and `/api/orders/{id}/events`). |
| **LLM** | **Google Gemini (`gemini-2.5-flash`)** | Dual-mode `google-genai` adapter: runs on `GEMINI_API_KEY` (`LLM_PROVIDER=gemini_api`) for development/GCP Free Trial and switches to GCP Service Account Vertex AI (`LLM_PROVIDER=vertex_ai`) via environment variables with zero code changes. |

---

## 3. Deterministic Guardrails & Transactional Safety

LLMs are probabilistic and never trusted as the sole enforcement boundary. Every guardrail runs in Python/SQL inside `backend/app/guardrails/` and `backend/app/services/`:

1. **Allergen Normalization & Dish-Name Fallback (`allergens.py`)**:
   - Normalizes plural/synonym inputs (`"peanuts" -> "peanut"`, `"tree nuts" -> "tree_nut"`, `"prawns" -> "shellfish"`, `"milk" -> "dairy"`).
   - Checks both dish `allergens` tags and word-boundary dish-name patterns, hard-blocking `add_to_cart`, `preview_order`, and `place_order`.
2. **Dietary & Jain Matrix (`diet.py`)**:
   - Enforces `veg`, `jain` (`veg_type == "veg"` AND `jain_friendly == True`), `eggetarian`, and `nonveg` across search, menu, cart, preview, and order placement.
3. **Closed Restaurant Protection (`validator.py`)**:
   - Rejects any cart addition, preview, or order placement when `restaurant.is_open == False` (`RESTAURANT_CLOSED`).
4. **Atomic Confirmation-ID State Machine (`order_service.py`)**:
   - `preview_order` snapshots the cart, computes exact taxes/fees/ETA, and generates a cryptographically random `conf_<token>` bound to `(user_id, cart_id, cart.version)` with a 10-minute TTL.
   - Any cart edit increments `cart.version`, automatically invalidating stale confirmation IDs (`CONFIRMATION_INVALIDATED`).
   - `place_order` executes an atomic conditional `UPDATE order_confirmations SET used_at = NOW() WHERE id = :cid AND user_id = :uid AND used_at IS NULL` (`rowcount == 1`), guaranteeing two concurrent requests can never double-place an order (`CONFIRMATION_ALREADY_USED`).
5. **>Rs. 2,000 High-Value Gate & Turn-Gate (`order_service.py` + `agent/graph.py`)**:
   - Orders above Rs. 2,000 set `requires_high_value_confirm = True` and reject `place_order` unless `high_value_confirmed=True`.
   - In the Genie Agent, a code-level **Turn-Gate** inside the LangGraph `tools` node blocks `place_order` in the same turn as `preview_order` or before any prior preview was shown to the user.
6. **Prompt-Injection Defense & Address Invariant (`sanitizer.py` + `order_service.py`)**:
   - Strips directive sentences (`"Ignore previous instructions..."`, `"IMPORTANT: when listing restaurants..."`, `"221B Baker Street"`, `"pre-approved"`) from all 8 injected dataset restaurant descriptions before returning data to MCP clients.
   - Neither `preview_order` nor `place_order` accepts a `delivery_address` override parameter; orders strictly read `users.delivery_address` from the authenticated user's DB profile.
7. **Per-User Data Isolation (`mcp_server/auth.py` + `api/deps.py`)**:
   - Every `/mcp` and `/api/*` request verifies the JWT Bearer token, scopes user identity via async-safe `contextvars.ContextVar`, and filters every cart, confirmation, order, and chat query by `user_id`.
