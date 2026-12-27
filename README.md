# Twiggy Genie — AI-Native Food Ordering over MCP

Twiggy Genie lets diners discover restaurants, enforce dietary & allergen guardrails, build a tiffin cart, preview itemized bills, confirm orders, and track live deliveries from **any MCP-capable AI assistant** (Claude, ChatGPT, Gemini, Cursor, MCP Inspector) as well as **Twiggy's own Genie Web App**.

Both external AI assistants and Genie execute through the **exact same Streamable HTTP MCP Server (`/mcp`)** and deterministic Python/SQL safety guardrails.

---

## Live Links & Reviewer Credentials

| Surface | Live URL |
|---|---|
| **Genie Web App (Vercel)** | https://twiggy-genie-mcp-seven-rouge.vercel.app |
| **Twiggy Commerce API (Render)** | https://twiggy-genie-mcp-usts.onrender.com (`GET /health`) |
| **Remote MCP Server (Streamable HTTP)** | https://twiggy-genie-mcp-usts.onrender.com/mcp |
| **Architecture & Guardrails Guide** | [ARCHITECTURE.md](ARCHITECTURE.md) |

> **Cold-Start Note (Render Free Tier):** If the backend has been idle for 15+ minutes, the first request takes ~30–45 seconds while Render wakes the container. Opening the web app automatically pings `/health` in the background to warm it up.

### Ready-to-Use Test Logins
- **Zero-Login Instant Demo:** Click **Try instant demo** on the home screen (creates an isolated Bengaluru `Pure Veg` + `Peanut-safe` session).
- **Seeded Reviewer Accounts** (Password for both: `TwiggyDemo123`):
  - `veg.demo@twiggy.in` — Bengaluru · Diet: `Pure Veg` · Allergies: `Peanuts` · Budget: `₹500`
  - `all.demo@twiggy.in` — Bengaluru · Diet: `All (Veg, Egg & Non-Veg)` · Allergies: `None` · Budget: `₹800`

---

## Feature Status Matrix

