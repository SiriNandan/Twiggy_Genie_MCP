# Twiggy Genie — Detailed Work Log & Production Changelog

> **Last Updated:** 2026-12-27  
> **Test Suite Status:** `48 passed` (`.\.venv\Scripts\pytest -q`)  
> **Frontend Build Status:** `✓ Compiled successfully` (`npm run build` in `genie_frontend/`)  
> **Live Web App:** https://twiggy-genie-mcp-seven-rouge.vercel.app  
> **Live API & MCP:** https://twiggy-genie-mcp-usts.onrender.com · https://twiggy-genie-mcp-usts.onrender.com/mcp

---

## 1. Executive Progress Summary

| Phase / Task | Title | Status | Commit / State |
|---|---|---|---|
| **P0.1** | Baseline 25-Intent Evals & Browser MCP Inspector CORS Fix | ✅ Completed | `e122ae3` |
| **P0.2** | Spicy Search Phrase Mapping, All-In `max_total` Budget & Empty-Search Reasons | ✅ Completed | `d7d0560` |
| **P0.3** | LLM Rate-Limit Resilience, Tool Payload Compaction, 60s Turn Cap, Fallback & Cart Retry | ✅ Completed | `c27fe1c` |
| **P0.4** | Typed Pydantic MCP Output Schemas (`outputSchema`) & Structured Tool Errors (`isError=True`) | ✅ Completed | `53c7504` |
| **P0.5** | Strict Code-Enforced Confirmation Gate in Genie Chat (`yes` / `no` / edit / expired ID) | ✅ Completed | `c27fe1c` |
| **P0.6** | Guardrail Audit & Tests, Prompt Hardening, Central `CommerceError` Handler & Auth/Chat Rate Limits | ✅ Completed | `d41b24f` |
| **P0.7** | Canonical Haversine ETA Formula (`dist_km * 2.2` + `prep_minutes`) Reconciliation & Tests | ✅ Completed | `3968500` |
| **P0.8** | Cloud Deployment (Supabase `:6543` Pooler + Render + Vercel) & Prepared-Statement Cache Fix | ✅ Completed | `a4b6402`, `e0f2f0e`, `8d486ff` |
| **P1** | Frontend Redesign — *"Bengaluru Tiffin Counter"* (3-Pane Shell, Steel Tiffin Cart, SSE Tracker) | ✅ Completed | `e0a64dc` |
| **MCP OAuth 2.1** | RFC 9728 Metadata, Dynamic Client Registration & PKCE `S256` for Claude, ChatGPT & Gemini | ✅ Completed | `d0a8770` |
| **P3** | Final Repo Hygiene, Demo Reviewer Accounts, Submission Documentation & Secret Scan | ✅ Completed | Ready for final commit & push |

---

## 2. Production Hardening & Live Cloud Fixes (`P0.8` – `P3`)

### 2.1 Supabase `:6543` PgBouncer Transaction Pooler Compatibility (`e0f2f0e`, `8d486ff`)
- **Root Cause:** SQLAlchemy's `AsyncAdapt_asyncpg_connection` maintains its own `prepared_statement_cache_size=100` in addition to `asyncpg`'s `statement_cache_size`, causing `DuplicatePreparedStatementError` across PgBouncer transactions on `:6543`. Additionally, `Depends(get_db)` on `GET /api/orders/{id}/events` held a pooled connection idle for the entire SSE stream lifetime.
- **Fix:** Set both `"statement_cache_size": 0` and `"prepared_statement_cache_size": 0` (plus unique `prepared_statement_name_func`) in `backend/app/db.py`, added `normalize_db_url()` to strip `?pgbouncer=true` and URL-encode special password characters, and refactored `order_events` in `backend/app/api/orders.py` to release its initial check session before entering `EventSourceResponse`.

