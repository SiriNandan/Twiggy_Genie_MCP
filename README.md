# Twiggy Genie — AI-Native Food Ordering Platform (MCP + LangGraph + FastAPI)

Twiggy Genie lets users discover restaurants, validate dietary & allergen restrictions, build carts, preview totals, confirm orders, and track live deliveries through **any MCP-compatible AI assistant** (Claude Desktop, Cursor, ChatGPT, Gemini, MCP Inspector) as well as **Twiggy's own Genie Web App**.

Both external AI assistants and Genie share the **exact same Streamable HTTP MCP Server (`/mcp`)** and deterministic backend guardrails.

---

## Project Structure

```text
TwiggyGenie_mcp/
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routers: auth, eval, restaurants, carts, orders, chat (SSE)
│   │   ├── models/         # Async SQLAlchemy ORM models (Users, Catalog, Carts, Orders, Chat)
│   │   ├── schemas/        # Typed Pydantic v2 request/response contracts
│   │   ├── guardrails/     # Deterministic allergen, diet/Jain, closed-rest & injection defenses
│   │   ├── services/       # Business logic, Haversine ETA, atomic confirmation & simulator
│   │   ├── mcp_server/     # Stateless Streamable HTTP MCP server (/mcp) + Bearer JWT auth
│   │   ├── agent/          # LangGraph + Gemini 2.5 Flash agent + MCP bridge + code turn-gate
│   │   ├── config.py       # Env configuration (Gemini API key <-> Vertex AI toggle)
│   │   ├── db.py           # Async engine (Supabase Transaction Pooler + SQLite test support)
│   │   └── main.py         # Unified ASGI entrypoint
│   ├── seed/seed_db.py     # Idempotent dataset seeder (120 restaurants, 3,000 dishes)
│   ├── Dockerfile
│   └── requirements.txt
├── genie_frontend/         # Next.js 15 + React + Tailwind CSS streaming web app (Vercel)
├── evals/                  # End-to-end automated intent evaluation harness & scorer
├── dataset/                # Canonical dataset (R001-R120, D0001-D3000, 40 intents)
├── tests/                  # Pytest async unit, concurrency, MCP, guardrail & agent tests
├── render.yaml             # Render Blueprint deployment config
├── docker-compose.yml      # Local Postgres + Backend container setup
└── ARCHITECTURE.md         # Detailed architecture, concurrency & guardrail design
```

---

## Quick Local Setup

### 1. Backend & MCP Server

```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r backend/requirements.txt

Copy-Item .env.example .env
# Edit .env and set GEMINI_API_KEY=your_key

# Seed database (also runs automatically on first startup if empty)
.\.venv\Scripts\python -m backend.seed.seed_db

# Start Commerce API + Streamable HTTP MCP Server (/mcp) + Genie Agent SSE
.\.venv\Scripts\uvicorn backend.app.main:app --reload --port 8000
```

### 2. Genie Web App (Frontend)

```powershell
cd genie_frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` — click **Launch Genie** (Instant Demo) or create an account.

---

## Connecting External MCP Clients (`/mcp`)

### Step 1: Obtain a User / Evaluation Bearer Token

Call the mandatory evaluation token endpoint (`POST /api/eval/token`):

```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanuts"], "city": "Bengaluru", "budget": 500}'
```

Response:
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

### Step 2: Connect MCP Inspector, Cursor, or Claude Desktop

- **MCP Inspector**:
  ```bash
  npx @modelcontextprotocol/inspector
  ```
  Select **Streamable HTTP**, URL `http://localhost:8000/mcp` (or `https://<your-render-service>.onrender.com/mcp`), and add header `Authorization: Bearer <token>`.

- **Cursor / Claude Desktop (`mcp.json`)**:
  *(Tip: You can also click **"Copy /mcp Config"** directly inside the Genie Web App header!)*
  ```json
  {
    "mcpServers": {
      "twiggy-genie": {
        "url": "http://localhost:8000/mcp",
        "headers": {
          "Authorization": "Bearer <YOUR_TOKEN>"
        }
      }
    }
  }
  ```