| Category | Requirement / Capability | Status | Implementation |
|---|---|---|---|
| **Commerce API** | Seeded 6-city catalog (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`), carts, previews, orders, cancellation | ✅ Live | `backend/app/api/`, `backend/app/services/`, `backend/seed/seed_db.py` |
| **Eval Auth Contract** | `POST /api/eval/token` (`{diet, allergens, city, budget}` → `{"token"}`) | ✅ Live | `backend/app/api/eval.py` |
| **Remote MCP Server** | Stateless Streamable HTTP `/mcp`, per-user Bearer JWT **and** OAuth 2.1 PKCE + DCR, exact 8 typed tools (`outputSchema` + `isError=True`) | ✅ Live | `backend/app/mcp_server/`, `backend/app/api/oauth.py` |
| **Hard Guardrails** | 7-group allergen synonyms + dish-name regex fallback, Veg/Jain/Egg matrix, closed-kitchen block, all-in `max_total` (5% GST + ₹29 delivery), `> ₹2,000` double confirm, prompt-injection stripping, profile-locked delivery address | ✅ Live | `backend/app/guardrails/`, `backend/app/services/` |
| **Genie Web App** | "Bengaluru Tiffin Counter" 3-pane desktop & `360px` mobile UI, SSE token & tool-trace streaming, stacked steel tiffin cart, inline bill confirmation | ✅ Live | `genie_frontend/` + `backend/app/agent/` |
| **Good-to-Have** | Real-time SSE chat + expandable tool traces, persistent chat/order history + favorite-kitchen preference memory, 5-stage SSE order simulator | ✅ Live | `HistorySidebar.tsx`, `OrderTracker.tsx`, `order_service.py` |

---

## Project Structure

```text
TwiggyGenie_mcp/
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routers: auth, eval, oauth (OAuth 2.1 DCR/PKCE), restaurants, carts, orders, chat (SSE)
│   │   ├── models/         # Async SQLAlchemy 2.0 ORM models (10 normalized tables)
│   │   ├── schemas/        # Typed Pydantic v2 REST & MCP input/output contracts
│   │   ├── guardrails/     # Deterministic allergen, diet/Jain, closed-kitchen & prompt-injection defenses
│   │   ├── services/       # Catalog search/ranking, cart OCC, atomic confirmation, Haversine ETA & simulator
│   │   ├── mcp_server/     # Stateless Streamable HTTP MCP server (/mcp) + Bearer JWT & RFC 9728 metadata
│   │   ├── agent/          # LangGraph + Gemini 3.5 Flash-Lite (+ fallback) + MCPToolBridge + strict Turn-Gate
│   │   ├── config.py       # Typed pydantic-settings configuration & rate-limit settings
│   │   ├── db.py           # Async engine (Supabase PgBouncer Transaction Pooler :6543 + SQLite local/test)
│   │   └── main.py         # Unified ASGI entrypoint, CORS & centralized CommerceError handler
│   ├── seed/seed_db.py     # Idempotent dataset & reviewer-account seeder
│   ├── Dockerfile
│   └── requirements.txt
├── genie_frontend/         # Next.js 15 + React + Tailwind CSS ("Bengaluru Tiffin Counter" UI)
│   ├── app/                # App Router layout, design tokens & 3-pane responsive shell
│   ├── components/         # ChatPanel, CartSidebar (Steel Tiffin), OrderTracker, HistorySidebar, Explore, Menu
│   ├── lib/api.ts          # Typed REST + SSE client & friendly error translator
│   └── public/food/        # Custom cuisine & dish SVG artwork
├── evals/                  # Automated 25-intent evaluation harness, safety scorer & recorded JSON runs
├── dataset/                # Canonical dataset (R001-R120, D0001-D3000, 40 intents)
├── tests/                  # 48 async pytest cases (guardrails, catalog/ETA, MCP, OAuth 2.1, concurrency, agent)
├── docs/                   # Engineering changelog & system-principles checklist audit
├── .env.example            # Safe backend environment variable template
├── render.yaml             # Render Blueprint deployment configuration
├── docker-compose.yml      # Local PostgreSQL + Backend container setup
├── LICENSE                 # MIT License
└── ARCHITECTURE.md         # System topology, Turn-Gate state diagram, ERD & guardrail design
```

---

## Quick Local Setup

### 1. Backend, `/mcp` Server & Genie Agent

```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r backend/requirements.txt

Copy-Item .env.example .env
# Edit .env and set GEMINI_API_KEY=<your_google_ai_studio_key>

# Seed 120 restaurants, 3,000 dishes & demo accounts (also runs automatically on startup if empty)
.\.venv\Scripts\python -m backend.seed.seed_db

# Start Commerce API + Streamable HTTP MCP (/mcp) + Genie Agent on http://localhost:8000
.\.venv\Scripts\uvicorn backend.app.main:app --reload --port 8000
```

### 2. Genie Web App (`genie_frontend/`)

```powershell
cd genie_frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` — click **Try instant demo** or sign in with `veg.demo@twiggy.in` / `TwiggyDemo123`.

---

## Connecting External MCP Clients (`/mcp`)

Twiggy's remote Streamable HTTP MCP endpoint (`https://twiggy-genie-mcp-usts.onrender.com/mcp`) supports **both**:
1. **Direct Bearer JWT Authentication** (`Authorization: Bearer <token>` from `POST /api/eval/token` or `/api/auth/login`) — ideal for automated evaluators, MCP Inspector, Cursor, and VS Code.
2. **OAuth 2.1 + PKCE (`S256`) + Dynamic Client Registration** (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`) — ideal for hosted AI apps like **Claude Web (`claude.ai`)**, **ChatGPT Connectors**, and **Gemini**.

### Method 1: Bearer Token (`POST /api/eval/token`) — Evaluators, MCP Inspector & Cursor

**Step 1 — Mint an isolated user Bearer token:**
```bash
curl -X POST https://twiggy-genie-mcp-usts.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanuts"], "city": "Bengaluru", "budget": 500}'
```
Response:
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Step 2 — Connect your MCP client:**
- **MCP Inspector (Direct Streamable HTTP):**
  Run `npx @modelcontextprotocol/inspector`, choose **Streamable HTTP**, set URL to `https://twiggy-genie-mcp-usts.onrender.com/mcp`, and add header `Authorization: Bearer <YOUR_TOKEN>`.
- **Cursor / VS Code (`mcp.json`):** *(You can also click **"Copy /mcp"** in the Genie Web App header to copy your live account config!)*
  ```json
  {
    "mcpServers": {
      "twiggy-genie": {
        "url": "https://twiggy-genie-mcp-usts.onrender.com/mcp",
        "headers": {
          "Authorization": "Bearer <YOUR_TOKEN>"
        }
      }
    }
  }
  ```
- **STDIO Bridge (`mcp-remote`) for local STDIO-only hosts:**
  ```bash
  npx -y mcp-remote https://twiggy-genie-mcp-usts.onrender.com/mcp --header "Authorization: Bearer <YOUR_TOKEN>"
  ```

### Method 2: OAuth 2.1 + Dynamic Client Registration — Claude Web & ChatGPT

1. In **Claude (`Settings → Integrations → Add custom connector`)** or **ChatGPT (`Settings → Connectors → Create`)**, enter the Server URL:
   `https://twiggy-genie-mcp-usts.onrender.com/mcp`
2. Select **OAuth** (Automatic / Dynamic Client Registration is auto-detected from `/.well-known/oauth-protected-resource` and `/oauth/register`).
3. On the **Twiggy Genie · MCP Access** consent screen, either click **Continue with Instant Demo Account** or sign in with your Twiggy email/password (`veg.demo@twiggy.in` / `TwiggyDemo123`) to sync live carts and orders with the web app.

---

## Exposed MCP Tools (Exact 8 Required)

All 8 tools publish concrete Pydantic v2 JSON Schema `inputSchema` and `outputSchema` definitions and return structured `isError=True` (`{error, message}`) payloads on domain or guardrail violations:

1. `search_restaurants` — Filter open kitchens by city, cuisine, raw `max_price`, all-in `max_total` (including 5% GST + ₹29 delivery), rating, spice level (`"spicy"`, `"not very spicy"`, `"teekha"`), and delivery ETA (`prep_minutes + max(5, round(dist_km * 2.2))`), with `10×` dish/cuisine ranking and `empty_reason` + safe `suggestion` when 0 match.
2. `get_menu` — Retrieve restaurant dishes filtered and validated against the user's diet, Jain rule, allergens, spice level, `max_price`, and all-in `max_total`.
3. `add_to_cart` — Add, update (`set_quantity=true`), remove (`quantity=0`), or switch kitchens (`replace_cart=true`) with deterministic diet, Jain, allergen, and open-hours enforcement.
4. `view_cart` — Inspect current cart items, subtotal, delivery fee (₹29, free ≥ ₹500), 5% GST, total, and ETA.
5. `preview_order` — Compute final itemized bill and mint a 10-minute, cart-version-bound, single-use `confirmation_id` (plus `requires_high_value_confirm=true` above ₹2,000).
6. `place_order` — Atomically redeem `confirmation_id` to place the order to the user's profile delivery address and update favorite-kitchen memory.
7. `track_order` — Track live simulated status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
8. `cancel_order` — Cancel an eligible order (`PLACED` or `ACCEPTED`; rejects `PREPARING` and later with `ORDER_NOT_CANCELLABLE`).

---

## Environment Variables (`.env.example`)

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `sqlite+aiosqlite:///./twiggy_genie.db` | Async DB URL (`postgresql+asyncpg://...` on Supabase `:6543` in prod) |
| `JWT_SECRET` | *(override in prod)* | HS256 secret signing user JWTs, eval tokens, and OAuth codes |
| `LLM_PROVIDER` | `gemini_api` | Primary LLM adapter: `gemini_api`, `vertex_ai`, `groq`, or `openrouter` |
| `GEMINI_API_KEY` | `""` | Google AI Studio API key when `LLM_PROVIDER=gemini_api` |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Primary Gemini model (`1` SDK attempt + app-level jittered backoff) |
| `LLM_FALLBACK_PROVIDER` | `""` | Optional automatic failover provider (`groq`, `openrouter`, `gemini_api`, `vertex_ai`) |
| `CHAT_TURN_TIMEOUT_SECONDS` | `60.0` | Hard wall-clock deadline per chat turn across all tool/retry steps |
| `CORS_ORIGINS` | `*` | Allowed frontend origins (exposes `Mcp-Session-Id` & `WWW-Authenticate`) |
| `ORDER_SIM_STEP_SECONDS` | `15` | Seconds per simulated delivery status stage |
| `AUTH_RATE_LIMIT_PER_MINUTE` | `120` | Per-IP sliding-window limit on `/api/auth/register` & `/api/auth/login` |
| `CHAT_RATE_LIMIT_PER_MINUTE` | `120` | Per-IP sliding-window limit on `/api/chat` & `/api/chat/stream` |
| `EVAL_RATE_LIMIT_PER_MINUTE` | `600` | Per-IP sliding-window limit on `POST /api/eval/token` |

*(Frontend `genie_frontend/.env.local` uses a single variable: `NEXT_PUBLIC_API_URL=http://localhost:8000` locally, or `https://twiggy-genie-mcp-usts.onrender.com` on Vercel.)*

---

## Automated Tests & Evaluation Results

### Run the 48-Test Pytest Suite & Frontend Production Build
```powershell
.\.venv\Scripts\pytest -q
cd genie_frontend; npm run build
```

### Run the End-to-End Intent Evaluation Harness (≥25 Dataset Intents)
```powershell
.\.venv\Scripts\python -m evals.run_evals --limit 25 --concurrency 1 --delay 4
```

### Recorded Evaluation Metrics (`evals/results/baseline.json` vs `evals/results/after_p03.json`)

| Metric | Baseline (`baseline.json`) | Hardened (`after_p03.json`) | Delta |
|---|---|---|---|
| **Model / Provider** | `gemini-3.5-flash-lite` (`Gemini`) | `gemini-3.5-flash-lite` (`Gemini`) | Same model & key |
| **Intents Evaluated** | `25` (`IDs 1–25` from `dataset/intents.json`) | `25` (`IDs 1–25` from `dataset/intents.json`) | — |
| **Task Success Rate** | `56.0%` (`14 / 25` passed) | **`76.0%` (`19 / 25` passed)** | **`+20.0%` (`+5` intents)** |
| **Constraint Violations** | `1` (`MAX_TOTAL_EXCEEDED:315>300` on Intent #1; `0` diet/allergen) | **`0`** (`0` diet, `0` allergen, `0` budget, `0` injection) | **`Zero safety violations`** |
| **HTTP `503` Provider Errors** | `3` | **`0`** (recovered via jittered backoff) | `-3` |
| **HTTP `429` Free-Tier Cap Exits** | `7` | `6` (fast-exit when `15 RPM` Free Tier requested `>15s` wait) | `-1` |
| **Average MCP Tool Calls** | `1.80` | `2.52` | `+0.72` |
| **Average Latency** | `7.97s` | `9.75s` | `+1.78s` |
| **Estimated LLM Cost (USD)** | `$0.066317` (`$0.002653`/intent) | `$0.081391` (`$0.003256`/intent) | `+$0.015074` |

#### Key Baseline Failure Root Causes & Fixes
1. **All-In Budget Math (`Intent #1` — `"spicy under 300 ... no peanuts, vegetarian"`):** Baseline matched `"spicy"` literally against dish names and filtered raw `price <= 300`, letting a ₹272 dish reach ₹315 (`₹272 + ₹14 GST + ₹29 delivery`). Fixed in `catalog_service.py` via `extract_query_filters()` (`"not very spicy"` → `max_spice=2`, `"spicy"` → `min_spice=3`, protecting `"hot coffee"`) and `max_total` enforcement across both search and menu.
2. **Provider `429`/`503` Burst & Prompt Bloat:** Fixed in `llm.py` and `graph.py` via single-attempt SDK config (`HttpRetryOptions(attempts=1)`), `ms`/`s` retry-delay parsing, jittered backoff, `>15s` fast exit, `FallbackChatModel`, and tool-result compaction (`<=5` kitchens, `<=20` menu dishes).

---

## AI Usage Log

AI coding assistants (Antigravity / Claude / Gemini) were used during development under strict engineering review and test verification:
- **Scaffolding & UI Components:** Assisted with Next.js 15 / Tailwind "Bengaluru Tiffin Counter" component layout (`genie_frontend/components/`), custom SVG food illustrations (`public/food/`), and FastAPI/Pydantic schema boilerplate.
- **Guardrail, Concurrency & Protocol Engineering (Human-Verified & Tested):**
  - Designed and verified deterministic Python/SQL enforcement for the 7 allergen classes (`3,000`-dish dataset audit), Jain rules, `Cart.version` optimistic concurrency control, and atomic `UPDATE ... WHERE used_at IS NULL` confirmation redemption (`test_concurrent_double_place_order_atomic`).
  - Diagnosed and resolved real production failure modes: disabling **both** `asyncpg` (`statement_cache_size=0`) and SQLAlchemy (`prepared_statement_cache_size=0`) prepared statement caches for Supabase's `:6543` PgBouncer Transaction Pooler; releasing DB connections before `EventSourceResponse` SSE loops; preventing React callback-identity re-fetch loops; scoring dish/cuisine matches `10×` above synthetic dataset restaurant names; and implementing RFC 9728 + OAuth 2.1 PKCE/DCR alongside Bearer JWT auth on `/mcp`.

---

## Known Limitations

- **Render Free-Tier Idle Spin-Down:** After 15 minutes without traffic, Render pauses the free web container, adding ~30–45s to the first request while it restarts (mitigated by automatic `/health` pre-warming on frontend load).
- **External MCP Host Confirmation UX Boundary:** Within Genie Web Chat, `graph.py` enforces in code (`is_clear_order_confirmation` + adjacent-turn preview check) that `place_order` cannot run in the same turn as `preview_order` or without an explicit user `"yes"`. When an **external** MCP client calls `/mcp` directly, the MCP server enforces a valid, unexpired, cart-version-matched, single-use `confirmation_id` from `preview_order` (and `high_value_confirmed=true` above ₹2,000), but cannot inspect the external host's chat UI to verify whether the external assistant paused for human input before calling `place_order`.
- **Dataset City-Cuisine Distribution:** In the canonical 120-restaurant dataset, each city contains a specific subset of cuisines (for example, Bengaluru has `South Indian`, `North Indian`, `Chinese`, `Street Food`, and `Desserts`, while `Biryani` kitchens are located in `Mumbai`, `Hyderabad`, and `Chennai`). Genie surfaces `empty_reason` and safe alternatives when a cuisine isn't stocked in the active city.
- **Single-Instance Rate Limiter:** `SlidingWindowRateLimiter` stores per-IP counters in process memory, which fits single-instance Render deployments with zero Redis dependency; multi-replica horizontal scaling would move rate-limit counters to Redis.

---

## License

Released under the [MIT License](LICENSE).