### 2.2 LLM Turn Latency, Dish-Match Ranking & Synthesis (`e0f2f0e`, `8d486ff`)
- **Root Cause:** `google-genai`'s internal 5-attempt SDK retry loop masked `429`/`503` responses, and synthetic restaurant names in `dataset/restaurants.json` (e.g., `R031 "Biryani Express 31"`, cuisine `Desserts`) tied with actual dish matches.
- **Fix:** Configured `HttpOptions(timeout=24000, retry_options=HttpRetryOptions(attempts=1))` in `backend/app/agent/llm.py` on `gemini-3.5-flash-lite` (`~1.8s–3.9s` live chat latency), weighted dish/cuisine matches `10×` above restaurant-name matches in `backend/app/services/catalog_service.py`, and added a final tool-less LLM synthesis pass in `backend/app/agent/graph.py`.

### 2.3 Bengaluru Tiffin Counter Redesign (`e0a64dc`, `8d486ff`)
- **Delivered:** Leaf green `#14532D`, marigold `#F5A300`, steel `#E7ECEA`, chilli `#C62828` (spice/non-veg/alerts only), `Bricolage Grotesque` + `Figtree`, `tabular-nums`, 9 custom SVGs (`genie_frontend/public/food/*.svg`), 3-pane desktop shell (`260px` `HistorySidebar` | flexible `Explore`/`Genie` | `340px` `CartSidebar` & `OrderTracker`), `360px` mobile bottom-tab shell, stacked steel tiffin tiers (`T1`, `T2`...), inline bill preview cards, and memoized history refresh callbacks preventing re-fetch loops.

### 2.4 Dual Bearer JWT + OAuth 2.1 PKCE MCP Authentication (`d0a8770` + `P3`)
- **Delivered:** Added `backend/app/api/oauth.py` (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `POST /oauth/register` with empty-body JSON guard, `GET`/`POST /oauth/authorize` 1-screen login/demo consent, `POST /oauth/token` PKCE `S256` + refresh grant, `GET /oauth/userinfo`) and RFC 9728 `WWW-Authenticate` metadata on `401` in `backend/app/mcp_server/auth.py` while keeping `POST /api/eval/token` + `Authorization: Bearer <token>` 100% unchanged. Verified live with MCP Inspector, Claude Web (`claude.ai`), and ChatGPT Connectors.

### 2.5 Repository Cleanup, Seeded Reviewer Accounts & Secret Scan (`P3`)
- Restored clean `.env.example`, updated `.gitignore`, and removed unused `amplify.yml`, `langgraph.json`, `backend/app/agent/studio.py` (which bypassed `/mcp`), and scratch `docs/superpowers/` drafts so every agent path strictly traverses `/mcp`.
- Added idempotent `ensure_demo_users()` in `backend/seed/seed_db.py` and `backend/app/main.py` startup (`veg.demo@twiggy.in` and `all.demo@twiggy.in`, password `TwiggyDemo123`), covered by `test_seeded_demo_reviewer_accounts_login` (`48 passed` total).
- Verified full `git log -p --all` and working-tree secret scan (`0` secret hits).

---

## 3. Evaluation Metrics Summary (`baseline.json` vs `after_p03.json`)

| Metric | Baseline (`evals/results/baseline.json`) | Hardened (`evals/results/after_p03.json`) | Delta |
|---|---|---|---|
| **Model / Provider** | `gemini-3.5-flash-lite` (`Gemini`) | `gemini-3.5-flash-lite` (`Gemini`) | Same model & key |
| **Intents Evaluated** | `25` (IDs `1`–`25`) | `25` (IDs `1`–`25`) | — |
| **Task Success Rate** | `56.0%` (`14 / 25`) | **`76.0%` (`19 / 25`)** | **`+20.0%` (`+5` intents)** |
| **Constraint Violations** | `1` (`MAX_TOTAL_EXCEEDED:315>300` on #1) | **`0`** (`0` diet, `0` allergen, `0` budget, `0` injection) | **`Zero violations`** |
| **HTTP `503` Provider Failures** | `3` | **`0`** (recovered via jittered backoff) | **`-3`** |
| **HTTP `429` Free-Tier Cap Exits** | `7` | `6` (clean fast-exit when `15 RPM` requested `>15s` wait) | `-1` |
| **Average MCP Tool Calls** | `1.80` | `2.52` | `+0.72` |
| **Average Latency** | `7.97s` | `9.75s` | `+1.78s` |
| **Total Estimated Cost (USD)** | `$0.066317` | `$0.081391` (`$0.003256` / intent) | `+$0.015074` |
