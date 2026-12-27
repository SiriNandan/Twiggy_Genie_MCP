import base64
from datetime import datetime, timedelta, timezone
import hashlib
import html
import secrets
import time
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.api.deps import get_current_user
from backend.app.config import get_settings
from backend.app.db import get_db
from backend.app.models import User
from backend.app.services.auth_service import (
    create_access_token,
    resolve_city_defaults,
    verify_password,
)

router = APIRouter(tags=["mcp-oauth"])

_ALLOWED_REDIRECT_SCHEMES = {"https", "http"}


def get_public_origin(request: Request) -> str:
    """Resolve external scheme + host behind Render/Cloudflare reverse proxies."""
    host = (
        request.headers.get("x-forwarded-host")
        or request.headers.get("host")
        or request.url.netloc
        or "localhost:8000"
    ).split(",")[0].strip()
    forwarded_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    if forwarded_proto in ("https", "http"):
        scheme = forwarded_proto
    elif host.startswith(("localhost", "127.0.0.1", "test")):
        scheme = request.url.scheme or "http"
    else:
        scheme = "https"
    return f"{scheme}://{host}"


def _is_safe_redirect_uri(uri: str) -> bool:
    if not uri:
        return False
    parts = urlsplit(uri)
    if parts.scheme.lower() not in _ALLOWED_REDIRECT_SCHEMES or not parts.netloc:
        return False
    if parts.scheme.lower() == "http":
        host_only = parts.hostname or ""
        return host_only in ("localhost", "127.0.0.1", "::1", "test")
    return True


def _append_query_params(url: str, extra: dict[str, str]) -> str:
    parts = urlsplit(url)
    existing = list(parse_qsl(parts.query, keep_blank_values=True))
    existing.extend((k, v) for k, v in extra.items() if v is not None)
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(existing), parts.fragment))