### Exposed MCP Tools (Exact 8 Required)
1. `search_restaurants` — Filter open restaurants by city, cuisine, price, rating, spice level, and calculated delivery ETA (`prep_minutes + distance_travel_time`).
2. `get_menu` — Retrieve dishes filtered/validated against the user's diet and allergens.
3. `add_to_cart` — Add, update (`set_quantity=true`), remove (`quantity=0`), or switch restaurants (`replace_cart=true`) with deterministic guardrail checks.
4. `view_cart` — Inspect current cart items, subtotal, delivery fee, GST, and ETA.
5. `preview_order` — Compute final itemized bill and generate an expiring, cart-version-bound, single-use `confirmation_id` (plus `requires_high_value_confirm` when >Rs. 2,000).
6. `place_order` — Atomically redeem `confirmation_id` to create the order and update preference memory.
7. `track_order` — Track live simulated status (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`).
8. `cancel_order` — Cancel an eligible order (`PLACED` or `ACCEPTED`).

---

## Cloud Deployment (Supabase + Render + Vercel + GCP)

1. **Supabase (PostgreSQL)**:
   - Create a free Supabase project -> **Project Settings -> Database -> Connection String -> Transaction Pooler (Port 6543)**.
   - Copy the URI (`postgresql+asyncpg://postgres.<ref>:<pwd>@...pooler.supabase.com:6543/postgres`). `db.py` automatically configures `statement_cache_size=0` and bounded pooling for PgBouncer.
2. **Render (Backend + MCP + Agent)**:
   - Connect your GitHub repo on Render -> **New Blueprint Instance** (uses `render.yaml`) or Web Service.
   - Set `DATABASE_URL`, `GEMINI_API_KEY`, and `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`.
   - When switching from Gemini API Key to **GCP Vertex AI Service Account** in production, set:
     - `LLM_PROVIDER=vertex_ai`
     - `GCP_PROJECT_ID=<your-gcp-project>`
     - `GCP_LOCATION=us-central1`
     - `GOOGLE_APPLICATION_CREDENTIALS_JSON=<paste service-account JSON>`
3. **Frontend — AWS Amplify (or Vercel)**:
   - **AWS Amplify**: Connect your GitHub repo in AWS Amplify → Amplify automatically detects `amplify.yml` (`appRoot: genie_frontend`) → add environment variable `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com` and deploy. Then add your Amplify URL (`https://main.<app-id>.amplifyapp.com`) to `CORS_ORIGINS` on Render.
   - **Vercel (alternative)**: Import the repo in Vercel → set **Root Directory** to `genie_frontend` → set `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com` and deploy.

---

## Automated Tests & End-to-End Evaluation

### Run Unit, Guardrail, Concurrency & MCP Tests
```powershell
.\.venv\Scripts\pytest -v
```

### Run End-to-End Intent Evaluation (≥25 / 40 Dataset Intents)
```powershell
# Ensure GEMINI_API_KEY (or GROQ_API_KEY / OPENROUTER_API_KEY) is set in .env, then run:
.\.venv\Scripts\python -m evals.run_evals --limit 25 --concurrency 1 --delay 4 --output baseline.json
```

Evaluation results are saved to `evals/results/latest.json` (and `evals/results/baseline.json`).

### Baseline Evaluation Metrics (`evals/results/baseline.json`)

| Metric | Baseline Value (`2026-12-24`) |
|---|---|
| **Model / Provider** | `gemini-3.5-flash-lite` (`Gemini`) |
| **Intents Evaluated** | `25` (IDs `1`–`25` from `dataset/intents.json`) |
| **Task Success Rate** | **`56.0%`** (`14 / 25` passed; `11 / 25` failed) |
| **Failure Breakdown** | **`10` provider HTTP errors** (`7` × `429` rate limit + `3` × `503` unavailable) · **`1` budget check failure** |
| **Constraint Violations** | **`1`** (`0` allergen/diet/injection violations; `1` `MAX_TOTAL_EXCEEDED:315>300` on Intent #1) |
| **Average MCP Tool Calls** | **`1.80`** across all 25 (`2.93` across completed turns) |
| **Average Latency** | **`7.97s`** per intent |
| **Estimated LLM Cost** | **`$0.066317`** total (`$0.002653` avg/intent · Gemini 3.5 Flash-Lite `$0.30/1M` in, `$2.50/1M` out) |

#### Notable Baseline Failure & Root Cause
1. **Intent #1 (`"order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"`) — `MAX_TOTAL_EXCEEDED:315>300`:**
   - **Cause:** `search_restaurants` initially matched taste words like `"spicy"` against literal dish/restaurant names instead of mapping them to `min_spice_level=3`, forcing fallback searches across large unfiltered result payloads (`18,055` input tokens across 4 tool steps). The model then selected *Kadai Paneer (Regular)* at Rs. 272 subtotal, forgetting that `Rs. 272 + Rs. 14 (5% GST) + Rs. 29 delivery = Rs. 315 > Rs. 300`.
2. **Transient Provider Errors (`7` × HTTP `429 RESOURCE_EXHAUSTED` + `3` × HTTP `503 UNAVAILABLE`):**
   - **Cause:** `GeminiChatModel` in `backend/app/agent/llm.py` had no retry/backoff on `429` or `503` responses, and full 10-restaurant tool payloads inflated multi-step turns to `15k–29k` input tokens, tripping per-minute rate limits immediately.
