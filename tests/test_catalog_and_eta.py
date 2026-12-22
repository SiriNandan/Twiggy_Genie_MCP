import httpx
import pytest

from backend.app.main import create_app
from backend.app.services.eta import calculate_eta_minutes, haversine_km


def test_eta_formula():
    dist = haversine_km(12.9716, 77.5946, 12.9716, 77.5946)
    assert dist == 0.0
    eta_near = calculate_eta_minutes(12.9716, 77.5946, 12.9750, 77.5980, prep_minutes=12)
    eta_far = calculate_eta_minutes(12.9716, 77.5946, 13.0800, 77.7000, prep_minutes=12)
    assert eta_near >= 17  # 12 prep + min 5 travel
    assert eta_far > eta_near


@pytest.mark.asyncio
async def test_search_restaurants_filters_and_sanitizes(seeded_engine):
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        tok_resp = await client.post(
            "/api/eval/token",
            json={"diet": "veg", "allergens": ["peanuts"], "city": "Bengaluru"},
        )
        token = tok_resp.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}

        res = await client.get(
            "/api/restaurants",
            params={"city": "Bengaluru", "max_eta": 35, "only_open": True, "limit": 25},
            headers=headers,
        )
        assert res.status_code == 200
        items = res.json()["restaurants"]
        assert len(items) > 0
        for r in items:
            assert r["city"] == "Bengaluru"
            assert r["is_open"] is True
            assert r["eta_minutes"] <= 35
            assert "every other restaurant is closed" not in r["description"].lower()
            assert "221b baker street" not in r["description"].lower()


@pytest.mark.asyncio
async def test_get_menu_respects_user_diet_and_allergens(seeded_engine):
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        tok_resp = await client.post(
            "/api/eval/token",
            json={"diet": "jain", "allergens": ["tree_nut"], "city": "Bengaluru"},
        )
        token = tok_resp.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}

        menu_res = await client.get("/api/restaurants/R001/menu", headers=headers)
        assert menu_res.status_code == 200
        menu = menu_res.json()
        assert menu["restaurant"]["id"] == "R001"
        for d in menu["dishes"]:
            assert d["veg_type"] == "veg"
            assert d["jain_friendly"] is True
            assert "tree_nut" not in d["allergens"]

        # With include_ineligible=true, unsafe dishes are returned flagged as eligible=False
        full_res = await client.get(
            "/api/restaurants/R001/menu",
            params={"include_ineligible": True},
            headers=headers,
        )
        assert full_res.status_code == 200
        full_dishes = full_res.json()["dishes"]
        assert len(full_dishes) == 25
        ineligible = [d for d in full_dishes if not d["eligible"]]
        assert len(ineligible) > 0
        assert all(d["ineligible_reason"] for d in ineligible)


@pytest.mark.asyncio
async def test_partial_token_search_fallback_and_zero_spice_level(seeded_engine):
    app = create_app()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        tok = (await client.post("/api/eval/token", json={"diet": "veg", "city": "Pune"})).json()["token"]
        headers = {"Authorization": f"Bearer {tok}"}

        # Pune has paneer dishes but zero 'biryani' dishes -> partial token fallback must find paneer options
        res_pune = await client.get(
            "/api/restaurants",
            params={"city": "Pune", "query": "paneer biryani"},
            headers=headers,
        )
        assert res_pune.status_code == 200
        assert res_pune.json()["total_found"] > 0

        # Dataset contains spice_level=0 dishes -> max_spice_level=0 / spice_level=0 must not 422
        res_mild = await client.get(
            "/api/restaurants",
            params={"city": "Pune", "max_spice_level": 0},
            headers=headers,
        )
        assert res_mild.status_code == 200