def _create_signed_oauth_token(claims: dict[str, Any], ttl_seconds: int) -> str:
    settings = get_settings()
    payload = {
        **claims,
        "exp": datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def _decode_signed_oauth_token(token: str, expected_type: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError as exc:
        raise ValueError("Invalid or expired OAuth token") from exc
    if data.get("typ") != expected_type or not data.get("sub"):
        raise ValueError("Unexpected OAuth token type")
    return data


def _verify_pkce(code_verifier: str, challenge: str, method: str) -> bool:
    m = (method or "S256").upper()
    if m == "PLAIN":
        return secrets.compare_digest(code_verifier, challenge)
    if m == "S256":
        digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
        computed = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
        return secrets.compare_digest(computed, challenge)
    return False


@router.get("/.well-known/oauth-protected-resource")
@router.get("/.well-known/oauth-protected-resource/mcp")
async def oauth_protected_resource_metadata(request: Request) -> dict[str, Any]:
    origin = get_public_origin(request)
    return {
        "resource": f"{origin}/mcp",
        "authorization_servers": [origin],
        "bearer_methods_supported": ["header"],
        "scopes_supported": ["mcp:tools", "openid", "profile", "email"],
    }


@router.get("/.well-known/oauth-authorization-server")
@router.get("/.well-known/oauth-authorization-server/mcp")
@router.get("/.well-known/openid-configuration")
async def oauth_authorization_server_metadata(request: Request) -> dict[str, Any]:
    origin = get_public_origin(request)
    return {
        "issuer": origin,
        "authorization_endpoint": f"{origin}/oauth/authorize",
        "token_endpoint": f"{origin}/oauth/token",
        "registration_endpoint": f"{origin}/oauth/register",
        "userinfo_endpoint": f"{origin}/oauth/userinfo",
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "token_endpoint_auth_methods_supported": [
            "none",
            "client_secret_post",
            "client_secret_basic",
        ],
        "code_challenge_methods_supported": ["S256", "plain"],
        "scopes_supported": ["mcp:tools", "openid", "profile", "email"],
    }


@router.post("/oauth/register", status_code=status.HTTP_201_CREATED)
async def oauth_dynamic_client_register(request: Request) -> dict[str, Any]:
    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}

    redirect_uris = body.get("redirect_uris") or []
    auth_method = str(body.get("token_endpoint_auth_method") or "none")
    client_id = f"twiggy_mcp_{secrets.token_hex(8)}"

    resp: dict[str, Any] = {
        "client_id": client_id,
        "client_id_issued_at": int(time.time()),
        "client_name": str(body.get("client_name") or "MCP Client"),
        "redirect_uris": redirect_uris,
        "grant_types": body.get("grant_types") or ["authorization_code", "refresh_token"],
        "response_types": body.get("response_types") or ["code"],
        "token_endpoint_auth_method": auth_method,
    }
    if auth_method != "none":
        resp["client_secret"] = secrets.token_urlsafe(24)
        resp["client_secret_expires_at"] = 0
    return resp


def _render_authorize_html(
    *,
    client_id: str,
    redirect_uri: str,
    state: str,
    code_challenge: str,
    code_challenge_method: str,
    scope: str,
    error_msg: str | None = None,
) -> str:
    err_block = (
        f'<div style="background:#FEE2E2;border:1px solid #C62828;color:#991B1B;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:14px;">{html.escape(error_msg)}</div>'
        if error_msg
        else ""
    )
    hidden_fields = "".join(
        f'<input type="hidden" name="{k}" value="{html.escape(v)}" />'
        for k, v in {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": code_challenge_method,
            "scope": scope,
        }.items()
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Connect Twiggy Genie MCP</title>
</head>
<body style="margin:0;font-family:system-ui,-apple-system,sans-serif;background:#E7ECEA;color:#17211C;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;">
  <main style="width:100%;max-width:420px;background:#FFFFFF;border-radius:16px;border:1px solid rgba(23,33,28,0.12);overflow:hidden;box-shadow:0 8px 24px rgba(0,0,0,0.08);">
    <div style="background:#14532D;color:#FFFFFF;padding:18px 22px;">
      <div style="font-size:18px;font-weight:700;">Twiggy Genie · MCP Access</div>
      <div style="font-size:12px;opacity:0.85;margin-top:2px;">Authorize Claude, Gemini, ChatGPT, or MCP Inspector</div>
    </div>
    <div style="padding:22px;">
      {err_block}
      <form method="post" action="/oauth/authorize" style="margin-bottom:18px;">
        {hidden_fields}
        <input type="hidden" name="mode" value="demo" />
        <button type="submit" style="width:100%;background:#14532D;color:#FFFFFF;border:none;border-radius:8px;padding:11px 14px;font-size:14px;font-weight:700;cursor:pointer;">
          Continue with Instant Demo Account
        </button>
      </form>

      <div style="text-align:center;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:rgba(23,33,28,0.55);margin:14px 0;">
        Or sign in to sync your live tiffin &amp; orders
      </div>

      <form method="post" action="/oauth/authorize">
        {hidden_fields}
        <input type="hidden" name="mode" value="login" />
        <label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Email</label>
        <input type="email" name="email" required placeholder="you@example.com" style="width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid rgba(23,33,28,0.22);border-radius:8px;font-size:14px;margin-bottom:10px;" />
        <label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Password</label>
        <input type="password" name="password" required placeholder="••••••••" style="width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid rgba(23,33,28,0.22);border-radius:8px;font-size:14px;margin-bottom:14px;" />
        <button type="submit" style="width:100%;background:#F5A300;color:#17211C;border:none;border-radius:8px;padding:10px 14px;font-size:14px;font-weight:700;cursor:pointer;">
          Sign in &amp; Authorize MCP
        </button>
      </form>
    </div>
  </main>
</body>
</html>"""


@router.get("/oauth/authorize", response_class=HTMLResponse)
async def oauth_authorize_get(
    client_id: str = "mcp-client",
    redirect_uri: str = "",
    response_type: str = "code",
    state: str = "",
    code_challenge: str = "",
    code_challenge_method: str = "S256",
    scope: str = "mcp:tools",
) -> HTMLResponse:
    if response_type != "code" or not _is_safe_redirect_uri(redirect_uri):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid response_type or redirect_uri",
        )
    return HTMLResponse(
        _render_authorize_html(
            client_id=client_id,
            redirect_uri=redirect_uri,
            state=state,
            code_challenge=code_challenge,
            code_challenge_method=code_challenge_method,
            scope=scope,
        )
    )


@router.post("/oauth/authorize")
async def oauth_authorize_post(
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    form = await request.form()
    mode = str(form.get("mode") or "login")
    client_id = str(form.get("client_id") or "mcp-client")
    redirect_uri = str(form.get("redirect_uri") or "")
    state = str(form.get("state") or "")
    code_challenge = str(form.get("code_challenge") or "")
    code_challenge_method = str(form.get("code_challenge_method") or "S256")
    scope = str(form.get("scope") or "mcp:tools")

    if not _is_safe_redirect_uri(redirect_uri):
        raise HTTPException(status_code=400, detail="Invalid redirect_uri")

    user: User | None = None
    if mode == "demo":
        city, lat, lng, address = resolve_city_defaults("Bengaluru")
        user = User(
            name="MCP Connected User",
            diet="nonveg",
            allergens=[],
            city=city,
            lat=lat,
            lng=lng,
            delivery_address=address,
            budget=500,
            preferences={},
            is_eval_user=True,
        )
        db.add(user)
        await db.commit()
    else:
        email_norm = str(form.get("email") or "").strip().lower()
        password = str(form.get("password") or "")
        found = await db.scalar(select(User).where(User.email == email_norm))
        if found is None or not verify_password(password, found.password_hash):
            return HTMLResponse(
                _render_authorize_html(
                    client_id=client_id,
                    redirect_uri=redirect_uri,
                    state=state,
                    code_challenge=code_challenge,
                    code_challenge_method=code_challenge_method,
                    scope=scope,
                    error_msg="Invalid email or password. Try again or use Instant Demo Account.",
                ),
                status_code=401,
            )
        user = found

    code = _create_signed_oauth_token(
        {
            "typ": "oauth_code",
            "sub": user.id,
            "cid": client_id,
            "ru": redirect_uri,
            "cc": code_challenge,
            "ccm": code_challenge_method,
            "scp": scope,
        },
        ttl_seconds=300,
    )
    params = {"code": code}
    if state:
        params["state"] = state
    target = _append_query_params(redirect_uri, params)
    return RedirectResponse(url=target, status_code=status.HTTP_302_FOUND)


@router.post("/oauth/token")
async def oauth_token_exchange(request: Request) -> JSONResponse:
    ctype = (request.headers.get("content-type") or "").lower()
    if "application/json" in ctype:
        try:
            raw = await request.json()
        except Exception:
            raw = {}
        data = raw if isinstance(raw, dict) else {}
    else:
        form = await request.form()
        data = {k: str(v) for k, v in form.items()}

    grant_type = str(data.get("grant_type") or "")

    if grant_type == "authorization_code":
        code = str(data.get("code") or "")
        redirect_uri = str(data.get("redirect_uri") or "")
        code_verifier = str(data.get("code_verifier") or "")
        try:
            claims = _decode_signed_oauth_token(code, "oauth_code")
        except ValueError as exc:
            return JSONResponse(
                status_code=400,
                content={"error": "invalid_grant", "error_description": str(exc)},
            )

        if redirect_uri and claims.get("ru") and redirect_uri != claims["ru"]:
            return JSONResponse(
                status_code=400,
                content={"error": "invalid_grant", "error_description": "redirect_uri mismatch"},
            )

        expected_cc = str(claims.get("cc") or "")
        if expected_cc:
            if not code_verifier or not _verify_pkce(
                code_verifier, expected_cc, str(claims.get("ccm") or "S256")
            ):
                return JSONResponse(
                    status_code=400,
                    content={"error": "invalid_grant", "error_description": "PKCE verification failed"},
                )

        user_id = str(claims["sub"])
        access_token = create_access_token(user_id)
        refresh_token = _create_signed_oauth_token(
            {"typ": "oauth_refresh", "sub": user_id, "scp": claims.get("scp") or "mcp:tools"},
            ttl_seconds=30 * 86400,
        )
        return JSONResponse(
            status_code=200,
            headers={"Cache-Control": "no-store"},
            content={
                "access_token": access_token,
                "token_type": "Bearer",
                "expires_in": get_settings().jwt_expire_minutes * 60,
                "refresh_token": refresh_token,
                "scope": str(claims.get("scp") or "mcp:tools"),
            },
        )

    if grant_type == "refresh_token":
        rt = str(data.get("refresh_token") or "")
        try:
            claims = _decode_signed_oauth_token(rt, "oauth_refresh")
        except ValueError as exc:
            return JSONResponse(
                status_code=400,
                content={"error": "invalid_grant", "error_description": str(exc)},
            )
        user_id = str(claims["sub"])
        access_token = create_access_token(user_id)
        return JSONResponse(
            status_code=200,
            headers={"Cache-Control": "no-store"},
            content={
                "access_token": access_token,
                "token_type": "Bearer",
                "expires_in": get_settings().jwt_expire_minutes * 60,
                "refresh_token": rt,
                "scope": str(claims.get("scp") or "mcp:tools"),
            },
        )

    return JSONResponse(
        status_code=400,
        content={"error": "unsupported_grant_type", "error_description": f"Unsupported grant_type '{grant_type}'"},
    )


@router.get("/oauth/userinfo")
async def oauth_userinfo(current_user: User = Depends(get_current_user)) -> dict[str, Any]:
    return {
        "sub": current_user.id,
        "name": current_user.name,
        "email": current_user.email or f"{current_user.id}@twiggy.local",
    }
